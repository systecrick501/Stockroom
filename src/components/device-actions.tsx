"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "./api";

const STATUSES = [
  { value: "active", label: "Active" },
  { value: "in_repair", label: "In repair" },
  { value: "in_stock", label: "In stock" },
  { value: "loaned", label: "Loaned" },
  { value: "retired", label: "Retired" },
];

export function DeviceStatusForm({ deviceId, status }: { deviceId: number; status: string }) {
  const router = useRouter();
  const [next, setNext] = useState(status === "in_repair" ? "active" : "in_repair");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(`/api/devices/${deviceId}`, "PATCH", { status: next, status_note: note });
      setNote("");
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
      <div>
        <label className="field-label" htmlFor="status-note">Note</label>
        <input id="status-note" className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why? (ticket, symptoms…)" />
      </div>
      {error && <p className="text-sm text-rose-600">{error}</p>}
      <button className="btn-primary w-full" disabled={busy}>Change status</button>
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
