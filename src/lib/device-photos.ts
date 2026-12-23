import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Viewer } from "./auth";
import { one, sql } from "./db";
import {
  canAddCheckinPhoto,
  canManageDevicePhotos,
  detectPhotoKind,
  MAX_PHOTO_BYTES,
  MAX_PHOTOS_PER_DEVICE,
} from "./device-photo-rules";
import { ValidationError } from "./validate";

export type DevicePhotoRow = {
  id: number;
  device_id: number;
  content_type: string;
  byte_size: number;
  original_name: string;
  uploaded_by_name: string;
  checkout_session_id: number | null;
  created_at: string;
};

const STORED_NAME = /^[0-9]+\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;

export function photoDirectory(): string {
  const configured = process.env.STOCKROOM_PHOTO_DIR?.trim();
  return configured || path.join(process.cwd(), ".device-photos");
}

export async function listDevicePhotos(deviceId: number): Promise<DevicePhotoRow[]> {
  return sql<DevicePhotoRow>(
    `select id, device_id, content_type, byte_size, original_name, uploaded_by_name,
            checkout_session_id, created_at::text
     from device_photos where device_id = $1
     order by created_at desc, id desc`,
    [deviceId],
  );
}

export async function addDevicePhoto(
  deviceId: number,
  file: File,
  viewer: Viewer,
  checkoutSessionId: number | null,
): Promise<DevicePhotoRow> {
  const device = await one<{ id: number }>("select id from devices where id = $1", [deviceId]);
  if (!device) throw new ValidationError("Device not found");

  if (checkoutSessionId !== null) {
    if (!canAddCheckinPhoto(viewer.role)) {
      throw new ValidationError("Read-only accounts cannot add device photos.");
    }
    const session = await one<{
      status: string;
      device_id: number | null;
      loaner_device_id: number | null;
    }>("select status, device_id, loaner_device_id from checkout_sessions where id = $1", [checkoutSessionId]);
    if (!session) throw new ValidationError("Checkout session not found");
    if (session.status !== "open") throw new ValidationError("This checkout is already closed.");
    if (session.device_id !== deviceId && session.loaner_device_id !== deviceId) {
      throw new ValidationError("That device is not on this checkout.");
    }
  } else if (!canManageDevicePhotos(viewer.role)) {
    throw new ValidationError("Only inventory managers and admins can add photos on the device record.");
  }

  if (file.size <= 0) throw new ValidationError("Choose a photo to upload.");
  if (file.size > MAX_PHOTO_BYTES) throw new ValidationError("Photos must be 5 MB or smaller.");

  const count = await one<{ n: number }>("select count(*)::int as n from device_photos where device_id = $1", [deviceId]);
  if ((count?.n ?? 0) >= MAX_PHOTOS_PER_DEVICE) {
    throw new ValidationError(`A device can hold up to ${MAX_PHOTOS_PER_DEVICE} photos.`);
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength > MAX_PHOTO_BYTES) throw new ValidationError("Photos must be 5 MB or smaller.");
  const kind = detectPhotoKind(bytes);
  if (!kind) throw new ValidationError("Photos must be JPEG, PNG, or WebP.");

  const storedName = `${deviceId}/${randomUUID()}.${kind.extension}`;
  const absolute = photoPath(storedName);
  await mkdir(path.dirname(absolute), { recursive: true });
  await writeFile(absolute, bytes);

  try {
    const row = await one<DevicePhotoRow>(
      `insert into device_photos
         (device_id, stored_name, content_type, byte_size, original_name, uploaded_by_sub, uploaded_by_name, checkout_session_id)
       values ($1, $2, $3, $4, $5, $6, $7, $8)
       returning id, device_id, content_type, byte_size, original_name, uploaded_by_name, checkout_session_id, created_at::text`,
      [
        deviceId,
        storedName,
        kind.contentType,
        bytes.byteLength,
        file.name.slice(0, 180),
        viewer.sub,
        viewer.name,
        checkoutSessionId,
      ],
    );
    if (!row) throw new Error("Photo was not saved");
    return row;
  } catch (error) {
    await unlink(absolute).catch(() => undefined);
    throw error;
  }
}

export async function removeDevicePhoto(deviceId: number, photoId: number, viewer: Viewer): Promise<void> {
  if (!canManageDevicePhotos(viewer.role)) {
    throw new ValidationError("Only inventory managers and admins can remove device photos.");
  }
  const row = await one<{ stored_name: string }>(
    "delete from device_photos where id = $1 and device_id = $2 returning stored_name",
    [photoId, deviceId],
  );
  if (!row) throw new ValidationError("Photo not found");
  await unlink(photoPath(row.stored_name)).catch(() => undefined);
}

export async function readDevicePhoto(
  deviceId: number,
  photoId: number,
): Promise<{ bytes: Buffer; contentType: string } | null> {
  const row = await one<{ stored_name: string; content_type: string }>(
    "select stored_name, content_type from device_photos where id = $1 and device_id = $2",
    [photoId, deviceId],
  );
  if (!row) return null;
  try {
    return { bytes: await readFile(photoPath(row.stored_name)), contentType: row.content_type };
  } catch {
    return null;
  }
}

function photoPath(storedName: string): string {
  if (!STORED_NAME.test(storedName)) throw new ValidationError("Photo not found");
  const root = path.resolve(photoDirectory());
  const absolute = path.resolve(root, storedName);
  if (absolute !== root && !absolute.startsWith(root + path.sep)) throw new ValidationError("Photo not found");
  return absolute;
}
