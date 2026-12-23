"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "./api";

export function DeleteItemButton({
  itemId,
  name,
  quantity,
  admin,
}: {
  itemId: number;
  name: string;
  quantity: number;
  admin: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      className="btn-danger"
      disabled={busy}
      onClick={async () => {
        const stock = quantity ? ` It still shows ${quantity} on hand.` : "";
        const history = admin
          ? " This removes the item and its stock and checkout history."
          : " Items with checkout or stock history can only be archived.";
        if (!confirm(`Delete ${name}?${stock}${history} This can't be undone.`)) return;
        setBusy(true);
        try {
          await api(`/api/items/${itemId}`, "DELETE");
          router.push("/items");
          router.refresh();
        } catch (err) {
          alert((err as Error).message);
          setBusy(false);
        }
      }}
    >
      Delete
    </button>
  );
}
