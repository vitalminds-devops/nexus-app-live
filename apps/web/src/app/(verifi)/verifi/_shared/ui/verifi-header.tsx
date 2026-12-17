"use client";

import { LogOut } from "lucide-react";
import { useState } from "react";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { discardSarSaves, syncSarSaves, unsentSarSaves } from "@/lib/offline/sar";
import { useSession } from "@/lib/session";
import { forgetUser, lastSignOut, profileKey } from "../offline/profile";
import { discardPhotos, syncPhotos, unsentCount } from "../offline/queue";
import { uploadQueuedPhoto } from "../offline/upload";
import { useOnline, useT, useVerifiUser } from "./verifi-context";

export function VerifiHeader() {
  const t = useT();
  const user = useVerifiUser();
  const online = useOnline() && !user.offline;
  return (
    <header className="sticky top-0 z-10 flex min-h-14 items-center gap-3 border-b bg-background px-4">
      <div className="min-w-0 flex-1">
        <p className="text-base font-semibold">VeriFi</p>
        <p className="truncate text-xs text-muted-foreground">{user.name}</p>
      </div>
      <Badge variant={online ? "secondary" : "destructive"}>{t(online ? "common.connected" : "common.offline")}</Badge>
      <SignOut online={online} />
    </header>
  );
}

/**
 * Unsent photos are kept, not lost (0013 Q0013-3): with any left, signing out offers "Sync now" (the default) and
 * Cancel; deleting them is a separate destructive choice. With none, it signs out and forgets the saved profile and jobs.
 */
function SignOut({ online }: { online: boolean }) {
  const t = useT();
  const { logout } = useSession();
  const { userId, tenantId } = useVerifiUser();
  const key = profileKey(userId, tenantId);
  const [unsent, setUnsent] = useState<number | null>(null);
  const [sars, setSars] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [attention, setAttention] = useState(false);
  // Photos and signed SARs both wait on the phone: neither is lost on sign-out without the user's choice.
  const count = async () => {
    setSars(await unsentSarSaves(key).catch(() => 0));
    return unsentCount(key);
  };

  async function syncNow() {
    setSyncing(true);
    const photos = await syncPhotos(key, uploadQueuedPhoto);
    const signed = await syncSarSaves(key, (save) => api("PUT", `/job-orders/${save.jobOrderId}/sar`, save.body)).catch(() => null);
    setAttention(photos.kept > 0 || !signed || signed.refused > 0);
    const left = await count();
    setUnsent(left + (await unsentSarSaves(key).catch(() => 0)));
    setSyncing(false);
  }

  async function signOut(deletePhotos: boolean) {
    if (deletePhotos) {
      await discardPhotos(key);
      await discardSarSaves(key).catch(() => undefined);
    }
    const before = lastSignOut();
    await logout();
    // Nexus records a sign-out only when the server accepted it; otherwise its own banner offers a retry.
    if (lastSignOut() > before) await forgetUser();
  }

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        className="size-11"
        aria-label={t("profile.signOut")}
        title={online ? undefined : t("shell.signOutOffline")}
        disabled={!online}
        onClick={() => {
          setAttention(false);
          void count().then(async (photos) => setUnsent(photos + (await unsentSarSaves(key).catch(() => 0))));
        }}
      >
        <LogOut />
      </Button>
      <AlertDialog open={unsent !== null} onOpenChange={(open) => !open && setUnsent(null)}>
        <AlertDialogContent className="verifi-area">
          {unsent ? (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>{t("shell.unsentTitle")}</AlertDialogTitle>
                <AlertDialogDescription>{t(sars ? "shell.unsentWithSars" : "shell.unsentBody", { n: unsent })}</AlertDialogDescription>
                {attention && <p className="text-sm text-destructive">{t("profile.syncAttention")}</p>}
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel className="h-11" disabled={syncing}>
                  {t("common.cancel")}
                </AlertDialogCancel>
                <Button className="h-11" autoFocus disabled={syncing} onClick={() => void syncNow()}>
                  {t(syncing ? "profile.syncing" : "shell.syncNow")}
                </Button>
              </AlertDialogFooter>
              <AlertDialogAction className="h-11" variant="destructive" disabled={syncing} onClick={() => void signOut(true)}>
                {t(sars ? "shell.deleteItemsAndSignOut" : "shell.deleteAndSignOut", { n: unsent })}
              </AlertDialogAction>
            </>
          ) : (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>{t("shell.signOutTitle")}</AlertDialogTitle>
                <AlertDialogDescription>{t("shell.signOutBody")}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel className="h-11">{t("common.cancel")}</AlertDialogCancel>
                <AlertDialogAction className="h-11" onClick={() => void signOut(false)}>
                  {t("profile.signOut")}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
