"use client";

import { useEffect } from "react";

/**
 * Registers Nexus's offline service worker for one area (`/verifi`, `/today`) and hands it the files this page already
 * loaded, for the next start without signal. The scope is the area's path itself: no other Nexus page starts with it,
 * and the worker lives at the site root because a worker can't claim a scope above its own folder.
 */
export function useOfflineWorker(scope: "/verifi" | "/today") {
  useEffect(() => {
    // Dev builds change files on every save; the worker is for production builds only.
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register("/offline-sw.js", { scope })
      .then(() => navigator.serviceWorker.ready)
      .then((registration) => {
        // Scripts the browser served from its memory cache never reached the worker, so the page lists its own too.
        const send = () => {
          const urls = [
            ...performance.getEntriesByType("resource").map((entry) => entry.name),
            ...[...document.scripts].map((script) => script.src),
            ...[...document.querySelectorAll<HTMLLinkElement>("link[rel=stylesheet]")].map((link) => link.href),
          ].filter(Boolean);
          registration.active?.postMessage({ type: "offline-cache", urls });
        };
        send();
        // Files loaded after that but before the worker took control went past it: list them again once it has.
        if (!navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener("controllerchange", send, { once: true });
      })
      .catch(() => {
        // No offline start on this browser; online use is unaffected.
      });
  }, [scope]);
}
