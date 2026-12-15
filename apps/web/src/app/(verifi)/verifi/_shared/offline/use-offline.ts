"use client";

import { useEffect } from "react";
import { useOfflineWorker } from "@/lib/offline/worker";
import { keepStorage } from "./db";
import { syncPhotos } from "./queue";
import { uploadQueuedPhoto } from "./upload";

/** Guide 9.6: Nexus's offline worker, scoped to /verifi (it controls no other Nexus page). */
export const useVerifiServiceWorker = () => useOfflineWorker("/verifi");

// Guide 9.5: on reconnect and periodically while the area is open.
const SYNC_EVERY_MS = 60_000;

/** Sends the user's queued photos while signed in online: now, whenever signal returns, and every minute. */
export function usePhotoSync(userKey: string | null) {
  useEffect(() => {
    if (!userKey) return;
    void keepStorage();
    const run = () => void syncPhotos(userKey, uploadQueuedPhoto);
    run();
    window.addEventListener("online", run);
    const timer = setInterval(run, SYNC_EVERY_MS);
    return () => {
      window.removeEventListener("online", run);
      clearInterval(timer);
    };
  }, [userKey]);
}
