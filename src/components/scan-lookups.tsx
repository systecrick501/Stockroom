"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import type { AssetResults, ProductSuggestion } from "@/lib/scan";
import { api } from "./api";
import { ItemForm } from "./item-form";

export type ScanOptions = {
  categories: { id: number; name: string }[];
  locations: { id: number; name: string }[];
  halo: boolean;
  ninja: boolean;
  markupPercent: number;
};

export function ProductLookup({ code, options }: { code: string; options: ScanOptions }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [product, setProduct] = useState<ProductSuggestion | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function lookup() {
    setBusy(true);
    setMessage("");
    try {
      const result = await api<{ product: ProductSuggestion | null }>("/api/lookup", "POST", {
        source: "product", code,
      });
      if (result.product) setProduct(result.product);
      else setMessage("No exact match in UPCitemdb. You can still create an item manually.");
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card space-y-3 p-5">
      <h2 className="font-semibold">Product details</h2>
      {product ? (
        <>
          <p className="text-sm" role="status">{product.name}</p>
          <button className="btn-primary" onClick={() => dialog.current?.showModal()}>Review new item</button>
          <dialog
            ref={dialog}
            aria-labelledby="review-title"
            className="m-auto max-h-[90dvh] w-[94vw] max-w-2xl rounded-xl p-5 backdrop:bg-slate-900/50"
          >
            <h2 id="review-title" className="text-lg font-semibold">Review new item</h2>
            <p className="mb-4 text-sm text-slate-500">
              Check the UPCitemdb details and suggested SKU before creating this item.
            </p>
            <ItemForm
              suggestion={product}
              categories={options.categories}
              locations={options.locations}
              markupPercent={options.markupPercent}
              onCancel={() => dialog.current?.close()}
            />
          </dialog>
        </>
      ) : (
        <>
          <p className="text-sm text-slate-600">
            Send only this barcode to UPCitemdb’s free catalog. You can review the details before saving.
          </p>
          <button className="btn-primary" onClick={lookup} disabled={busy}>
            {busy ? "Looking up product…" : "Look up product"}
          </button>
          {message && <p role="status" className="text-sm text-slate-600">{message}</p>}
        </>
      )}
    </section>
  );
}

const providers = { halo: "HaloPSA", ninja: "NinjaOne" };

function AssetLookup({ code, source }: { code: string; source: keyof typeof providers }) {
  const name = providers[source];
  const [result, setResult] = useState<AssetResults>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function lookup() {
    setBusy(true);
    setError("");
    setResult(undefined);
    try {
      setResult(await api<AssetResults>("/api/lookup", "POST", { source, code }));
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2 text-sm" aria-live="polite">
      <button className="btn-secondary" disabled={busy} onClick={lookup}>
        {busy ? `Searching ${name}…` : `Search ${name}`}
      </button>
      {error && <p className="text-rose-700">{error}</p>}
      {result?.warning && <p className="text-amber-800">{result.warning}</p>}
      {result?.matches.length === 0 && <p>No exact match in the {name} results.</p>}
      {result?.matches.map((match) => (
        <div className="space-y-1 rounded-lg bg-slate-50 p-3 break-words" key={match.id}>
          <h3 className="font-medium">{name} #{match.id} {match.label}</h3>
          {match.customer && <p>{match.customer}</p>}
          {match.tag && <p>Asset tag: {match.tag}</p>}
          {match.serial && <p>Serial: {match.serial}</p>}
          {match.localId ? (
            <Link className="text-indigo-600 hover:underline" href={`/devices/${match.localId}`}>Open linked device</Link>
          ) : (
            <p className="text-xs text-slate-500">Not linked. Review in {name} before linking this ID in Customer devices.</p>
          )}
        </div>
      ))}
    </div>
  );
}

export function DeviceLookups({ code, options }: { code: string; options: ScanOptions }) {
  return (
    <section className="card space-y-3 p-5">
      <h2 className="font-semibold">Device lookup</h2>
      <p className="text-sm text-slate-600">
        Check a serial number or asset tag without running a sync or writing tags.
      </p>
      {(["halo", "ninja"] as const).map((source) => options[source]
        ? <AssetLookup key={source} code={code} source={source} />
        : <p key={source} className="text-sm text-slate-500">{providers[source]} · Disabled or not configured</p>
      )}
      {(!options.halo || !options.ninja) && (
        <Link href="/settings" className="text-sm text-indigo-600 hover:underline">Integration settings</Link>
      )}
    </section>
  );
}
