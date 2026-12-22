export type IntegrationMode = "disabled" | "read_only";

/**
 * Asset tag write-back to NinjaOne custom fields is on hold until Stockroom is deployed. While false, writes
 * can't be opted in, tokens are requested without the management scope, and the tag field isn't read.
 */
export const NINJA_WRITES_AVAILABLE: boolean = false;

export const INTEGRATION_MODES: IntegrationMode[] = ["disabled", "read_only"];

export function parseMode(value: string | null | undefined): IntegrationMode {
  return value === "read_only" ? "read_only" : "disabled";
}

export function parseWriteOptIn(value: string | null | undefined): boolean {
  return value === "true";
}

export function modeAllowsRead(mode: IntegrationMode): boolean {
  return mode === "read_only";
}

export function ninjaWriteAllowed(mode: IntegrationMode, writeOptIn: boolean): boolean {
  return mode === "read_only" && writeOptIn;
}
