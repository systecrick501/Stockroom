"use client";

import type { IScannerControls } from "@zxing/browser";
import { Camera, CameraOff, Minus, Plus, Search, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { customerIdAfterChoosingDevice } from "@/lib/checkout-rules";
import { deviceChoiceLabel } from "@/lib/device-label";
import { api } from "./api";

const SAME_CODE_MS = 1500;

type Customer = { id: number; name: string };
type Device = { id: number; asset_tag: string; label: string; customer_id: number | null };
type LoanerDevice = { id: number; asset_tag: string; label: string };
type Car = { id: number; name: string };
type CatalogItem = {
  id: number;
  sku: string;
  name: string;
  barcode: string | null;
  quantity: number;
  warehouse_quantity: number;
  car_quantities: Record<string, number>;
};
type PendingLine = {
  item_id: number;
  sku: string;
  name: string;
  quantity: number;
  on_hand: number;
  source_location_id: number | null;
  source_name: string;
};
type LookupItem = {
  id: number;
  sku: string;
  name: string;
  quantity: number;
  warehouse_quantity?: number;
  car_quantities?: Record<string, number>;
};

export function CheckoutForm({
  customers,
  devices,
  loanerDevices,
  items,
  cars,
  initialKind = "onsite",
  initialCustomerId = "",
  initialLoanerId = "",
}: {
  customers: Customer[];
  devices: Device[];
  loanerDevices: LoanerDevice[];
  items: CatalogItem[];
  cars: Car[];
  initialKind?: "onsite" | "other" | "loan";
  initialCustomerId?: string;
  initialLoanerId?: string;
}) {
  const router = useRouter();
  const [kind, setKind] = useState<"onsite" | "other" | "loan">(initialKind);
  const [customerId, setCustomerId] = useState(initialCustomerId);
  const [deviceId, setDeviceId] = useState("");
  const [loanerDeviceId, setLoanerDeviceId] = useState(initialLoanerId);
  const [dueDate, setDueDate] = useState("");
  const [reference, setReference] = useState("");
  const [reason, setReason] = useState("");
  const [carId, setCarId] = useState("");
  const [sourceId, setSourceId] = useState("");
  const [query, setQuery] = useState("");
  const [lines, setLines] = useState<PendingLine[]>([]);
  const [choices, setChoices] = useState<LookupItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const cameraSession = useRef(0);
  const lastScan = useRef({ code: "", at: 0 });
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const visibleDevices = devices.filter((d) => !customerId || d.customer_id === Number(customerId));

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 8);
    return items
      .filter(
        (item) =>
          item.name.toLowerCase().includes(q) ||
          item.sku.toLowerCase().includes(q) ||
          (item.barcode?.toLowerCase().includes(q) ?? false),
      )
      .slice(0, 10);
  }, [items, query]);

  const sourceLocationId = sourceId ? Number(sourceId) : null;
  const sourceName = sourceLocationId ? (cars.find((car) => car.id === sourceLocationId)?.name ?? "Car") : "Warehouse";

  const availableAtSource = useCallback((item: LookupItem) => {
    const catalog = items.find((row) => row.id === item.id);
    const warehouse = item.warehouse_quantity ?? catalog?.warehouse_quantity ?? item.quantity;
    if (!sourceLocationId) return warehouse;
    const carsQty = item.car_quantities ?? catalog?.car_quantities ?? {};
    return Number(carsQty[String(sourceLocationId)] ?? 0);
  }, [items, sourceLocationId]);

  const addItem = useCallback((item: LookupItem) => {
    setChoices([]);
    setError(null);
    const onHand = availableAtSource(item);
    setLines((current) => {
      const existing = current.find((line) => line.item_id === item.id && line.source_location_id === sourceLocationId);
      if (existing) {
        return current.map((line) =>
          line.item_id === item.id && line.source_location_id === sourceLocationId
            ? { ...line, quantity: line.quantity + 1, on_hand: onHand }
            : line,
        );
      }
      return [...current, {
        item_id: item.id,
        sku: item.sku,
        name: item.name,
        quantity: 1,
        on_hand: onHand,
        source_location_id: sourceLocationId,
        source_name: sourceName,
      }];
    });
    setStatus(`Added ${item.name} from ${sourceName}`);
  }, [availableAtSource, sourceLocationId, sourceName]);

  const addCode = useCallback(async (code: string) => {
    setError(null);
    try {
      const result = await api<{ item: LookupItem | null; matches: LookupItem[] }>(
        `/api/checkout/lookup?code=${encodeURIComponent(code)}`,
        "GET",
      );
      if (result.item) {
        addItem(result.item);
        return;
      }
      setChoices(result.matches);
      setStatus(null);
    } catch (err) {
      setChoices([]);
      setError((err as Error).message);
    }
  }, [addItem]);

  const addCodeRef = useRef(addCode);
  addCodeRef.current = addCode;

  const stopCamera = useCallback(() => {
    cameraSession.current++;
    controlsRef.current?.stop();
    controlsRef.current = null;
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Camera access isn't available here (browsers require HTTPS on phones/LAN). Type a name or use a USB scanner instead.");
      return;
    }
    const session = ++cameraSession.current;
    setCameraActive(true);
    try {
      const { BrowserMultiFormatReader } = await import("@zxing/browser");
      if (cameraSession.current !== session) return;
      const reader = new BrowserMultiFormatReader(undefined, { delayBetweenScanAttempts: 150 });
      const scanner = await reader.decodeFromConstraints(
        { video: { facingMode: { ideal: "environment" } } },
        videoRef.current!,
        (res) => {
          if (!res || cameraSession.current !== session) return;
          const code = res.getText().trim();
          if (!code) return;
          const now = Date.now();
          if (code === lastScan.current.code && now - lastScan.current.at < SAME_CODE_MS) return;
          lastScan.current = { code, at: now };
          void addCodeRef.current(code);
          if (navigator.vibrate) navigator.vibrate(40);
        },
      );
      if (cameraSession.current === session) controlsRef.current = scanner;
      else scanner.stop();
    } catch (err) {
      if (cameraSession.current !== session) return;
      const name = (err as Error).name;
      setCameraError(
        name === "NotAllowedError"
          ? "Camera permission was denied. Allow camera access in your browser settings and try again."
          : name === "NotFoundError"
            ? "No camera was found on this device."
            : "Couldn't start the camera.",
      );
      stopCamera();
    }
  }, [stopCamera]);

  useEffect(() => stopCamera, [stopCamera]);

  function setQuantity(itemId: number, source: number | null, quantity: number) {
    setLines((current) =>
      current.map((line) =>
        line.item_id === itemId && line.source_location_id === source
          ? { ...line, quantity: Math.max(1, quantity) }
          : line,
      ),
    );
  }

  async function processCheckout() {
    stopCamera();
    setSaving(true);
    setError(null);
    try {
      const result = await api<{ id: number }>("/api/checkout", "POST", {
        kind,
        reason,
        reference,
        customer_id: customerId || null,
        device_id: deviceId || null,
        loaner_device_id: kind === "loan" ? loanerDeviceId || null : null,
        due_date: kind === "loan" ? dueDate || "" : "",
        car_location_id: carId || sourceId || null,
        lines: lines.map((line) => ({
          item_id: line.item_id,
          quantity: line.quantity,
          source_location_id: line.source_location_id,
        })),
      });
      router.push(`/checkout/${result.id}`);
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  const totalUnits = lines.reduce((sum, line) => sum + line.quantity, 0);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <div className="min-w-0 space-y-4">
        <div className="card space-y-4 p-5">
          <h2 className="text-sm font-semibold text-slate-800">{kind === "loan" ? "Loan details" : "Job details"}</h2>
          <div>
            <label className="field-label" htmlFor="checkout-kind">Checkout type</label>
            <select
              id="checkout-kind"
              className="input"
              value={kind}
              onChange={(e) => setKind(e.target.value as "onsite" | "other" | "loan")}
            >
              <option value="onsite">Onsite job</option>
              <option value="loan">Customer loan (spare device / adapters)</option>
              <option value="other">Other checkout</option>
            </select>
          </div>
          {kind === "onsite" || kind === "loan" ? (
            <>
              <div>
                <label className="field-label" htmlFor="checkout-customer">
                  {kind === "loan" ? "Customer" : "Customer (optional)"}
                </label>
                <select
                  id="checkout-customer"
                  className="input"
                  value={customerId}
                  required={kind === "loan"}
                  onChange={(e) => {
                    setCustomerId(e.target.value);
                    setDeviceId("");
                  }}
                >
                  <option value="">{kind === "loan" ? "Select a customer…" : "No customer"}</option>
                  {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              {kind === "loan" && (
                <>
                  <div>
                    <label className="field-label" htmlFor="checkout-loaner">Loaner device (optional, In stock)</label>
                    <select
                      id="checkout-loaner"
                      className="input"
                      value={loanerDeviceId}
                      onChange={(e) => setLoanerDeviceId(e.target.value)}
                    >
                      <option value="">No loaner device (accessories only)</option>
                      {loanerDevices.map((d) => (
                        <option key={d.id} value={d.id}>{deviceChoiceLabel(d.asset_tag, d.label)}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="field-label" htmlFor="checkout-due">Expected return date (optional)</label>
                    <input
                      id="checkout-due"
                      type="date"
                      className="input"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                    />
                  </div>
                </>
              )}
              <div>
                <label className="field-label" htmlFor="checkout-reference">Ticket or PO (optional)</label>
                <input id="checkout-reference" className="input" value={reference} onChange={(e) => setReference(e.target.value)} />
              </div>
              <div>
                <label className="field-label" htmlFor="checkout-device">
                  {kind === "loan" ? "Customer device being covered (optional)" : "Device"}
                </label>
                <select
                  id="checkout-device"
                  className="input"
                  value={deviceId}
                  onChange={(e) => {
                    const nextDeviceId = e.target.value;
                    setDeviceId(nextDeviceId);
                    const device = devices.find((row) => String(row.id) === nextDeviceId);
                    setCustomerId((current) => customerIdAfterChoosingDevice(current, device?.customer_id));
                  }}
                >
                  <option value="">No device</option>
                  {visibleDevices.map((d) => (
                    <option key={d.id} value={d.id}>{deviceChoiceLabel(d.asset_tag, d.label)}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="field-label" htmlFor="checkout-car">Car on this job (optional)</label>
                <select id="checkout-car" className="input" value={carId} onChange={(e) => setCarId(e.target.value)}>
                  <option value="">No car</option>
                  {cars.map((car) => <option key={car.id} value={car.id}>{car.name}</option>)}
                </select>
              </div>
              <div>
                <label className="field-label" htmlFor="checkout-source">Take stock from</label>
                <select
                  id="checkout-source"
                  className="input"
                  value={sourceId}
                  onChange={(e) => {
                    setSourceId(e.target.value);
                    if (e.target.value) setCarId(e.target.value);
                  }}
                >
                  <option value="">Warehouse</option>
                  {cars.map((car) => <option key={car.id} value={car.id}>{car.name}</option>)}
                </select>
              </div>
              {kind === "loan" && (
                <div>
                  <label className="field-label" htmlFor="checkout-loan-reason">Note (optional)</label>
                  <input
                    id="checkout-loan-reason"
                    className="input"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Warranty replacement loaner, temporary workstation…"
                  />
                </div>
              )}
            </>
          ) : (
            <>
              <div>
                <label className="field-label" htmlFor="checkout-reason">Reason</label>
                <input
                  id="checkout-reason"
                  className="input"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Loaner kit, shop use…"
                  required
                />
              </div>
              <div>
                <label className="field-label" htmlFor="checkout-car-other">Car on this job (optional)</label>
                <select id="checkout-car-other" className="input" value={carId} onChange={(e) => setCarId(e.target.value)}>
                  <option value="">No car</option>
                  {cars.map((car) => <option key={car.id} value={car.id}>{car.name}</option>)}
                </select>
              </div>
              <div>
                <label className="field-label" htmlFor="checkout-source-other">Take stock from</label>
                <select
                  id="checkout-source-other"
                  className="input"
                  value={sourceId}
                  onChange={(e) => {
                    setSourceId(e.target.value);
                    if (e.target.value) setCarId(e.target.value);
                  }}
                >
                  <option value="">Warehouse</option>
                  {cars.map((car) => <option key={car.id} value={car.id}>{car.name}</option>)}
                </select>
              </div>
            </>
          )}
        </div>

        <div className="card overflow-hidden">
          <div className="border-b border-slate-100 p-4">
            <label className="field-label" htmlFor="checkout-item-search">Quick pick &amp; scan</label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  ref={searchInputRef}
                  id="checkout-item-search"
                  type="search"
                  className="input pl-9"
                  placeholder="Search by name, SKU, or scan barcode…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      const trimmed = query.trim();
                      if (!trimmed) return;
                      if (filteredItems.length === 1) {
                        addItem(filteredItems[0]);
                      } else {
                        void addCode(trimmed);
                      }
                      setQuery("");
                      searchInputRef.current?.focus();
                    }
                  }}
                  disabled={saving}
                />
              </div>
              {cameraActive ? (
                <button type="button" className="btn-secondary shrink-0" onClick={stopCamera}>
                  <CameraOff className="h-4 w-4" />
                  <span className="hidden sm:inline">Stop</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-secondary shrink-0"
                  onClick={() => void startCamera()}
                  disabled={saving}
                  title="Scan barcode with camera"
                >
                  <Camera className="h-4 w-4" />
                  <span className="hidden sm:inline">Scan</span>
                </button>
              )}
            </div>
            {cameraError && (
              <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{cameraError}</p>
            )}
          </div>

          {cameraActive && (
            <div className="relative aspect-[16/9] border-b border-slate-100 bg-slate-900">
              <video ref={videoRef} className="h-full w-full object-cover" muted playsInline />
              <div className="pointer-events-none absolute inset-0 grid place-items-center">
                <div className="h-1/2 w-3/4 rounded-xl border-2 border-white/80 shadow-[0_0_0_9999px_rgba(15,23,42,0.35)]" />
              </div>
            </div>
          )}

          {filteredItems.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-slate-500">
              {items.length === 0 ? "No in-stock items available." : `No in-stock items match "${query.trim()}". Press Enter to look up a barcode.`}
            </p>
          ) : (
            <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto">
              {filteredItems.map((item) => {
                const pending = lines.find((line) => line.item_id === item.id);
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-slate-50 disabled:opacity-50"
                      disabled={saving}
                      onClick={() => addItem(item)}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-slate-900">{item.name}</span>
                        <span className="font-mono text-xs text-slate-500">
                          {item.sku} · {item.warehouse_quantity} warehouse · {item.quantity} total
                        </span>
                      </span>
                      {pending && (
                        <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
                          {pending.quantity} in list
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700">
                        <Plus className="h-3.5 w-3.5" /> Add
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      <div className="min-w-0 space-y-4">
        {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        {status && !error && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{status}</p>}
        {choices.length > 0 && (
          <div className="card overflow-hidden">
            <div className="border-b border-slate-100 px-5 py-3.5">
              <h2 className="text-sm font-semibold text-slate-800">Matching items</h2>
              <p className="text-xs text-slate-500">Several items match that name. Pick the one leaving the stockroom.</p>
            </div>
            <ul className="divide-y divide-slate-100">
              {choices.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-slate-50"
                    onClick={() => addItem(item)}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-slate-900">{item.name}</span>
                      <span className="font-mono text-xs text-slate-500">{item.sku}</span>
                    </span>
                    <span className="text-sm text-slate-500">{item.warehouse_quantity ?? item.quantity} warehouse</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="card overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-800">
              Pending items{totalUnits > 0 ? ` (${totalUnits})` : ""}
            </h2>
            <p className="text-xs text-slate-500">Tap an item on the left or scan a barcode. Nothing leaves stock until you process checkout.</p>
          </div>
          {lines.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-slate-500">
              {kind === "onsite"
                ? "Pick a device, or add stock items by name or barcode."
                : "Pick an item or scan a barcode to build this checkout."}
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {lines.map((line) => (
                <li key={`${line.item_id}:${line.source_location_id ?? 0}`} className="flex items-center gap-2 px-4 py-3 sm:gap-3 sm:px-5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-slate-900">{line.name}</div>
                    <div className="font-mono text-xs text-slate-500">{line.sku} · {line.on_hand} in {line.source_name}</div>
                    {line.quantity > line.on_hand && (
                      <div className="text-xs text-rose-600">More than on hand — checkout will be refused.</div>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      className="btn-secondary px-2 py-1.5"
                      aria-label={`Decrease quantity for ${line.name}`}
                      disabled={saving || line.quantity <= 1}
                      onClick={() => setQuantity(line.item_id, line.source_location_id, line.quantity - 1)}
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <input
                      type="number"
                      min={1}
                      className="input w-16 text-center tabular-nums"
                      aria-label={`Quantity for ${line.name}`}
                      value={line.quantity}
                      onChange={(e) => setQuantity(line.item_id, line.source_location_id, Number(e.target.value) || 1)}
                    />
                    <button
                      type="button"
                      className="btn-secondary px-2 py-1.5"
                      aria-label={`Increase quantity for ${line.name}`}
                      disabled={saving}
                      onClick={() => setQuantity(line.item_id, line.source_location_id, line.quantity + 1)}
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <button
                    type="button"
                    className="btn-ghost px-2 text-slate-400 hover:text-rose-600"
                    aria-label={`Remove ${line.name}`}
                    onClick={() => setLines((current) => current.filter((row) => !(row.item_id === line.item_id && row.source_location_id === line.source_location_id)))}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="border-t border-slate-100 p-4">
            <button
              type="button"
              className="btn-primary w-full justify-center"
              disabled={
                saving ||
                (lines.length === 0 && !(kind === "loan" && loanerDeviceId !== "") && !(kind === "onsite" && deviceId !== "")) ||
                (kind === "other" && reason.trim() === "") ||
                (kind === "loan" && customerId === "")
              }
              onClick={() => void processCheckout()}
            >
              {saving
                ? "Processing…"
                : kind === "loan"
                  ? `Start loan${totalUnits > 0 ? ` (+${totalUnits} item${totalUnits === 1 ? "" : "s"})` : ""}`
                  : `Process checkout${totalUnits > 0 ? ` (${totalUnits} unit${totalUnits === 1 ? "" : "s"})` : ""}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
