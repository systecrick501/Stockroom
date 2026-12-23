"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { MAX_PHOTO_BYTES, PHOTO_ACCEPT } from "@/lib/device-photo-rules";

export type DevicePhoto = {
  id: number;
  original_name: string;
  uploaded_by_name: string;
  created_at: string;
  checkout_session_id: number | null;
};

export function DevicePhotos({
  deviceId,
  photos,
  canManage,
}: {
  deviceId: number;
  photos: DevicePhoto[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function upload(file: File | undefined) {
    if (!file) return;
    setSaving(true);
    setError(null);
    try {
      if (file.size > MAX_PHOTO_BYTES) throw new Error("Photos must be 5 MB or smaller.");
      const body = new FormData();
      body.set("photo", file);
      const res = await fetch(`/api/devices/${deviceId}/photos`, { method: "POST", body });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Could not save the photo");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function remove(photoId: number) {
    if (!window.confirm("Remove this photo from the device?")) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/devices/${deviceId}/photos/${photoId}`, { method: "DELETE" });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Could not remove the photo");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      {photos.length === 0 ? (
        <p className="text-sm text-slate-500">No photos on this device yet.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {photos.map((photo) => (
            <li key={photo.id} className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
              <a href={`/api/devices/${deviceId}/photos/${photo.id}`} target="_blank" rel="noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/api/devices/${deviceId}/photos/${photo.id}`}
                  alt={photo.original_name || "Device photo"}
                  className="aspect-square w-full object-cover"
                />
              </a>
              <div className="space-y-1 px-2 py-2">
                <p className="truncate text-xs text-slate-500">{photo.uploaded_by_name || "Staff"}</p>
                {canManage && (
                  <button type="button" className="text-xs font-medium text-rose-600 hover:underline" disabled={saving} onClick={() => void remove(photo.id)}>
                    Remove
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {canManage && (
        <label className="block">
          <span className="field-label">Add photo</span>
          <input
            type="file"
            accept={PHOTO_ACCEPT}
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
      )}
      {error && <p className="text-sm text-rose-600">{error}</p>}
    </div>
  );
}
