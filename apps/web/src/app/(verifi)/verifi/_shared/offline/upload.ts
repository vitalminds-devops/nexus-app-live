import { UPLOAD_TIMEOUT_MS, verifiApi } from "../api-client";
import type { QueuedPhoto } from "./db";

/** One queued photo to `POST /verifi/jobs/:id/photos` (section 6.3); a replay with the same clientId returns the stored photo. */
export function uploadQueuedPhoto(photo: QueuedPhoto) {
  const form = new FormData();
  const fields: Record<string, string | number | undefined> = {
    category: photo.category,
    clientId: photo.clientId,
    capturedAt: photo.capturedAt,
    sha256: photo.sha256,
    latitude: photo.latitude,
    longitude: photo.longitude,
    locationAccuracy: photo.locationAccuracy,
    replacesId: photo.replacesId,
  };
  for (const [name, value] of Object.entries(fields)) if (value !== undefined) form.append(name, String(value));
  form.append("photo", photo.photo, `${photo.clientId}.jpg`);
  return verifiApi("POST", `/jobs/${photo.jobId}/photos`, form, UPLOAD_TIMEOUT_MS);
}
