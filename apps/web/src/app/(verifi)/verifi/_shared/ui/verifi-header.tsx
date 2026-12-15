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
import { useSession } from "@/lib/session";
import { clearDevice } from "../offline/db";
import { lastSignOut } from "../offline/profile";
import { unsentCount } from "../offline/queue";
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

/** Warns about unsent photos first (0013 Q0013-3); after a successful sign-out the phone keeps nothing of this user's. */
function SignOut({ online }: { online: boolean }) {
  const t = useT();
  const { logout } = useSession();
  const [unsent, setUnsent] = useState<number | null>(null);

  async function confirm() {
    const before = lastSignOut();
    await logout();
    // Nexus records a sign-out only when the server accepted it; otherwise its own banner offers a retry.
    if (lastSignOut() > before) await clearDevice();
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
        onClick={() => void unsentCount().then(setUnsent)}
      >
        <LogOut />
      </Button>
      <AlertDialog open={unsent !== null} onOpenChange={(open) => !open && setUnsent(null)}>
        <AlertDialogContent className="verifi-area">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("shell.signOutTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {unsent ? t("shell.unsentWarning", { n: unsent }) : t("shell.signOutBody")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11">{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction className="h-11" variant={unsent ? "destructive" : "default"} onClick={() => void confirm()}>
              {t("profile.signOut")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
