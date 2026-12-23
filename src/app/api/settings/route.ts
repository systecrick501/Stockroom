import { saveIntegrationSettings } from "@/lib/integrations";
import { INTEGRATION_MODES, type IntegrationMode } from "@/lib/integration-mode";
import { sql } from "@/lib/db";
import { validateSupportContact } from "@/lib/labels";
import { parseTargetMarkupPercent } from "@/lib/margin";
import { FIELD_NAME_PATTERN } from "@/lib/ninja";
import { route } from "@/lib/route";
import { has, oneOf, text, ValidationError } from "@/lib/validate";

const SECRET_KEYS = [
  "HALO_BASE_URL",
  "HALO_CLIENT_ID",
  "HALO_CLIENT_SECRET",
  "HALO_TENANT",
  "NINJA_BASE_URL",
  "NINJA_CLIENT_ID",
  "NINJA_CLIENT_SECRET",
  "halo_base_url",
  "halo_client_id",
  "halo_client_secret",
  "halo_tenant",
  "ninja_base_url",
  "ninja_client_id",
  "ninja_client_secret",
  "client_secret",
  "clientSecret",
];

async function save(key: string, value: string) {
  await sql(
    `insert into app_settings (key, value) values ($1, $2) on conflict (key) do update set value = excluded.value`,
    [key, value],
  );
}

function rejectSecrets(body: Record<string, unknown>) {
  for (const key of Object.keys(body)) {
    if (SECRET_KEYS.includes(key) || /secret|password|token/i.test(key)) {
      throw new ValidationError("API credentials are saved with Connect under Settings, not with general settings.");
    }
  }
}

function mode(body: Record<string, unknown>, key: string): IntegrationMode {
  return oneOf(body, key, INTEGRATION_MODES, key === "halo_mode" ? "HaloPSA mode" : "NinjaOne mode");
}

export const PATCH = route("admin", async ({ body }) => {
  rejectSecrets(body);
  const saved: Record<string, string | boolean> = {};
  if (has(body, "support_phone") || has(body, "support_address")) {
    const { phone, address } = validateSupportContact(body);
    await sql(
      `insert into app_settings (key, value) values ('support_phone', $1), ('support_address', $2)
       on conflict (key) do update set value = excluded.value`,
      [phone, address],
    );
    saved.support_phone = phone;
    saved.support_address = address;
  }
  if (has(body, "target_markup_percent")) {
    let percent: number;
    try {
      percent = parseTargetMarkupPercent(body.target_markup_percent);
    } catch (err) {
      throw new ValidationError((err as Error).message);
    }
    await save("target_markup_percent", String(percent));
    saved.target_markup_percent = String(percent);
  }
  if (has(body, "asset_tag_prefix")) {
    const prefix = text(body, "asset_tag_prefix", { required: true, max: 12, label: "Asset tag prefix" }).toUpperCase();
    if (!/^[A-Z0-9-]+$/.test(prefix)) throw new ValidationError("Use letters, numbers and dashes only");
    await save("asset_tag_prefix", prefix);
    saved.asset_tag_prefix = prefix;
  }
  if (has(body, "ninja_asset_tag_field")) {
    const field = text(body, "ninja_asset_tag_field", { required: true, max: 64, label: "Custom field name" });
    if (!FIELD_NAME_PATTERN.test(field))
      throw new ValidationError("Use the field's API name: letters and numbers, starting with a letter (e.g. assetTag)");
    const [current] = await sql<{ value: string }>("select value from app_settings where key = 'ninja_asset_tag_field'");
    await save("ninja_asset_tag_field", field);
    // A different field starts empty in NinjaOne, so every linked device needs its tag written again.
    if (current?.value !== field) await sql("update devices set ninja_tag_written = null where ninja_device_id is not null");
    saved.ninja_asset_tag_field = field;
  }
  if (has(body, "halo_mode") || has(body, "ninja_mode") || has(body, "ninja_write_enabled")) {
    const next = await saveIntegrationSettings({
      haloMode: has(body, "halo_mode") ? mode(body, "halo_mode") : undefined,
      ninjaMode: has(body, "ninja_mode") ? mode(body, "ninja_mode") : undefined,
      ninjaWriteEnabled: has(body, "ninja_write_enabled")
        ? body.ninja_write_enabled === true || body.ninja_write_enabled === "true" || body.ninja_write_enabled === "on"
        : undefined,
    });
    saved.halo_mode = next.haloMode;
    saved.ninja_mode = next.ninjaMode;
    saved.ninja_write_enabled = next.ninjaWriteEnabled;
  }
  if (Object.keys(saved).length === 0) throw new ValidationError("Nothing to save");
  return saved;
});
