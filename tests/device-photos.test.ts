import assert from "node:assert/strict";
import test from "node:test";
import {
  canAddCheckinPhoto,
  canManageDevicePhotos,
  detectPhotoKind,
  MAX_PHOTO_BYTES,
} from "../src/lib/device-photo-rules";

test("photo add and remove follow the device photo roles", () => {
  assert.equal(canManageDevicePhotos("admin"), true);
  assert.equal(canManageDevicePhotos("inventory_manager"), true);
  assert.equal(canManageDevicePhotos("technician"), false);
  assert.equal(canManageDevicePhotos("viewer"), false);
  assert.equal(canAddCheckinPhoto("technician"), true);
  assert.equal(canAddCheckinPhoto("inventory_manager"), true);
  assert.equal(canAddCheckinPhoto("admin"), true);
  assert.equal(canAddCheckinPhoto("viewer"), false);
});

test("only JPEG, PNG, and WebP bytes are accepted", () => {
  assert.equal(detectPhotoKind(Uint8Array.of(0xff, 0xd8, 0xff, 0x00))?.extension, "jpg");
  assert.equal(detectPhotoKind(Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))?.extension, "png");
  assert.equal(
    detectPhotoKind(Uint8Array.of(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50))?.extension,
    "webp",
  );
  assert.equal(detectPhotoKind(Uint8Array.of(0x47, 0x49, 0x46, 0x38)), null);
  assert.equal(MAX_PHOTO_BYTES, 5 * 1024 * 1024);
});
