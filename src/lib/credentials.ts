import "server-only";
import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { one, sql, transaction } from "./db";
import { IntegrationError } from "./integrations";
import type { MappingProvider } from "./mapping-rules";
import { deriveKey, open, seal } from "./secret-box";

export type ProviderCredential = { baseUrl: string; tenant: string; clientId: string; clientSecret: string };

/** What Settings may show. Never includes the secret. */
export type SavedConnection = { baseUrl: string; tenant: string; clientId: string; hasSecret: boolean };

const DEV_KEY_FILE = ".stockroom-key";

/** Production needs STOCKROOM_ENCRYPTION_KEY. Local development keeps a generated key in a git-ignored file. */
async function encryptionKey(): Promise<Buffer | null> {
  const configured = process.env.STOCKROOM_ENCRYPTION_KEY?.trim() ?? "";
  if (configured) {
    try {
      return deriveKey(configured);
    } catch {
      return null;
    }
  }
  if (process.env.NODE_ENV === "production") return null;
  await writeFile(DEV_KEY_FILE, randomBytes(32).toString("hex"), { flag: "wx", mode: 0o600 }).catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code !== "EEXIST") throw error;
    },
  );
  return deriveKey((await readFile(DEV_KEY_FILE, "utf8")).trim());
}

export async function credentialStorageReady(): Promise<boolean> {
  return (await encryptionKey()) !== null;
}

type Row = { base_url: string; tenant: string; client_id: string; secret_ciphertext: string | null };

function readRow(provider: MappingProvider): Promise<Row | null> {
  return one<Row>(
    "select base_url, tenant, client_id, secret_ciphertext from integration_credentials where provider = $1",
    [provider],
  );
}

export async function savedConnection(provider: MappingProvider): Promise<SavedConnection | null> {
  const row = await readRow(provider);
  return row && { baseUrl: row.base_url, tenant: row.tenant, clientId: row.client_id, hasSecret: row.secret_ciphertext !== null };
}

/** Null when nothing is saved, or when the encryption key is missing or has changed. */
export async function loadCredential(provider: MappingProvider): Promise<ProviderCredential | null> {
  const row = await readRow(provider);
  if (!row?.secret_ciphertext) return null;
  const key = await encryptionKey();
  if (!key) return null;
  try {
    return {
      baseUrl: row.base_url,
      tenant: row.tenant,
      clientId: row.client_id,
      clientSecret: open(row.secret_ciphertext, key, provider),
    };
  } catch {
    return null;
  }
}

export async function saveCredential(provider: MappingProvider, credential: ProviderCredential, updatedBy: string) {
  const key = await encryptionKey();
  if (!key) {
    throw new IntegrationError("Set STOCKROOM_ENCRYPTION_KEY (32+ characters) on the server before saving API credentials.");
  }
  const sealed = seal(credential.clientSecret, key, provider);
  await transaction(async (q) => {
    const [previous] = await q<{ base_url: string; tenant: string }>(
      "select base_url, tenant from integration_credentials where provider = $1 for update",
      [provider],
    );
    // Company and device IDs only mean something inside one instance.
    if (previous && (previous.base_url !== credential.baseUrl || previous.tenant !== credential.tenant)) {
      await q("delete from company_mappings where provider = $1", [provider]);
      if (provider === "ninja") {
        await q("update customers set ninja_org_id = null where ninja_org_id is not null");
        await q("update devices set ninja_device_id = null, ninja_tag_written = null where ninja_device_id is not null");
      } else {
        await q("update customers set halo_client_id = null where halo_client_id is not null");
        await q("update devices set halo_asset_id = null where halo_asset_id is not null");
      }
    }
    await q(
      `insert into integration_credentials (provider, base_url, tenant, client_id, secret_ciphertext, updated_by)
       values ($1, $2, $3, $4, $5, $6)
       on conflict (provider) do update set base_url = excluded.base_url, tenant = excluded.tenant,
         client_id = excluded.client_id, secret_ciphertext = excluded.secret_ciphertext,
         updated_by = excluded.updated_by, updated_at = now()`,
      [provider, credential.baseUrl, credential.tenant, credential.clientId, sealed, updatedBy],
    );
  });
}

export async function forgetCredential(provider: MappingProvider, updatedBy: string) {
  await sql(
    `update integration_credentials set secret_ciphertext = null, client_id = '', updated_by = $2, updated_at = now()
     where provider = $1`,
    [provider, updatedBy],
  );
}
