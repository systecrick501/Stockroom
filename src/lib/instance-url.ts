import { isIP } from "node:net";
import type { MappingProvider } from "./mapping-rules";
import { ValidationError } from "./validate";

export const NINJA_REGIONS: Record<string, string> = {
  us: "https://app.ninjarmm.com",
  app: "https://app.ninjarmm.com",
  us2: "https://us2.ninjarmm.com",
  eu: "https://eu.ninjarmm.com",
  ca: "https://ca.ninjarmm.com",
  oc: "https://oc.ninjarmm.com",
};

/**
 * Checks an instance URL typed into Settings. The server sends the client secret there, so it must be
 * a public HTTPS host. `allowLocal` lets development point at a mock server.
 */
export function parseInstanceUrl(provider: MappingProvider, raw: string, allowLocal = false): string {
  const region = provider === "ninja" ? NINJA_REGIONS[raw.trim().toLowerCase()] : undefined;
  if (region) return region;
  let url: URL;
  try {
    url = new URL(raw.includes("://") ? raw.trim() : `https://${raw.trim()}`);
  } catch {
    throw new ValidationError("Enter a valid instance URL.");
  }
  if (url.username || url.password) throw new ValidationError("Leave usernames and passwords out of the instance URL.");
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (allowLocal && (host === "localhost" || host === "127.0.0.1")) return url.origin;
  if (url.protocol !== "https:") throw new ValidationError("The instance URL must use https.");
  if (isIP(host) || !host.includes(".") || /\.(local|localhost|internal|lan)$/.test(host)) {
    throw new ValidationError("Use the public address of your instance, not an internal host or IP.");
  }
  return url.origin;
}
