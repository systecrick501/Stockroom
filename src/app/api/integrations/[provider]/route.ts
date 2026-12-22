import { forgetCredential, loadCredential, savedConnection, saveCredential } from "@/lib/credentials";
import { haloStatus, listHaloCompanies } from "@/lib/halo";
import { parseInstanceUrl } from "@/lib/instance-url";
import { IntegrationError, saveIntegrationSettings } from "@/lib/integrations";
import { providerParam } from "@/lib/mappings";
import { listNinjaCompanies, ninjaStatus } from "@/lib/ninja";
import { route } from "@/lib/route";
import { text, ValidationError } from "@/lib/validate";

async function rejectServerManaged(provider: "halo" | "ninja") {
  const status = await (provider === "halo" ? haloStatus() : ninjaStatus());
  if (status.source === "server") {
    throw new IntegrationError("This connection is set by the server's environment variables. Change it there.");
  }
}

/** Checks the credentials against the provider, then saves them and turns on read-only access. */
export const POST = route("admin", async ({ body, params, viewer }) => {
  const provider = providerParam(params);
  await rejectServerManaged(provider);
  const baseUrl = parseInstanceUrl(
    provider,
    text(body, "base_url", { required: true, max: 300, label: "Instance URL" }),
    process.env.NODE_ENV !== "production",
  );
  const clientId = text(body, "client_id", { required: true, max: 300, label: "Client ID" });
  const tenant = provider === "halo" ? text(body, "tenant", { max: 200, label: "Tenant" }) : "";
  let clientSecret = text(body, "client_secret", { max: 1000, label: "Client secret" });
  if (!clientSecret) {
    // Reuse the saved secret only for the host it was entered for, so it can't be redirected elsewhere.
    if ((await savedConnection(provider))?.baseUrl === baseUrl) {
      clientSecret = (await loadCredential(provider))?.clientSecret ?? "";
    }
    if (!clientSecret) throw new ValidationError("Client secret is required");
  }
  const config = { baseUrl, tenant, clientId, clientSecret };
  const companies = await (provider === "halo" ? listHaloCompanies(config) : listNinjaCompanies(config));
  await saveCredential(provider, config, viewer.name);
  await saveIntegrationSettings(provider === "halo" ? { haloMode: "read_only" } : { ninjaMode: "read_only" });
  return { ok: true, company_count: companies.length };
});

export const DELETE = route("admin", async ({ params, viewer }) => {
  const provider = providerParam(params);
  await rejectServerManaged(provider);
  await saveIntegrationSettings(provider === "halo" ? { haloMode: "disabled" } : { ninjaMode: "disabled" });
  await forgetCredential(provider, viewer.name);
  return { ok: true };
});
