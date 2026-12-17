import { drawStamp, stampLines, withFrameMarker } from "../../_shared/device/capture-stamp";
import { serverNow } from "../../_shared/device/clock";
import type { Fix } from "./use-device";

export interface Shot {
  photo: Blob;
  sha256: string;
  capturedAt: string;
}

const hex = (buffer: ArrayBuffer) => [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");

/**
 * The evidence photo from the live frame (guide 9.4): stamped with job order, technician, position and server time,
 * marked with the row where the stamp starts, and hashed (SHA-256 of the final bytes, sent with the upload).
 */
export async function takeShot(video: HTMLVideoElement, joNumber: string, technician: string, fix: Fix | null): Promise<Shot> {
  const capturedAt = serverNow();
  const lines = stampLines({ joNumber, technician, capturedAt, location: fix ?? undefined });
  const { canvas, top } = drawStamp(video, video.videoWidth, video.videoHeight, lines);
  const jpeg = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("The photo could not be encoded."))), "image/jpeg", 0.9));
  const bytes = withFrameMarker(new Uint8Array(await jpeg.arrayBuffer()), top);
  const sha256 = hex(await crypto.subtle.digest("SHA-256", bytes));
  return { photo: new Blob([bytes], { type: "image/jpeg" }), sha256, capturedAt: capturedAt.toISOString() };
}
