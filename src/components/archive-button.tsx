"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "./api";

export function ArchiveButton({ itemId, archived }: { itemId: number; archived: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      className={archived ? "btn-secondary" : "btn-danger"}
      disabled={busy}
      onClick={async () => {
        if (!archived && !confirm("Archive this item? It will be hidden from lists and reports; history is kept.")) return;
        setBusy(true);
        try {
          await api(`/api/items/${itemId}`, "PATCH", { archived: !archived });
          router.refresh();
        } catch (err) {
          alert((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      {archived ? "Restore" : "Archive"}
    </button>
  );
}
