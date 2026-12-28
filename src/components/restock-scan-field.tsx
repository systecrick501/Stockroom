"use client";

import { ScanLine } from "lucide-react";
import { useState } from "react";

export function RestockScanField({
  onCode,
  disabled = false,
}: {
  onCode: (code: string) => void;
  disabled?: boolean;
}) {
  const [value, setValue] = useState("");

  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const code = value.trim();
        if (!code || disabled) return;
        onCode(code);
        setValue("");
      }}
    >
      <div className="relative flex-1">
        <ScanLine className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          className="input pl-9"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Scan each item barcode or SKU to confirm…"
          aria-label="Scan each item barcode or SKU to confirm"
          disabled={disabled}
          autoComplete="off"
        />
      </div>
      <button className="btn-secondary" disabled={disabled}>Confirm scan</button>
    </form>
  );
}
