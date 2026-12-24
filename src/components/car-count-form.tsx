"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "./api";

export function CarCountForm({
  carId,
  itemId,
  itemName,
  recorded,
  idPrefix = "count",
}: {
  carId: number;
  itemId: number;
  itemName: string;
  recorded: number;
  idPrefix?: string;
}) {
  const router = useRouter();
  const [counted, setCounted] = useState(String(recorded));
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit() {
    setSaving(true);
    setError(null);
    try {
      await api(`/api/cars/${carId}/count`, "POST", {
        item_id: itemId,
        counted_quantity: Number(counted),
        reason,
      });
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-wrap items-end gap-2">
      <div>
        <label className="field-label" htmlFor={`${idPrefix}-${itemId}`}>Counted</label>
        <input
          id={`${idPrefix}-${itemId}`}
          type="number"
          min={0}
          className="input w-20"
          value={counted}
          onChange={(e) => setCounted(e.target.value)}
        />
      </div>
      <div className="min-w-0 flex-1 sm:min-w-40">
        <label className="field-label" htmlFor={`${idPrefix}-reason-${itemId}`}>Reason</label>
        <input
          id={`${idPrefix}-reason-${itemId}`}
          className="input"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Cycle count"
        />
      </div>
      <button type="button" className="btn-secondary" disabled={saving} onClick={() => void submit()}>
        {saving ? "Saving…" : "Record count"}
      </button>
      {error && <p className="w-full text-xs text-rose-600">{error} ({itemName})</p>}
    </div>
  );
}
