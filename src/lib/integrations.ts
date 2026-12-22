import "server-only";
import { one, sql } from "./db";
import {
  NINJA_WRITES_AVAILABLE,
  ninjaWriteAllowed,
  parseMode,
  parseWriteOptIn,
  type IntegrationMode,
} from "./integration-mode";

export class IntegrationError extends Error {}

export type IntegrationSettings = {
  haloMode: IntegrationMode;
  ninjaMode: IntegrationMode;
  ninjaWriteEnabled: boolean;
};

async function setting(key: string): Promise<string | null> {
  return (await one<{ value: string }>("select value from app_settings where key = $1", [key]))?.value ?? null;
}

export async function getIntegrationSettings(): Promise<IntegrationSettings> {
  const [haloMode, ninjaMode, ninjaWrite] = await Promise.all([
    setting("halo_mode"),
    setting("ninja_mode"),
    setting("ninja_write_enabled"),
  ]);
  return {
    haloMode: parseMode(haloMode),
    ninjaMode: parseMode(ninjaMode),
    ninjaWriteEnabled: NINJA_WRITES_AVAILABLE && parseWriteOptIn(ninjaWrite),
  };
}

export async function saveIntegrationSettings(input: {
  haloMode?: IntegrationMode;
  ninjaMode?: IntegrationMode;
  ninjaWriteEnabled?: boolean;
}) {
  if (input.ninjaWriteEnabled && !NINJA_WRITES_AVAILABLE) {
    throw new IntegrationError("NinjaOne is read-only in this version.");
  }
  const current = await getIntegrationSettings();
  const next = {
    haloMode: input.haloMode ?? current.haloMode,
    ninjaMode: input.ninjaMode ?? current.ninjaMode,
    ninjaWriteEnabled: input.ninjaWriteEnabled ?? current.ninjaWriteEnabled,
  };
  if (next.ninjaMode !== "read_only") next.ninjaWriteEnabled = false;
  if (next.ninjaWriteEnabled && next.ninjaMode !== "read_only") {
    throw new IntegrationError("NinjaOne writes need read-only mode first.");
  }
  await sql(
    `insert into app_settings (key, value) values
       ('halo_mode', $1), ('ninja_mode', $2), ('ninja_write_enabled', $3)
     on conflict (key) do update set value = excluded.value`,
    [next.haloMode, next.ninjaMode, next.ninjaWriteEnabled ? "true" : "false"],
  );
  return next;
}

export async function requireHaloRead() {
  const { haloMode } = await getIntegrationSettings();
  if (haloMode !== "read_only") throw new IntegrationError("HaloPSA is disabled.");
}

export async function requireNinjaRead() {
  const { ninjaMode } = await getIntegrationSettings();
  if (ninjaMode !== "read_only") throw new IntegrationError("NinjaOne is disabled.");
}

export async function requireNinjaWrite() {
  const settings = await getIntegrationSettings();
  if (!ninjaWriteAllowed(settings.ninjaMode, settings.ninjaWriteEnabled)) {
    throw new IntegrationError("NinjaOne writes are not opted in.");
  }
}
