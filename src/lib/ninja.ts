import "server-only";
import { createHash } from "node:crypto";
import { loadCredential } from "./credentials";
import { one, sql } from "./db";
import { NINJA_REGIONS } from "./instance-url";
import { NINJA_WRITES_AVAILABLE } from "./integration-mode";
import { getIntegrationSettings, IntegrationError, requireNinjaRead, requireNinjaWrite } from "./integrations";
import { customerIsMapped, MappingError, mappedCustomerId } from "./mapping-rules";
import { requireProviderScope } from "./mappings";
import { nextAssetTag } from "./queries";
import { matchesCode, type AssetResults } from "./scan";

/**
 * NinjaOne public API v2 client (OAuth2 client credentials).
 *
 * An admin connects it in Settings, which stores the secret encrypted. These server variables override that:
 *   NINJA_BASE_URL       Instance URL or region: app.ninjarmm.com (US), us2, eu, ca, oc. e.g. https://eu.ninjarmm.com or "eu"
 *   NINJA_CLIENT_ID      Client App ID of an "API Services (machine-to-machine)" app
 *   NINJA_CLIENT_SECRET  Its client secret
 *
 * Asset tags are written to a device custom field whose name lives in app_settings.ninja_asset_tag_field.
 */

const REQUIRED = ["NINJA_BASE_URL", "NINJA_CLIENT_ID", "NINJA_CLIENT_SECRET"] as const;
const PAGE_SIZE = 500;
const MAX_PAGES = 40;
const TIMEOUT_MS = 20_000;
const MAX_TAG_WRITES_PER_SYNC = 1000;

export const FIELD_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;

export type NinjaConfig = { baseUrl: string; clientId: string; clientSecret: string };

export type NinjaStatus = { configured: boolean; host: string | null; source: "server" | "app" | null };

export class NinjaError extends Error {}

function env(name: string): string {
  return process.env[name]?.trim() ?? "";
}

function resolveBaseUrl(raw: string): string | null {
  const region = NINJA_REGIONS[raw.toLowerCase()];
  if (region) return region;
  try {
    const url = new URL(raw.includes("://") ? raw : `https://${raw}`);
    return url.origin;
  } catch {
    return null;
  }
}

function serverConfig(): NinjaConfig | null {
  if (REQUIRED.some((name) => env(name) === "")) return null;
  const baseUrl = resolveBaseUrl(env("NINJA_BASE_URL"));
  if (!baseUrl) return null;
  return { baseUrl, clientId: env("NINJA_CLIENT_ID"), clientSecret: env("NINJA_CLIENT_SECRET") };
}

export async function ninjaStatus(): Promise<NinjaStatus> {
  const server = serverConfig();
  const config = server ?? (await loadCredential("ninja"));
  return {
    configured: config !== null,
    host: config ? new URL(config.baseUrl).host : null,
    source: server ? "server" : config ? "app" : null,
  };
}

export async function assetTagField(): Promise<string> {
  return (await one<{ value: string }>("select value from app_settings where key = 'ninja_asset_tag_field'"))?.value ?? "assetTag";
}

const tokenCache = globalThis as unknown as { ninjaToken?: { key: string; value: string; expiresAt: number } };
const SCOPE = NINJA_WRITES_AVAILABLE ? "monitoring management" : "monitoring";

async function getToken(config: NinjaConfig): Promise<string> {
  const cached = tokenCache.ninjaToken;
  const key = createHash("sha256").update(JSON.stringify([config.baseUrl, config.clientId, config.clientSecret])).digest("hex");
  if (cached?.key === key && cached.expiresAt > Date.now() + 60_000) return cached.value;
  const res = await fetch(`${config.baseUrl}/ws/oauth/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: config.clientId,
      client_secret: config.clientSecret,
      scope: SCOPE,
    }),
    redirect: "error",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  }).catch((e: unknown) => {
    throw new NinjaError(`Could not reach NinjaOne (${(e as Error).name})`);
  });
  if (!res.ok)
    throw new NinjaError(`NinjaOne auth failed with HTTP ${res.status}. Check the client ID/secret, region and that the app allows the Client Credentials grant with the Monitoring scope.`);
  const body = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!body.access_token) throw new NinjaError("NinjaOne auth response had no access token");
  tokenCache.ninjaToken = { key, value: body.access_token, expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000 };
  return body.access_token;
}

async function ninjaFetch(config: NinjaConfig, path: string, init: RequestInit = {}): Promise<Response> {
  const token = await getToken(config);
  const res = await fetch(`${config.baseUrl}/v2/${path}`, {
    ...init,
    headers: { authorization: `Bearer ${token}`, accept: "application/json", ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  }).catch((e: unknown) => {
    throw new NinjaError(`Could not reach NinjaOne API (${(e as Error).name})`);
  });
  if (res.status === 401) tokenCache.ninjaToken = undefined;
  return res;
}

async function listAll<T extends { id: number }>(config: NinjaConfig, path: string): Promise<T[]> {
  const out: T[] = [];
  let after = 0;
  for (let page = 0; page < MAX_PAGES; page++) {
    const params = new URLSearchParams({ pageSize: String(PAGE_SIZE) });
    if (after) params.set("after", String(after));
    const res = await ninjaFetch(config, `${path}?${params}`);
    if (!res.ok) throw new NinjaError(`NinjaOne GET /v2/${path} failed with HTTP ${res.status}`);
    const rows = (await res.json()) as T[];
    out.push(...rows);
    if (rows.length < PAGE_SIZE) break;
    after = rows[rows.length - 1].id;
  }
  return out;
}

export type NinjaOrg = { id: number; name: string; description?: string };
export type NinjaDevice = {
  id: number;
  organizationId?: number;
  nodeClass?: string;
  displayName?: string;
  systemName?: string;
  dnsName?: string;
  offline?: boolean;
  lastContact?: number;
  lastLoggedInUser?: string;
  system?: { manufacturer?: string; model?: string; serialNumber?: string; biosSerialNumber?: string };
};

async function requireConfig(): Promise<NinjaConfig> {
  const config = serverConfig() ?? (await loadCredential("ninja"));
  if (!config) throw new NinjaError("NinjaOne is not configured");
  return config;
}

function deviceType(nodeClass = ""): string {
  if (nodeClass.endsWith("_SERVER")) return "Server";
  if (nodeClass.endsWith("_WORKSTATION") || nodeClass === "MAC") return "Workstation";
  if (nodeClass.startsWith("NMS_")) return "Network device";
  if (nodeClass.startsWith("VMWARE") || nodeClass.startsWith("HYPERV")) return "Hypervisor";
  return nodeClass ? "Other" : "";
}

function cleanSerial(value?: string): string {
  const serial = typeof value === "string" ? value.trim() : "";
  // Virtual machines and white-box PCs often report placeholders instead of a serial.
  return /^(0+|none|default string|to be filled by o\.e\.m\.|system serial number)$/i.test(serial) ? "" : serial;
}

type SystemRow = NonNullable<NinjaDevice["system"]> & {
  deviceId: number;
  name?: string;
  assetSerialNumber?: string;
  organizationId?: number;
};
type TagRow = { deviceId: number; organizationId?: number; fields: Record<string, unknown> };

// NinjaOne's text search doesn't guarantee matches on BIOS serials or custom fields.
// Bound each on-demand report and report any omissions rather than returning a false negative.
async function scanReport<T>(config: NinjaConfig, report: string, field?: string) {
  const limit = 5000;
  const params = new URLSearchParams({ pageSize: String(limit) });
  if (field) {
    params.set("fields", field);
    params.set("showSecureValues", "false");
  }
  const response = await ninjaFetch(config, `queries/${report}?${params}`);
  if (!response.ok) throw new NinjaError("Report unavailable");
  const data: { results: T[]; cursor?: { count: number } } = await response.json();
  if (!Array.isArray(data.results)) throw new NinjaError("Invalid report");
  return {
    rows: data.results,
    truncated: (data.cursor?.count ?? 0) > data.results.length || data.results.length >= limit,
  };
}

export async function lookupNinjaDevice(code: string, field: string | null, scope?: Map<number, number>): Promise<AssetResults> {
  if (!scope) await requireNinjaRead();
  const config = await requireConfig();
  scope ??= await requireProviderScope("ninja");
  if (field !== null && !FIELD_NAME_PATTERN.test(field)) throw new NinjaError("Invalid tag field");
  await getToken(config);
  const [systems, tags] = await Promise.allSettled([
    scanReport<SystemRow>(config, "computer-systems"),
    field === null ? null : scanReport<TagRow>(config, "custom-fields", field),
  ]);
  if (systems.status === "rejected" && (field === null || tags.status === "rejected")) throw new NinjaError("Reports unavailable");

  const warnings = [];
  const matches: AssetResults["matches"] = [];
  const byId = new Map<number, SystemRow>();
  const byTag = new Map<number, string>();
  const byOrg = new Map<number, number>();
  if (systems.status === "fulfilled") {
    for (const system of systems.value.rows) {
      byId.set(system.deviceId, system);
      if (system.organizationId) byOrg.set(system.deviceId, system.organizationId);
    }
    if (systems.value.truncated) warnings.push("Serial search limited to the first report page.");
  } else warnings.push("Could not check serial numbers.");
  if (field === null) {
    // Tag matching is off, so only serial numbers are checked.
  } else if (tags.status === "fulfilled" && tags.value) {
    for (const row of tags.value.rows) {
      const tag = row.fields?.[field];
      if (typeof tag === "string") byTag.set(row.deviceId, tag);
      if (row.organizationId) byOrg.set(row.deviceId, row.organizationId);
    }
    if (tags.value.truncated) warnings.push("Tag search limited to the first report page.");
  } else warnings.push("Could not check the asset tag field.");

  for (const id of new Set([...byId.keys(), ...byTag.keys()])) {
    if (!Number.isInteger(id) || id <= 0) continue;
    const system = byId.get(id);
    const tag = byTag.get(id);
    const serials = [system?.serialNumber, system?.biosSerialNumber, system?.assetSerialNumber]
      .map(cleanSerial).filter(Boolean);
    const serial = serials.find((value) => matchesCode(code, value));
    if (!serial && !matchesCode(code, tag)) continue;
    if (!mappedCustomerId(scope, byOrg.get(id))) continue;
    if (matches.length === 10) {
      warnings.push("Showing the first 10 matches.");
      break;
    }
    matches.push({
      id, tag, serial: serial ?? serials[0],
      label: [system?.name, system?.manufacturer, system?.model].filter(Boolean).join(" "),
    });
  }
  return { matches, warning: warnings.join(" ") || undefined };
}

/** Signs in and lists organizations. Pass a config to check credentials before they are saved. */
export async function listNinjaCompanies(config?: NinjaConfig): Promise<{ id: number; name: string }[]> {
  if (!config) await requireNinjaRead();
  const orgs = await listAll<NinjaOrg>(config ?? (await requireConfig()), "organizations");
  return orgs.map(({ id, name }) => ({ id, name }));
}

export async function testNinjaConnection(): Promise<{ ok: true; organizationCount: number }> {
  return { ok: true, organizationCount: (await listNinjaCompanies()).length };
}

/** Writes the device's asset tag into its NinjaOne custom field. Returns an error message, or null on success. */
async function writeTag(config: NinjaConfig, field: string, deviceId: number, ninjaId: number, tag: string) {
  const res = await ninjaFetch(config, `device/${ninjaId}/custom-fields`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ [field]: tag }),
  });
  if (res.ok) {
    await sql("update devices set ninja_tag_written = $2, ninja_tag_error = null where id = $1", [deviceId, tag]);
    return null;
  }
  const message =
    res.status === 403
      ? "NinjaOne refused the write: the API app needs the Management scope"
      : res.status === 400 || res.status === 404
        ? `NinjaOne rejected custom field "${field}": check it exists on devices with API write access`
        : `NinjaOne custom field write failed with HTTP ${res.status}`;
  await sql("update devices set ninja_tag_error = $2 where id = $1", [deviceId, message]);
  return message;
}

export async function pushAssetTag(deviceId: number): Promise<{ ok: true; field: string }> {
  await requireNinjaWrite();
  const config = await requireConfig();
  const scope = await requireProviderScope("ninja");
  const device = await one<{ asset_tag: string; ninja_device_id: number | null; customer_id: number | null }>(
    "select asset_tag, ninja_device_id, customer_id from devices where id = $1",
    [deviceId],
  );
  if (!device) throw new NinjaError("Device not found");
  if (!device.ninja_device_id) throw new NinjaError("This device isn't linked to a NinjaOne device yet");
  if (!customerIsMapped(scope, device.customer_id)) {
    throw new NinjaError("This device's customer is not mapped to NinjaOne.");
  }
  const field = await assetTagField();
  const error = await writeTag(config, field, deviceId, device.ninja_device_id, device.asset_tag);
  if (error) throw new NinjaError(error);
  await sql(
    "insert into device_events (device_id, event_type, note, user_name) values ($1, 'ninja_sync', $2, 'NinjaOne')",
    [deviceId, `Asset tag written to NinjaOne field "${field}"`],
  );
  return { ok: true, field };
}

export type NinjaSyncResult = {
  orgsCreated: number;
  orgsUpdated: number;
  devicesCreated: number;
  devicesUpdated: number;
  tagsWritten: number;
  tagErrors: number;
};

/**
 * Pulls NinjaOne organizations into customers and devices into customer devices, then writes each linked
 * device's asset tag back to NinjaOne. Devices match by NinjaOne ID, then serial number, then hostname,
 * so a record already linked to a Halo asset picks up its NinjaOne link instead of being duplicated.
 * A linked device keeps its Stockroom customer, which can differ from the organization while it is on loan.
 */
export async function syncFromNinja(triggeredBy: string): Promise<NinjaSyncResult> {
  await requireNinjaRead();
  const config = await requireConfig();
  const scope = await requireProviderScope("ninja");
  const { ninjaWriteEnabled } = await getIntegrationSettings();
  const running = await one(
    "select id from ninja_sync_runs where status = 'running' and started_at > now() - interval '10 minutes'",
  );
  if (running) throw new NinjaError("A NinjaOne sync is already running");
  const run = await one<{ id: number }>("insert into ninja_sync_runs (triggered_by) values ($1) returning id", [triggeredBy]);
  const r: NinjaSyncResult = { orgsCreated: 0, orgsUpdated: 0, devicesCreated: 0, devicesUpdated: 0, tagsWritten: 0, tagErrors: 0 };
  try {
    const orgs = await listAll<NinjaOrg>(config, "organizations");
    const seenOrgs = new Set(orgs.map((o) => o.id).filter(Boolean));
    for (const remoteId of scope.keys()) {
      if (!seenOrgs.has(remoteId)) throw new NinjaError(`Mapped NinjaOne organization #${remoteId} was not found.`);
    }
    for (const o of orgs) {
      const customerId = mappedCustomerId(scope, o.id);
      if (!customerId) continue;
      await sql("update customers set ninja_org_id = $2, ninja_synced_at = now(), updated_at = now() where id = $1", [
        customerId,
        o.id,
      ]);
      r.orgsUpdated++;
    }

    const devices = await listAll<NinjaDevice>(config, "devices-detailed");
    for (const d of devices) {
      if (!d.id) continue;
      const customerId = mappedCustomerId(scope, d.organizationId);
      if (!customerId) continue;
      const customer = { id: customerId };
      const serial = cleanSerial(d.system?.serialNumber || d.system?.biosSerialNumber);
      const hostname = (d.systemName || d.dnsName || d.displayName || "").trim();
      const lastContact = d.lastContact ? new Date(d.lastContact * 1000).toISOString() : null;
      const fill = [d.id, customer?.id ?? null, serial, hostname, d.system?.manufacturer ?? "", d.system?.model ?? "",
        deviceType(d.nodeClass), lastContact, d.offline ?? null];
      const setLink = `ninja_device_id = $1, customer_id = coalesce(customer_id, $2),
         serial_number = case when serial_number = '' then $3 else serial_number end,
         hostname = case when $4 = '' then hostname else $4 end,
         make = case when make = '' then $5 else make end,
         model = case when model = '' then $6 else model end,
         device_type = case when device_type = '' then $7 else device_type end,
         ninja_last_contact = $8::timestamptz, ninja_offline = $9, ninja_synced_at = now(), updated_at = now()`;

      let id =
        (await one<{ id: number }>(
          `update devices set ${setLink} where ninja_device_id = $1 returning id`,
          fill,
        ))?.id ?? null;
      if (id) {
        r.devicesUpdated++;
      } else {
        const match =
          (serial &&
            (await one<{ id: number }>(
              `select id from devices where ninja_device_id is null and lower(serial_number) = lower($1)
                 and (customer_id is null or customer_id = $2) order by id limit 1`,
              [serial, customer.id],
            ))) ||
          (hostname &&
            (await one<{ id: number }>(
              `select id from devices where ninja_device_id is null and lower(hostname) = lower($1)
                 and ($2::int is null or customer_id is null or customer_id = $2) order by id limit 1`,
              [hostname, customer?.id ?? null],
            ))) ||
          null;
        if (match) {
          await sql(`update devices set ${setLink} where id = $10`, [...fill, match.id]);
          await deviceEvent(match.id, `Linked to NinjaOne device #${d.id}${hostname ? ` (${hostname})` : ""}`);
          id = match.id;
          r.devicesUpdated++;
        } else {
          const created = await one<{ id: number }>(
            `insert into devices (asset_tag, customer_id, serial_number, hostname, make, model, device_type, status,
                                  ninja_device_id, ninja_last_contact, ninja_offline, ninja_synced_at)
             values ($1, $2, $3, $4, $5, $6, $7, 'active', $8, $9::timestamptz, $10, now()) returning id`,
            [await nextAssetTag(), customer?.id ?? null, serial, hostname, d.system?.manufacturer ?? "", d.system?.model ?? "",
              deviceType(d.nodeClass), d.id, lastContact, d.offline ?? null],
          );
          await deviceEvent(created!.id, `Imported from NinjaOne device #${d.id}${hostname ? ` (${hostname})` : ""}`);
          r.devicesCreated++;
        }
      }
    }

    let firstError: string | null = null;
    if (ninjaWriteEnabled) {
      const field = await assetTagField();
      const mappedCustomers = [...scope.values()];
      const pending = await sql<{ id: number; asset_tag: string; ninja_device_id: number }>(
        `select id, asset_tag, ninja_device_id from devices
         where ninja_device_id is not null and ninja_tag_written is distinct from asset_tag
           and customer_id = any($1::int[])
         order by id limit ${MAX_TAG_WRITES_PER_SYNC}`,
        [mappedCustomers],
      );
      for (const p of pending) {
        const error = await writeTag(config, field, p.id, p.ninja_device_id, p.asset_tag);
        if (error) {
          r.tagErrors++;
          firstError ??= error;
          // A missing field or scope fails every write the same way; stop after a few.
          if (r.tagErrors >= 5 && r.tagsWritten === 0) break;
        } else {
          r.tagsWritten++;
        }
      }
    }

    await sql(
      `update ninja_sync_runs set status = $2, finished_at = now(), orgs_created = $3, orgs_updated = $4, devices_created = $5,
         devices_updated = $6, tags_written = $7, tag_errors = $8, message = $9 where id = $1`,
      [run!.id, r.tagErrors ? "partial" : "success", r.orgsCreated, r.orgsUpdated, r.devicesCreated, r.devicesUpdated,
        r.tagsWritten, r.tagErrors,
        `${scope.size} mapped NinjaOne companies; ${orgs.length} organizations, ${devices.length} devices read${
          ninjaWriteEnabled ? "" : "; tag write-back skipped (writes not opted in)"
        }${firstError ? `. Tag write-back: ${firstError}` : ""}`],
    );
    return r;
  } catch (error) {
    const message =
      error instanceof NinjaError || error instanceof MappingError || error instanceof IntegrationError
        ? error.message
        : "Unexpected error during NinjaOne sync";
    await sql("update ninja_sync_runs set status = 'error', finished_at = now(), message = $2 where id = $1", [run!.id, message]);
    if (error instanceof NinjaError || error instanceof MappingError || error instanceof IntegrationError) throw error;
    throw new NinjaError(message);
  }
}

async function deviceEvent(deviceId: number, note: string) {
  await sql("insert into device_events (device_id, event_type, note, user_name) values ($1, 'ninja_sync', $2, 'NinjaOne')", [
    deviceId,
    note,
  ]);
}
