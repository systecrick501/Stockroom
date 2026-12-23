"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "./api";

const STATUSES = [
  { value: "active", label: "Active" },
  { value: "in_repair", label: "In repair" },
  { value: "out_for_warranty", label: "Out for warranty" },
  { value: "in_stock", label: "In stock" },
  { value: "loaned", label: "Loaned" },
  { value: "retired", label: "Retired" },
];

type Candidate = { id: number; asset_tag: string; make: string; model: string; hostname: string };

function candidateLabel(d: Candidate) {
  const detail = [d.make, d.model].filter(Boolean).join(" ") || d.hostname;
  return detail ? `${d.asset_tag} · ${detail}` : d.asset_tag;
}

export function DeviceStatusForm({
  deviceId,
  status,
  candidates,
}: {
  deviceId: number;
  status: string;
  candidates: Candidate[];
}) {
  const router = useRouter();
  const [next, setNext] = useState(
    status === "in_repair" ? "out_for_warranty" : status === "out_for_warranty" ? "active" : "in_repair",
  );
  const [note, setNote] = useState("");
  const [replacedBy, setReplacedBy] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(`/api/devices/${deviceId}`, "PATCH", {
        status: next,
        status_note: note,
        ...(next === "retired" && replacedBy ? { replaced_by_id: Number(replacedBy) } : {}),
      });
      setNote("");
      setReplacedBy("");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div>
        <label className="field-label" htmlFor="next-status">New status</label>
        <select id="next-status" className="input" value={next} onChange={(e) => setNext(e.target.value)}>
          {STATUSES.filter((s) => s.value !== status).map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
      </div>
      {next === "retired" && (
        <div>
          <label className="field-label" htmlFor="replaced-by">Replaced by (optional)</label>
          <select id="replaced-by" className="input" value={replacedBy} onChange={(e) => setReplacedBy(e.target.value)}>
            <option value="">No replacement recorded</option>
            {candidates.map((d) => <option key={d.id} value={d.id}>{candidateLabel(d)}</option>)}
          </select>
          <p className="mt-1 text-xs text-slate-500">
            Same customer only. You can also retire first, then{" "}
            <Link href={`/devices/new?replaces=${deviceId}`} className="text-indigo-600 hover:underline">create the new device</Link>.
          </p>
        </div>
      )}
      <div>
        <label className="field-label" htmlFor="status-note">Note</label>
        <input id="status-note" className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why? (ticket, symptoms…)" />
      </div>
      {error && <p className="text-sm text-rose-600">{error}</p>}
      <button className="btn-primary w-full" disabled={busy}>Change status</button>
    </form>
  );
}

export function DeviceReplacementForm({
  deviceId,
  currentId,
  candidates,
}: {
  deviceId: number;
  currentId: number | null;
  candidates: Candidate[];
}) {
  const router = useRouter();
  const [value, setValue] = useState(currentId ? String(currentId) : "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await api(`/api/devices/${deviceId}`, "PATCH", { replaced_by_id: value ? Number(value) : null });
          router.refresh();
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <div>
        <label className="field-label" htmlFor="set-replaced-by">Replaced by</label>
        <select id="set-replaced-by" className="input" value={value} onChange={(e) => setValue(e.target.value)}>
          <option value="">No replacement recorded</option>
          {candidates.map((d) => <option key={d.id} value={d.id}>{candidateLabel(d)}</option>)}
        </select>
      </div>
      <p className="text-xs text-slate-500">
        Same customer only. Saved in Stockroom only, not Halo or NinjaOne.
      </p>
      <Link href={`/devices/new?replaces=${deviceId}`} className="btn-ghost w-full">Create the new device</Link>
      {error && <p className="text-sm text-rose-600">{error}</p>}
      <button className="btn-secondary w-full" disabled={busy}>{busy ? "Saving…" : "Save replacement"}</button>
    </form>
  );
}

export function DeviceNoteForm({ deviceId }: { deviceId: number }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="flex gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await api(`/api/devices/${deviceId}/events`, "POST", { note });
          setNote("");
          router.refresh();
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a note to the history…" required />
      <button className="btn-secondary" disabled={busy}>Add</button>
      {error && <p className="text-sm text-rose-600">{error}</p>}
    </form>
  );
}

export function NinjaPushButton({ deviceId }: { deviceId: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <div>
      <button
        className="btn-secondary w-full"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setMsg(null);
          try {
            const r = await api<{ field: string }>(`/api/devices/${deviceId}/ninja-push`, "POST");
            setMsg({ ok: true, text: `Written to NinjaOne field "${r.field}".` });
          } catch (err) {
            setMsg({ ok: false, text: (err as Error).message });
          } finally {
            setBusy(false);
            router.refresh();
          }
        }}
      >
        {busy ? "Writing…" : "Write asset tag to NinjaOne now"}
      </button>
      {msg && <p className={`mt-2 text-xs ${msg.ok ? "text-emerald-700" : "text-rose-600"}`}>{msg.text}</p>}
    </div>
  );
}
