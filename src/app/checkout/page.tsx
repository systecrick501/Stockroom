import Link from "next/link";
import { Badge, Card, EmptyState, PageHeader, ReadOnlyNotice } from "@/components/ui";
import { can, pageViewer } from "@/lib/auth";
import { listCheckoutLines, listCheckoutSessions } from "@/lib/checkout";
import { deviceChoiceLabel } from "@/lib/device-label";
import { formatDateTime } from "@/lib/format";

function sessionLabel(session: {
  kind: string;
  customer_name: string | null;
  reference: string;
  reason: string;
}) {
  if (session.kind === "other") return session.reason;
  return [session.customer_name, session.reference && `Ticket ${session.reference}`].filter(Boolean).join(" · ") || "Onsite job";
}

export default async function CheckoutPage() {
  const viewer = await pageViewer();
  const canEdit = can(viewer, "checkout");
  const [open, closed] = await Promise.all([listCheckoutSessions("open"), listCheckoutSessions("closed")]);
  const lines = await listCheckoutLines(open.map((session) => session.id));
  const linesBySession = new Map<number, typeof lines>();
  for (const line of lines) {
    const current = linesBySession.get(line.session_id) ?? [];
    current.push(line);
    linesBySession.set(line.session_id, current);
  }

  return (
    <>
      <PageHeader
        title="Technician checkout"
        description="Check out a device, stock items, or both for an onsite job, then check unused stock back in when you return."
        actions={canEdit && <Link href="/checkout/new" className="btn-primary">Start checkout</Link>}
      />
      {!canEdit && <ReadOnlyNotice />}
      <Card title="Open checkouts" padded={false}>
        {open.length === 0 ? (
          <EmptyState title="No open checkouts">
            {canEdit ? "Start a checkout when a tech is leaving with stock." : "Open sessions will appear here."}
          </EmptyState>
        ) : (
          <ul className="divide-y divide-slate-100">
            {open.map((session) => (
              <li key={session.id}>
                <Link href={`/checkout/${session.id}`} className="block px-5 py-4 hover:bg-slate-50">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-slate-900">Checkout #{session.id}</span>
                    <Badge tone="amber">Open</Badge>
                    <Badge>{session.kind === "onsite" ? "Onsite job" : "Other"}</Badge>
                  </div>
                  <p className="mt-1 text-sm text-slate-600">{sessionLabel(session)}</p>
                  {session.asset_tag && (
                    <p className="mt-1 font-mono text-sm text-slate-700">{deviceChoiceLabel(session.asset_tag, session.hostname)}</p>
                  )}
                  <p className="mt-1 text-xs text-slate-500">
                    {session.checked_out_by_name} · {formatDateTime(session.checked_out_at)} · {session.quantity_out} units
                  </p>
                  <p className="mt-2 text-sm text-slate-700">
                    {(linesBySession.get(session.id) ?? []).map((line) => `${line.quantity_out} × ${line.name}`).join(", ")}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {closed.length > 0 && (
        <Card className="mt-6" title="Recently closed" padded={false}>
          <ul className="divide-y divide-slate-100">
            {closed.slice(0, 12).map((session) => (
              <li key={session.id}>
                <Link href={`/checkout/${session.id}`} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 hover:bg-slate-50">
                  <div>
                    <div className="font-medium text-slate-900">Checkout #{session.id}</div>
                    <div className="text-xs text-slate-500">{sessionLabel(session)} · {session.checked_out_by_name}</div>
                    {session.asset_tag && (
                      <div className="font-mono text-xs text-slate-600">{deviceChoiceLabel(session.asset_tag, session.hostname)}</div>
                    )}
                  </div>
                  <div className="text-sm text-slate-600">
                    {session.quantity_used} used · {session.quantity_returned} returned
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
