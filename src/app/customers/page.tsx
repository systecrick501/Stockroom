import Link from "next/link";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { can, pageViewer } from "@/lib/auth";
import { listCustomers } from "@/lib/queries";

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const viewer = await pageViewer();
  const q = (await searchParams).q?.trim() || undefined;
  const customers = await listCustomers(q);
  return (
    <>
      <PageHeader
        title="Customers"
        description="Clients whose devices you manage. Synced from HaloPSA and NinjaOne when those integrations are on."
        actions={can(viewer, "manage_customers") && <Link href="/customers/new" className="btn-primary">Add customer</Link>}
      />
      <form className="card mb-4 flex gap-2 p-4">
        <input name="q" defaultValue={q} placeholder="Search customers…" className="input" />
        <button className="btn-primary">Search</button>
      </form>
      <Card padded={false}>
        {customers.length === 0 ? (
          <EmptyState title="No customers yet" />
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Contact</th>
                  <th className="text-right">Active devices</th>
                  <th>Integrations</th>
                </tr>
              </thead>
              <tbody>
                {customers.map((c) => (
                  <tr key={c.id}>
                    <td><Link href={`/customers/${c.id}`} className="font-medium hover:text-indigo-600">{c.name}</Link></td>
                    <td className="text-slate-600">
                      <div>{c.contact_name || "—"}</div>
                      <div className="text-xs text-slate-500">{c.email}</div>
                    </td>
                    <td className="text-right tabular-nums">{c.device_count}</td>
                    <td>
                      <div className="flex flex-wrap gap-1.5">
                        {c.halo_client_id && <Badge tone="indigo">Halo #{c.halo_client_id}</Badge>}
                        {c.ninja_org_id && <Badge tone="green">Ninja org #{c.ninja_org_id}</Badge>}
                        {!c.halo_client_id && !c.ninja_org_id && <span className="text-xs text-slate-400">Not linked</span>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
