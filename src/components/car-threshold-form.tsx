"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "./api";

export function CarThresholdForm({
  carId,
  threshold,
}: {
  carId: number;
  threshold: number;
}) {
  const router = useRouter();
  const [value, setValue] = useState(String(threshold));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await api(`/api/cars/${carId}`, "PATCH", { low_stock_threshold: Number(value) });
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div>
        <label className="field-label" htmlFor={`car-threshold-${carId}`}>Low-stock alert at or below</label>
        <input
          id={`car-threshold-${carId}`}
          type="number"
          min={0}
          className="input w-28"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          disabled={saving}
        />
      </div>
      <button className="btn-secondary" disabled={saving}>{saving ? "Saving…" : "Save threshold"}</button>
      {error && <p className="w-full text-sm text-rose-600">{error}</p>}
    </form>
  );
}
