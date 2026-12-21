export type MappingProvider = "halo" | "ninja";

export type CompanyMapping = {
  customerId: number;
  provider: MappingProvider;
  remoteId: number | null;
  remoteName: string;
  enabled: boolean;
};

export class MappingError extends Error {}

export function providerLabel(provider: MappingProvider): string {
  return provider === "halo" ? "HaloPSA" : "NinjaOne";
}

/** Enabled mappings must each have a unique remote ID. Missing or duplicate IDs fail closed. */
export function requireMappedIds(provider: MappingProvider, mappings: CompanyMapping[]): Map<number, number> {
  const enabled = mappings.filter((m) => m.provider === provider && m.enabled);
  const label = providerLabel(provider);
  if (enabled.length === 0) {
    throw new MappingError(`No ${label} company mappings are enabled.`);
  }
  const byRemote = new Map<number, number>();
  const names = new Map<string, number>();
  for (const mapping of enabled) {
    if (!mapping.remoteId || mapping.remoteId < 1) {
      throw new MappingError(`${label} mapping for customer #${mapping.customerId} is missing an ID.`);
    }
    if (byRemote.has(mapping.remoteId)) {
      throw new MappingError(`${label} ID ${mapping.remoteId} is mapped to more than one customer.`);
    }
    const name = mapping.remoteName.trim().toLowerCase();
    if (name) {
      if (names.has(name)) {
        throw new MappingError(`${label} name "${mapping.remoteName.trim()}" is mapped to more than one customer.`);
      }
      names.set(name, mapping.customerId);
    }
    byRemote.set(mapping.remoteId, mapping.customerId);
  }
  return byRemote;
}

export function mappedCustomerId(scope: Map<number, number>, remoteId: number | null | undefined): number | null {
  if (!remoteId || remoteId < 1) return null;
  return scope.get(remoteId) ?? null;
}

export function customerIsMapped(scope: Map<number, number>, customerId: number | null | undefined): boolean {
  if (!customerId) return false;
  for (const mapped of scope.values()) if (mapped === customerId) return true;
  return false;
}
