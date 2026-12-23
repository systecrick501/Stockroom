"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import type { ListColumn } from "@/lib/list-columns";

export function ColumnPicker({
  columns,
  selected,
  defaults,
}: {
  columns: ListColumn[];
  selected: string[];
  defaults: string[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(selected);
  const labels = useMemo(() => new Map(columns.map((column) => [column.key, column.label])), [columns]);

  function apply(keys: string[]) {
    const next = keys.filter((key) => labels.has(key));
    const params = new URLSearchParams(searchParams.toString());
    if (next.length === 0 || next.join(",") === defaults.join(",")) params.delete("cols");
    else params.set("cols", next.join(","));
    const query = params.toString();
    router.push(query ? `${pathname}?${query}` : pathname);
    setOpen(false);
  }

  return (
    <div className="relative">
      <button type="button" className="btn-secondary" onClick={() => { setDraft(selected); setOpen((value) => !value); }}>
        Columns
      </button>
      {open && (
        <div className="absolute right-0 z-20 mt-2 w-64 rounded-lg border border-slate-200 bg-white p-3 shadow-lg">
          <div className="mb-2 text-xs font-medium text-slate-500">Show these columns</div>
          <div className="max-h-72 space-y-1 overflow-y-auto">
            {columns.map((column) => (
              <label key={column.key} className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded accent-indigo-600"
                  checked={draft.includes(column.key)}
                  onChange={(e) => {
                    setDraft((current) => e.target.checked ? [...current, column.key] : current.filter((key) => key !== column.key));
                  }}
                />
                {column.label}
              </label>
            ))}
          </div>
          <div className="mt-3 flex gap-2">
            <button type="button" className="btn-primary" onClick={() => apply(draft)}>Apply</button>
            <button type="button" className="btn-ghost" onClick={() => apply(defaults)}>Reset</button>
          </div>
        </div>
      )}
    </div>
  );
}
