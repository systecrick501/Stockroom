import "server-only";
import { sql, transaction } from "./db";
import {
  MappingError,
  requireMappedIds,
  type CompanyMapping,
  type MappingProvider,
} from "./mapping-rules";
import { integer, text, ValidationError } from "./validate";

export type MappingRow = CompanyMapping & {
  customerName: string;
};

export function providerParam(params: Record<string, string>): MappingProvider {
  const { provider } = params;
  if (provider !== "halo" && provider !== "ninja") throw new ValidationError("Provider must be HaloPSA or NinjaOne");
  return provider;
}

export async function listMappings(): Promise<MappingRow[]> {
  const rows = await sql<{
    customer_id: number;
    customer_name: string;
    provider: MappingProvider;
    remote_id: number | null;
    remote_name: string;
    enabled: boolean;
  }>(
    `select c.id as customer_id, c.name as customer_name, m.provider, m.remote_id, m.remote_name, m.enabled
     from customers c
     left join company_mappings m on m.customer_id = c.id
     order by c.name, m.provider`,
  );
  return rows
    .filter((r) => r.provider)
    .map((r) => ({
      customerId: r.customer_id,
      customerName: r.customer_name,
      provider: r.provider,
      remoteId: r.remote_id,
      remoteName: r.remote_name,
      enabled: r.enabled,
    }));
}

export async function listCustomersForMapping(): Promise<{ id: number; name: string }[]> {
  return sql("select id, name from customers order by name");
}

export async function loadProviderMappings(provider: MappingProvider): Promise<CompanyMapping[]> {
  return sql<CompanyMapping>(
    `select customer_id as "customerId", provider, remote_id as "remoteId", remote_name as "remoteName", enabled
     from company_mappings where provider = $1`,
    [provider],
  );
}

export async function requireProviderScope(provider: MappingProvider): Promise<Map<number, number>> {
  try {
    return requireMappedIds(provider, await loadProviderMappings(provider));
  } catch (error) {
    if (error instanceof MappingError) throw error;
    throw error;
  }
}

/**
 * Connects one remote company to a Stockroom customer, creating the customer when asked, or disconnects it.
 * Only connected companies are ever synced or searched.
 */
export async function connectCompany(provider: MappingProvider, body: Record<string, unknown>) {
  const remoteId = integer(body, "remote_id", { required: true, min: 1, label: "Company ID" })!;
  const remoteName = text(body, "remote_name", { max: 200, label: "Company name" });
  const create = body.create === true;
  const customerId = create ? null : integer(body, "customer_id", { min: 1, label: "Customer" });
  if (create && !remoteName) throw new ValidationError("Company name is required");
  const column = provider === "halo" ? "halo_client_id" : "ninja_org_id";
  const deviceColumn = provider === "halo" ? "halo_asset_id" : "ninja_device_id";

  return transaction(async (q) => {
    const [previous] = await q<{ customer_id: number }>(
      "delete from company_mappings where provider = $1 and remote_id = $2 returning customer_id",
      [provider, remoteId],
    );
    await q(`update customers set ${column} = null, updated_at = now() where ${column} = $1`, [remoteId]);
    if (!create && customerId === null) return { remote_id: remoteId, customer_id: null };

    let target = customerId;
    if (create) {
      [{ id: target }] = await q<{ id: number }>("insert into customers (name) values ($1) returning id", [remoteName]);
    } else {
      const [customer] = await q<{ name: string }>("select name from customers where id = $1 for update", [customerId]);
      if (!customer) throw new ValidationError("Unknown customer");
      const [taken] = await q<{ remote_name: string; remote_id: number }>(
        "select remote_name, remote_id from company_mappings where provider = $1 and customer_id = $2",
        [provider, customerId],
      );
      if (taken) {
        throw new ValidationError(`${customer.name} is already connected to ${taken.remote_name || `#${taken.remote_id}`}.`);
      }
    }
    await q(
      `insert into company_mappings (customer_id, provider, remote_id, remote_name, enabled) values ($1, $2, $3, $4, true)`,
      [target, provider, remoteId, remoteName],
    );
    await q(`update customers set ${column} = $2, updated_at = now() where id = $1`, [target, remoteId]);
    if (previous && previous.customer_id !== target) {
      await q(
        `update devices set customer_id = $2, updated_at = now() where customer_id = $1 and ${deviceColumn} is not null`,
        [previous.customer_id, target],
      );
    }
    return { remote_id: remoteId, customer_id: target };
  });
}
