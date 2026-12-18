import { sql } from "@/lib/db";
import { validateSupportContact } from "@/lib/labels";
import { FIELD_NAME_PATTERN } from "@/lib/ninja";
import { route } from "@/lib/route";
import { has, text, ValidationError } from "@/lib/validate";

async function save(key: string, value: string) {
  await sql(
    `insert into app_settings (key, value) values ($1, $2) on conflict (key) do update set value = excluded.value`,
    [key, value],
  );
}

export const PATCH = route("admin", async ({ body }) => {
  const saved: Record<string, string> = {};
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
  if (Object.keys(saved).length === 0) throw new ValidationError("Nothing to save");
  return saved;
});
