import Link from "next/link";
import { formatDateTime, formatMoney, signed } from "@/lib/format";
import type { MovementRow } from "@/lib/queries";
import { MovementBadge } from "./movement-badge";
import { EmptyState } from "./ui";

export function MovementTable({ rows, showItem = true, showCost = false }: { rows: MovementRow[]; showItem?: boolean; showCost?: boolean }) {
  if (rows.length === 0) return <EmptyState title="No stock movements yet" />;
  return (
    <div className="overflow-x-auto">
      <table className="data-table">
        <thead>
          <tr>
            <th>When</th>
            {showItem && <th>Item</th>}
            <th>Type</th>
            <th className="text-right">Change</th>
            <th className="text-right">After</th>
            <th>Why</th>
            <th>Customer / device</th>
            <th>Who</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((m) => (
            <tr key={m.id}>
              <td className="whitespace-nowrap text-slate-600">{formatDateTime(m.created_at)}</td>
              {showItem && (
                <td>
                  <Link href={`/items/${m.item_id}`} className="font-medium hover:text-indigo-600">{m.item_name}</Link>
                  <div className="font-mono text-xs text-slate-500">{m.sku}</div>
                </td>
              )}
              <td><MovementBadge type={m.movement_type} withLabel /></td>
              <td className={`text-right font-semibold tabular-nums ${m.quantity_change > 0 ? "text-emerald-600" : "text-slate-800"}`}>
                {m.movement_type === "transfer" ? (m.transfer_quantity ?? 0) : signed(m.quantity_change)}
              </td>
              <td className="text-right tabular-nums text-slate-500">{m.quantity_after}</td>
              <td className="max-w-xs">
                <div className="truncate">{m.reason || <span className="text-slate-400">—</span>}</div>
                {m.reference && <div className="font-mono text-xs text-slate-500">{m.reference}</div>}
                {showCost && m.receipt_total != null && m.unit_cost != null ? (
                  <div className="text-xs text-slate-500">Receipt {formatMoney(m.receipt_total)} · {formatMoney(m.unit_cost)} each</div>
                ) : showCost && m.unit_cost != null ? (
                  <div className="text-xs text-slate-500">Paid {formatMoney(m.unit_cost)} each</div>
                ) : null}
              </td>
              <td className="text-slate-600">
                {m.customer_id ? <Link href={`/customers/${m.customer_id}`} className="hover:text-indigo-600">{m.customer_name}</Link> : "—"}
                {m.device_id && (
                  <>
                    <div><Link href={`/devices/${m.device_id}`} className="font-mono text-xs text-indigo-600 hover:underline">{m.asset_tag}</Link></div>
                    {m.hostname ? <div className="font-mono text-xs text-slate-500">{m.hostname}</div> : null}
                  </>
                )}
              </td>
              <td className="whitespace-nowrap text-slate-600">{m.user_name}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
