import "server-only";
import { one, sql, transaction } from "./db";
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

export async function saveMapping(body: Record<string, unknown>) {
  const customerId = integer(body, "customer_id", { required: true, min: 1, label: "Customer" })!;
  const provider = text(body, "provider", { required: true, label: "Provider" });
  if (provider !== "halo" && provider !== "ninja") throw new ValidationError("Provider must be Halo or NinjaOne");
  const remoteName = text(body, "remote_name", { max: 200, label: "Company name" });
  const remoteId = integer(body, "remote_id", { min: 1, label: "Company ID" });
  const enabled = body.enabled === true || body.enabled === "true" || body.enabled === "on";
  if (!(await one("select 1 from customers where id = $1", [customerId]))) {
    throw new ValidationError("Unknown customer");
  }
  if (enabled && !remoteId) throw new ValidationError("An enabled mapping needs a company ID.");
  if (!remoteId && !remoteName && !enabled) {
    await sql("delete from company_mappings where customer_id = $1 and provider = $2", [customerId, provider]);
    await syncCustomerRemoteId(customerId, provider, null);
    return { customer_id: customerId, provider, remote_id: null, remote_name: "", enabled: false };
  }
  if (remoteId) {
    const taken = await one<{ customer_id: number }>(
      "select customer_id from company_mappings where provider = $1 and remote_id = $2 and customer_id <> $3",
      [provider, remoteId, customerId],
    );
    if (taken) throw new ValidationError("That company ID is already mapped to another customer.");
  }
  if (remoteName) {
    const taken = await one<{ customer_id: number }>(
      "select customer_id from company_mappings where provider = $1 and lower(remote_name) = lower($2) and customer_id <> $3",
      [provider, remoteName, customerId],
    );
    if (taken) throw new ValidationError("That company name is already mapped to another customer.");
  }
  await transaction(async (q) => {
    await q(
      `insert into company_mappings (customer_id, provider, remote_id, remote_name, enabled, updated_at)
       values ($1, $2, $3, $4, $5, now())
       on conflict (customer_id, provider) do update
         set remote_id = excluded.remote_id, remote_name = excluded.remote_name,
             enabled = excluded.enabled, updated_at = now()`,
      [customerId, provider, remoteId, remoteName, enabled],
    );
  });
  await syncCustomerRemoteId(customerId, provider, enabled ? remoteId : null);
  return { customer_id: customerId, provider, remote_id: remoteId, remote_name: remoteName, enabled };
}

async function syncCustomerRemoteId(customerId: number, provider: MappingProvider, remoteId: number | null) {
  if (provider === "halo") {
    await sql("update customers set halo_client_id = $2, updated_at = now() where id = $1", [customerId, remoteId]);
  } else {
    await sql("update customers set ninja_org_id = $2, updated_at = now() where id = $1", [customerId, remoteId]);
  }
}
