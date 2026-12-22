import "server-only";
import { createHash } from "node:crypto";
import { loadCredential } from "./credentials";
import { one, sql } from "./db";
import { IntegrationError, requireHaloRead } from "./integrations";
import { MappingError, mappedCustomerId } from "./mapping-rules";
import { requireProviderScope } from "./mappings";
import { matchesCode, type AssetResults } from "./scan";

/**
 * HaloPSA REST API client (OAuth2 client credentials).
 *
 * An admin connects it in Settings, which stores the secret encrypted. These server variables override that:
 *   HALO_BASE_URL       e.g. https://yourcompany.halopsa.com (the "Resource Server" URL in Halo)
 *   HALO_CLIENT_ID      API application client ID (Configuration > Integrations > HaloPSA API)
 *   HALO_CLIENT_SECRET  API application client secret
 *   HALO_TENANT         Tenant name; required for Halo-hosted instances, optional on-prem
 */

const REQUIRED = ["HALO_BASE_URL", "HALO_CLIENT_ID", "HALO_CLIENT_SECRET"] as const;
const PAGE_SIZE = 100;
const MAX_PAGES = 50;
const TIMEOUT_MS = 20_000;

export type HaloConfig = { baseUrl: string; clientId: string; clientSecret: string; tenant: string };

export type HaloStatus = { configured: boolean; host: string | null; source: "server" | "app" | null };

function env(name: string): string {
  return process.env[name]?.trim() ?? "";
}

function serverConfig(): HaloConfig | null {
  if (REQUIRED.some((n) => env(n) === "")) return null;
  return {
    baseUrl: env("HALO_BASE_URL").replace(/\/+$/, "").replace(/\/api$/i, ""),
    clientId: env("HALO_CLIENT_ID"),
    clientSecret: env("HALO_CLIENT_SECRET"),
    tenant: env("HALO_TENANT"),
  };
}

export async function haloStatus(): Promise<HaloStatus> {
  const server = serverConfig();
  const config = server ?? (await loadCredential("halo"));
  let host: string | null = null;
  try {
    if (config) host = new URL(config.baseUrl).host;
  } catch {
    host = null;
  }
  return { configured: config !== null, host, source: server ? "server" : config ? "app" : null };
}

export class HaloError extends Error {}

const tokenCache = globalThis as unknown as { haloToken?: { key: string; value: string; expiresAt: number } };

async function getToken(config: HaloConfig): Promise<string> {
  const cached = tokenCache.haloToken;
  const key = createHash("sha256").update(JSON.stringify(config)).digest("hex");
  if (cached?.key === key && cached.expiresAt > Date.now() + 60_000) return cached.value;
  const url = new URL(`${config.baseUrl}/auth/token`);
  if (config.tenant) url.searchParams.set("tenant", config.tenant);
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: config.clientId,
      client_secret: config.clientSecret,
      scope: "all",
    }),
    redirect: "error",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  }).catch((e: unknown) => {
    throw new HaloError(`Could not reach Halo auth server (${(e as Error).name})`);
  });
  if (!res.ok) throw new HaloError(`Halo auth failed with HTTP ${res.status}. Check the client ID, secret and tenant.`);
  const body = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!body.access_token) throw new HaloError("Halo auth response had no access token");
  tokenCache.haloToken = { key, value: body.access_token, expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000 };
  return body.access_token;
}

async function haloGet<T>(config: HaloConfig, path: string, params: Record<string, string>): Promise<T> {
  const token = await getToken(config);
  const url = new URL(`${config.baseUrl}/api/${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url, {
    headers: { authorization: `Bearer ${token}`, accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  }).catch((e: unknown) => {
    throw new HaloError(`Could not reach Halo API (${(e as Error).name})`);
  });
  if (res.status === 401) tokenCache.haloToken = undefined;
  if (!res.ok) throw new HaloError(`Halo GET /api/${path} failed with HTTP ${res.status}`);
  return (await res.json()) as T;
}

async function listAll<T>(config: HaloConfig, path: string, key: string, extra: Record<string, string> = {}) {
  const out: T[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const data = await haloGet<Record<string, unknown>>(config, path, {
      pageinate: "true",
      page_size: String(PAGE_SIZE),
      page_no: String(page),
      ...extra,
    });
    const rows = (data[key] as T[] | undefined) ?? [];
    out.push(...rows);
    const total = Number(data.record_count ?? 0);
    if (rows.length < PAGE_SIZE || (total > 0 && out.length >= total)) break;
  }
  return out;
}

export type HaloClient = { id: number; name: string; inactive?: boolean; main_email?: string; main_phone?: string };
export type HaloAsset = {
  id: number;
  inventory_number?: string;
  key_field?: string;
  key_field2?: string;
  key_field3?: string;
  serial_number?: string;
  fields?: { name?: string; value?: string; display?: string }[];
  client_id?: number;
  client_name?: string;
  site_name?: string;
  assettype_name?: string;
  inactive?: boolean;
};

async function requireConfig(): Promise<HaloConfig> {
  const config = serverConfig() ?? (await loadCredential("halo"));
  if (!config) throw new HaloError("Halo is not configured");
  return config;
}

/** Halo's free-text search is fuzzy; only show exact identifiers, not descriptions or notes. */
export async function lookupHaloAsset(code: string, scope?: Map<number, number>): Promise<AssetResults> {
  if (!scope) await requireHaloRead();
  scope ??= await requireProviderScope("halo");
  const data = await haloGet<{ assets: HaloAsset[]; record_count?: number }>(await requireConfig(), "Asset", {
    search: code,
    includeassetfields: "true",
    includeinactive: "true",
    pageinate: "true",
    page_size: String(PAGE_SIZE),
    page_no: "1",
  });
  if (!Array.isArray(data.assets)) throw new HaloError("Invalid asset response");
  const matches = [];
  for (const asset of data.assets) {
    if (!Number.isInteger(asset.id) || asset.id <= 0) continue;
    const field = asset.fields?.find((f) => /^serial(?:[ _-]?(?:no\.?|number))?$/i.test(f.name ?? ""));
    const serial = asset.serial_number || field?.value || field?.display;
    const ids = [asset.inventory_number, serial, asset.key_field, asset.key_field2, asset.key_field3];
    if (!ids.some((id) => matchesCode(code, id))) continue;
    if (!mappedCustomerId(scope, asset.client_id)) continue;
    matches.push({
      id: asset.id,
      label: [asset.assettype_name, asset.key_field, asset.inactive && "Inactive"].filter(Boolean).join(" · "),
      customer: asset.client_name,
      tag: asset.inventory_number,
      serial,
    });
  }
  return {
    matches: matches.slice(0, 10),
    warning: (data.record_count ?? 0) > data.assets.length || matches.length > 10
      ? "Only the first results were checked or shown. Verify in HaloPSA."
      : undefined,
  };
}

/** Signs in and lists clients. Pass a config to check credentials before they are saved. */
export async function listHaloCompanies(config?: HaloConfig): Promise<{ id: number; name: string }[]> {
  if (!config) await requireHaloRead();
  const clients = await listAll<HaloClient>(config ?? (await requireConfig()), "Client", "clients", { includeinactive: "false" });
  return clients.map(({ id, name }) => ({ id, name }));
}

export async function testHaloConnection(): Promise<{ ok: true; clientCount: number }> {
  return { ok: true, clientCount: (await listHaloCompanies()).length };
}

export type SyncResult = {
  clientsCreated: number;
  clientsUpdated: number;
  assetsCreated: number;
  assetsUpdated: number;
};

/** Syncs only Halo clients and assets whose company is an enabled mapping. Never imports unmapped companies. */
export async function syncFromHalo(triggeredBy: string): Promise<SyncResult> {
  await requireHaloRead();
  const config = await requireConfig();
  const scope = await requireProviderScope("halo");
  const running = await one(
    "select id from halo_sync_runs where status = 'running' and started_at > now() - interval '10 minutes'",
  );
  if (running) throw new HaloError("A sync is already running");
  const run = await one<{ id: number }>("insert into halo_sync_runs (triggered_by) values ($1) returning id", [
    triggeredBy,
  ]);
  const result: SyncResult = { clientsCreated: 0, clientsUpdated: 0, assetsCreated: 0, assetsUpdated: 0 };
  try {
    const clients = await listAll<HaloClient>(config, "Client", "clients", { includeinactive: "false" });
    const seenClients = new Set(clients.map((c) => c.id).filter(Boolean));
    for (const remoteId of scope.keys()) {
      if (!seenClients.has(remoteId)) throw new HaloError(`Mapped Halo client #${remoteId} was not found.`);
    }
    for (const c of clients) {
      const customerId = mappedCustomerId(scope, c.id);
      if (!customerId || !c.name) continue;
      await sql(
        `update customers set halo_client_id = $2, halo_synced_at = now(), updated_at = now() where id = $1`,
        [customerId, c.id],
      );
      result.clientsUpdated++;
    }

    const assets = await listAll<HaloAsset>(config, "Asset", "assets");
    for (const a of assets) {
      if (!a.id) continue;
      const customerId = mappedCustomerId(scope, a.client_id);
      if (!customerId) continue;
      const customer = { id: customerId };
      const tag = (a.inventory_number ?? "").trim().toUpperCase();
      const fields = [
        a.id,
        customer?.id ?? null,
        a.assettype_name ?? "",
        a.key_field ?? "",
        a.site_name ?? "",
        a.inactive ? "retired" : null,
      ];
      const linked = await one<{ id: number }>(
        `update devices set customer_id = coalesce(customer_id, $2),
           device_type = case when $3 = '' then device_type else $3 end,
           hostname = case when $4 = '' then hostname else $4 end,
           site = case when $5 = '' then site else $5 end,
           status = coalesce($6, status), halo_synced_at = now(), updated_at = now()
         where halo_asset_id = $1 returning id`,
        fields,
      );
      if (linked) {
        result.assetsUpdated++;
        continue;
      }
      const matched = tag
        ? await one<{ id: number }>(
            `update devices set halo_asset_id = $1, customer_id = $2, halo_synced_at = now(), updated_at = now()
             where lower(asset_tag) = lower($3) and halo_asset_id is null and (customer_id is null or customer_id = $2) returning id`,
            [a.id, customer?.id ?? null, tag],
          )
        : null;
      if (matched) {
        await logDeviceEvent(matched.id, `Linked to Halo asset #${a.id}`, triggeredBy);
        result.assetsUpdated++;
        continue;
      }
      const assetTag = tag && !(await one("select 1 from devices where lower(asset_tag) = lower($1)", [tag])) ? tag : `HALO-${a.id}`;
      const created = await one<{ id: number }>(
        `insert into devices (asset_tag, customer_id, device_type, hostname, site, status, halo_asset_id, halo_synced_at)
         values ($1, $2, $3, $4, $5, $6, $7, now()) returning id`,
        [assetTag, customer?.id ?? null, a.assettype_name ?? "", a.key_field ?? "", a.site_name ?? "", a.inactive ? "retired" : "active", a.id],
      );
      await logDeviceEvent(created!.id, `Imported from Halo asset #${a.id}`, triggeredBy);
      result.assetsCreated++;
    }

    await sql(
      `update halo_sync_runs set status = 'success', finished_at = now(), clients_created = $2, clients_updated = $3,
         assets_created = $4, assets_updated = $5, message = $6 where id = $1`,
      [run!.id, result.clientsCreated, result.clientsUpdated, result.assetsCreated, result.assetsUpdated,
        `${scope.size} mapped Halo companies; ${clients.length} clients, ${assets.length} assets read`],
    );
    return result;
  } catch (error) {
    const message =
      error instanceof HaloError || error instanceof MappingError || error instanceof IntegrationError
        ? error.message
        : "Unexpected error during sync";
    await sql("update halo_sync_runs set status = 'error', finished_at = now(), message = $2 where id = $1", [
      run!.id,
      message,
    ]);
    if (error instanceof HaloError || error instanceof MappingError || error instanceof IntegrationError) throw error;
    throw new HaloError(message);
  }
}

async function logDeviceEvent(deviceId: number, note: string, user: string) {
  await sql(
    "insert into device_events (device_id, event_type, note, user_name) values ($1, 'halo_sync', $2, $3)",
    [deviceId, note, user],
  );
}
