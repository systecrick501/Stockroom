"use client";

import { useState } from "react";
import { deviceChoiceLabel } from "@/lib/device-label";
import { MAX_PHOTO_BYTES, PHOTO_ACCEPT } from "@/lib/device-photo-rules";

export type CheckinPhotoDevice = { id: number; asset_tag: string; label: string | null };

export function CheckinPhotos({
  sessionId,
  devices,
}: {
  sessionId: number;
  devices: CheckinPhotoDevice[];
}) {
  const [deviceId, setDeviceId] = useState(devices[0]?.id ?? 0);
  const [saved, setSaved] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (devices.length === 0) return null;

  async function upload(file: File | undefined) {
    if (!file || !deviceId) return;
    setSaving(true);
    setError(null);
    try {
      if (file.size > MAX_PHOTO_BYTES) throw new Error("Photos must be 5 MB or smaller.");
      const body = new FormData();
      body.set("photo", file);
      body.set("checkout_session_id", String(sessionId));
      const res = await fetch(`/api/devices/${deviceId}/photos`, { method: "POST", body });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Could not save the photo");
      const tag = devices.find((device) => device.id === deviceId)?.asset_tag ?? "device";
      setSaved((current) => [...current, tag]);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="card overflow-hidden">
      <div className="border-b border-slate-100 px-5 py-3.5">
        <h2 className="text-sm font-semibold text-slate-800">Device photo</h2>
        <p className="text-xs text-slate-500">Optional. The photo stays on the device after check-in.</p>
      </div>
      <div className="space-y-3 p-4">
        {devices.length > 1 && (
          <label className="block">
            <span className="field-label">Device</span>
            <select className="input" value={deviceId} onChange={(e) => setDeviceId(Number(e.target.value))}>
              {devices.map((device) => (
                <option key={device.id} value={device.id}>
                  {deviceChoiceLabel(device.asset_tag, device.label)}
                </option>
              ))}
            </select>
          </label>
        )}
        {devices.length === 1 && (
          <p className="text-sm text-slate-600">
            Photo for <span className="font-mono font-medium">{deviceChoiceLabel(devices[0].asset_tag, devices[0].label)}</span>
          </p>
        )}
        <label className="block">
          <span className="field-label">Take or choose a photo</span>
          <input
            type="file"
            accept={PHOTO_ACCEPT}
            capture="environment"
            className="input"
            disabled={saving}
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              e.currentTarget.value = "";
              void upload(file);
            }}
          />
          <span className="mt-1 block text-xs text-slate-500">JPEG, PNG, or WebP, up to 5 MB.</span>
        </label>
        {saved.length > 0 && (
          <p className="text-sm text-emerald-700">
            Saved {saved.length === 1 ? "a photo" : `${saved.length} photos`} on {saved[saved.length - 1]}.
          </p>
        )}
        {error && <p className="text-sm text-rose-600">{error}</p>}
      </div>
    </div>
  );
}
