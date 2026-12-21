"use client";

import type { IScannerControls } from "@zxing/browser";
import { Camera, CameraOff, Keyboard } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

const SAME_CODE_MS = 1500;

export function RapidScanner({
  onCode,
  disabled = false,
  placeholder = "Type a name, SKU, or scan a barcode…",
}: {
  onCode: (code: string) => void | Promise<void>;
  disabled?: boolean;
  placeholder?: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const cameraSession = useRef(0);
  const lastScan = useRef({ code: "", at: 0 });
  const inputRef = useRef<HTMLInputElement>(null);
  const onCodeRef = useRef(onCode);
  onCodeRef.current = onCode;
  const [active, setActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manual, setManual] = useState("");

  const emit = useCallback((raw: string, debounce: boolean) => {
    const code = raw.trim();
    if (!code || disabled) return;
    const now = Date.now();
    // Camera frames repeat the same barcode; USB and typed submits should count every scan.
    if (debounce && code === lastScan.current.code && now - lastScan.current.at < SAME_CODE_MS) return;
    lastScan.current = { code, at: now };
    void onCodeRef.current(code);
    if (navigator.vibrate) navigator.vibrate(40);
  }, [disabled]);

  const stop = useCallback(() => {
    cameraSession.current++;
    controlsRef.current?.stop();
    controlsRef.current = null;
    setActive(false);
  }, []);

  const start = useCallback(async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("This browser can't open the camera here. Use HTTPS, or type / use a USB scanner below.");
      return;
    }
    const session = ++cameraSession.current;
    setActive(true);
    try {
      const { BrowserMultiFormatReader } = await import("@zxing/browser");
      if (cameraSession.current !== session) return;
      const reader = new BrowserMultiFormatReader(undefined, { delayBetweenScanAttempts: 150 });
      const scanner = await reader.decodeFromConstraints(
        { video: { facingMode: { ideal: "environment" } } },
        videoRef.current!,
        (res) => {
          if (!res || cameraSession.current !== session) return;
          emit(res.getText(), true);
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
      stop();
    }
  }, [emit, stop]);

  useEffect(() => stop, [stop]);

  return (
    <div className="space-y-4">
      <div className="card overflow-hidden">
        <div className="relative aspect-[4/3] bg-slate-900">
          <video ref={videoRef} className={`h-full w-full object-cover ${active ? "" : "hidden"}`} muted playsInline />
          {active ? (
            <div className="pointer-events-none absolute inset-0 grid place-items-center">
              <div className="h-1/2 w-3/4 rounded-xl border-2 border-white/80 shadow-[0_0_0_9999px_rgba(15,23,42,0.35)]" />
            </div>
          ) : (
            <div className="absolute inset-0 grid place-items-center p-6 text-center text-slate-300">
              <div>
                <Camera className="mx-auto mb-3 h-10 w-10 text-slate-500" />
                <p className="text-sm">Type an item name, or scan its barcode or SKU. Each one is added as you go.</p>
              </div>
            </div>
          )}
        </div>
        <div className="flex items-center justify-between gap-3 p-4">
          <span className="text-sm text-slate-500">{active ? "Scanning…" : "Camera off"}</span>
          {active ? (
            <button type="button" className="btn-secondary" onClick={stop}><CameraOff className="h-4 w-4" /> Stop camera</button>
          ) : (
            <button type="button" className="btn-primary" onClick={start} disabled={disabled}><Camera className="h-4 w-4" /> Start camera</button>
          )}
        </div>
      </div>
      {cameraError && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{cameraError}</p>}
      <form
        className="card flex gap-2 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          emit(manual, false);
          setManual("");
          inputRef.current?.focus();
        }}
      >
        <div className="relative flex-1">
          <Keyboard className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input
            ref={inputRef}
            autoFocus
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            placeholder={placeholder}
            className="input pl-9"
            aria-label="Item name, barcode, or SKU"
            disabled={disabled}
          />
        </div>
        <button className="btn-secondary" disabled={disabled}>Add</button>
      </form>
    </div>
  );
}
