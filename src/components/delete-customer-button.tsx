"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "./api";

export function DeleteCustomerButton({
  customerId,
  customerName,
  deviceCount,
}: {
  customerId: number;
  customerName: string;
  deviceCount: number;
}) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onDelete() {
    const details =
      deviceCount > 0
        ? `Its ${deviceCount} linked device${deviceCount === 1 ? "" : "s"} and stock history will be kept (unlinked from this customer).`
        : "Any stock history will be kept (unlinked from this customer).";
    if (!window.confirm(`Delete customer "${customerName}"?\n\n${details} Any NinjaOne or HaloPSA mapping for this customer will also be removed.`)) {
      return;
    }
    setDeleting(true);
    setError(null);
    try {
      await api(`/api/customers/${customerId}`, "DELETE");
      router.push("/customers");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setDeleting(false);
    }
  }

  return (
    <div className="inline-flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={onDelete}
        disabled={deleting}
        className="btn-secondary border-rose-200 text-rose-700 hover:bg-rose-50"
      >
        {deleting ? "Deleting…" : "Delete"}
      </button>
      {error && <p className="text-xs text-rose-600">{error}</p>}
    </div>
  );
}
