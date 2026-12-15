"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { api } from "../api";
import { syncSarSaves } from "./sar";

// Guide 9.5: on reconnect and periodically while open.
const SYNC_EVERY_MS = 60_000;

/** Sends a signed-in technician's queued SAR saves: now, whenever signal returns, and every minute. */
export function useSarSync(userKey: string | null) {
  const cache = useQueryClient();
  useEffect(() => {
    if (!userKey) return;
    const run = () =>
      void syncSarSaves(userKey, (save) => api("PUT", `/job-orders/${save.jobOrderId}/sar`, save.body))
        .then(() => cache.invalidateQueries({ queryKey: ["sar"] }))
        .catch(() => undefined);
    run();
    window.addEventListener("online", run);
    const timer = setInterval(run, SYNC_EVERY_MS);
    return () => {
      window.removeEventListener("online", run);
      clearInterval(timer);
    };
  }, [userKey, cache]);
}
