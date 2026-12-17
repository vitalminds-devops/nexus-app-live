"use client";

import { useEffect } from "react";
import { keepStorage } from "./db";
import { syncPhotos } from "./queue";
import { uploadQueuedPhoto } from "./upload";

// Guide 9.6. Scope /verifi, not /verifi/: the area's start page is /verifi itself. No Nexus path starts with /verifi,
// so the worker still controls VeriFi pages only. It lives at the site root because a worker's scope can't reach above
// its own folder.
export const SERVICE_WORKER = { url: "/verifi-sw.js", scope: "/verifi" };

/** Registers the area's service worker and hands it the files this page already loaded, for the next start without signal. */
export function useVerifiServiceWorker() {
  useEffect(() => {
    // Dev builds change files on every save; the worker is for production builds only.
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register(SERVICE_WORKER.url, { scope: SERVICE_WORKER.scope })
      .then(() => navigator.serviceWorker.ready)
      .then((registration) => {
        // Scripts the browser served from its memory cache never reached the worker, so the page lists its own too.
        const send = () => {
          const urls = [
            ...performance.getEntriesByType("resource").map((entry) => entry.name),
            ...[...document.scripts].map((script) => script.src),
            ...[...document.querySelectorAll<HTMLLinkElement>("link[rel=stylesheet]")].map((link) => link.href),
          ].filter(Boolean);
          registration.active?.postMessage({ type: "verifi-cache", urls });
        };
        send();
        // Files loaded after that but before the worker took control went past it: list them again once it has.
        if (!navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener("controllerchange", send, { once: true });
      })
      .catch(() => {
        // No offline start on this browser; online use is unaffected.
      });
  }, []);
}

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
