import { listHaloCompanies } from "@/lib/halo";
import { connectCompany, providerParam } from "@/lib/mappings";
import { listNinjaCompanies } from "@/lib/ninja";
import { route } from "@/lib/route";

export const GET = route("admin", async ({ params }) => {
  const companies = await (providerParam(params) === "halo" ? listHaloCompanies() : listNinjaCompanies());
  return { companies: companies.sort((a, b) => a.name.localeCompare(b.name)) };
});

export const PATCH = route("admin", ({ body, params }) => connectCompany(providerParam(params), body));
