import Link from "next/link";
import { MovementTable } from "@/components/movement-table";
import { Card, PageHeader } from "@/components/ui";
import { can, pageViewer } from "@/lib/auth";
import { listMovements } from "@/lib/queries";

export default async function MovementsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const viewer = await pageViewer();
  const sp = await searchParams;
  const filter = { q: sp.q?.trim() || undefined, type: sp.type || undefined, from: sp.from || undefined, to: sp.to || undefined };
  const rows = await listMovements({ ...filter, limit: 500 });
  const exportQuery = new URLSearchParams(
    Object.entries({ type: filter.type, from: filter.from, to: filter.to }).filter((e): e is [string, string] => !!e[1]),
  ).toString();

  return (
    <>
      <PageHeader
        back={{ href: "/items", label: "Items" }}
        title="Stock movements"
        description="Every stock in, stock out, transfer and count adjustment, with who did it and why."
        actions={<a href={`/api/export/movements${exportQuery ? `?${exportQuery}` : ""}`} className="btn-secondary">Export CSV</a>}
      />
      <form className="card mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_160px_160px_160px_auto]">
        <input name="q" defaultValue={filter.q} placeholder="Search item, reason, ticket, customer, user…" className="input" />
        <select name="type" defaultValue={filter.type ?? ""} className="input">
          <option value="">All types</option>
          <option value="in">Stock in</option>
          <option value="out">Stock out</option>
          <option value="adjust">Adjustments</option>
          <option value="transfer">Transfers</option>
        </select>
        <input type="date" name="from" defaultValue={filter.from} className="input" aria-label="From date" />
        <input type="date" name="to" defaultValue={filter.to} className="input" aria-label="To date" />
        <div className="flex gap-2">
          <button className="btn-primary">Filter</button>
          <Link href="/movements" className="btn-ghost">Reset</Link>
        </div>
      </form>
      <Card padded={false}>
        <MovementTable
          rows={can(viewer, "manage_items") ? rows : rows.map((m) => ({ ...m, unit_cost: null, receipt_total: null }))}
          showCost={can(viewer, "manage_items")}
        />
      </Card>
      {rows.length === 500 && <p className="mt-3 text-xs text-slate-500">Showing the latest 500. Narrow the dates or export CSV for more.</p>}
    </>
  );
}
