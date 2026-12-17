"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { userKeyOf } from "@/lib/offline/db";
import { discardSarSaves, syncSarSaves, unsentSarSaves } from "@/lib/offline/sar";
import { useMe, useSession } from "@/lib/session";

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many).replace("{n}", String(n));

/**
 * Sign-out that never loses a technician's signed SAR saved without signal (0013 § 20): with any waiting, it offers
 * "Sync now" (the default) and Cancel; deleting them is a separate destructive choice. Otherwise it signs out at once.
 */
export function useGuardedSignOut() {
  const me = useMe();
  const { logout } = useSession();
  const cache = useQueryClient();
  const userKey = me.role === "TECHNICIAN" ? userKeyOf(me.id, me.tenantId) : null;
  const [unsent, setUnsent] = useState<number | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [attention, setAttention] = useState(false);
  const syncButton = useRef<HTMLButtonElement>(null);

  const asking = useRef(false);

  async function request() {
    asking.current = true;
    const waiting = userKey ? await unsentSarSaves(userKey).catch(() => 0) : 0;
    asking.current = waiting > 0;
    if (!waiting) return void logout();
    setAttention(false);
    setUnsent(waiting);
  }

  async function syncNow() {
    if (!userKey) return;
    setSyncing(true);
    const result = await syncSarSaves(userKey, (save) => api("PUT", `/job-orders/${save.jobOrderId}/sar`, save.body)).catch(() => null);
    void cache.invalidateQueries({ queryKey: ["sar"] });
    const left = await unsentSarSaves(userKey).catch(() => 0);
    setAttention(!result || result.refused > 0 || left > 0);
    setUnsent(left);
    setSyncing(false);
  }

  const dialog = (
    <AlertDialog open={unsent !== null} onOpenChange={(open) => { if (!open) { asking.current = false; setUnsent(null); } }}>
      <AlertDialogContent
        onOpenAutoFocus={(event) => {
          // Sync now is the default choice, not Cancel.
          if (!syncButton.current) return;
          event.preventDefault();
          syncButton.current.focus();
        }}
      >
        {unsent ? (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle>Signed SARs not sent yet</AlertDialogTitle>
              <AlertDialogDescription>
                {plural(unsent, "{n} signed SAR saved on this phone hasn't been sent yet. Sync it before signing out.", "{n} signed SARs saved on this phone haven't been sent yet. Sync them before signing out.")}
              </AlertDialogDescription>
              {attention && <p className="text-sm text-destructive">Some SARs could not be sent. Open them from Today to see why.</p>}
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="h-11" disabled={syncing}>Cancel</AlertDialogCancel>
              <Button ref={syncButton} className="h-11" disabled={syncing} onClick={() => void syncNow()}>
                {syncing ? "Syncing…" : "Sync now"}
              </Button>
            </AlertDialogFooter>
            <AlertDialogAction className="h-11" variant="destructive" disabled={syncing} onClick={() => void (userKey && discardSarSaves(userKey).then(logout))}>
              {plural(unsent, "Delete {n} unsent SAR and sign out", "Delete {n} unsent SARs and sign out")}
            </AlertDialogAction>
          </>
        ) : (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle>{attention ? "Some SARs could not be sent" : "All signed SARs are sent"}</AlertDialogTitle>
              <AlertDialogDescription>
                {attention
                  ? "Their drafts stay on this phone. Open them from Today to see why, or sign out now."
                  : "You can sign out now."}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="h-11">Cancel</AlertDialogCancel>
              <AlertDialogAction className="h-11" onClick={() => void logout()}>Sign out</AlertDialogAction>
            </AlertDialogFooter>
          </>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );

  /** Whether the sign-out prompt is open or about to open. */
  const prompting = () => asking.current;

  return { request, dialog, prompting };
}
