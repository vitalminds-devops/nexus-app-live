"use client";

import { WifiOff } from "lucide-react";
import type { ReactNode } from "react";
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
import { Skeleton } from "@/components/ui/skeleton";
import { usePhotoSync, useVerifiServiceWorker } from "../offline/use-offline";
import { useVerifiGate } from "./use-verifi-gate";
import { useT, VerifiUserProvider } from "./verifi-context";
import { VerifiBottomNav } from "./verifi-bottom-nav";
import { VerifiHeader } from "./verifi-header";

/** The phone column every VeriFi page sits in (guide 9.1): its own colours, no Nexus sidebar. */
export function VerifiShell({ children }: { children: ReactNode }) {
  const t = useT();
  const gate = useVerifiGate();
  useVerifiServiceWorker();
  usePhotoSync(gate.state === "ready" && !gate.user.offline);

  return (
    <div className="verifi-area min-h-dvh flex-1 bg-muted">
      <div className="mx-auto flex min-h-dvh max-w-md flex-col bg-background">
        {gate.state === "ready" ? (
          <VerifiUserProvider value={gate.user}>
            <VerifiHeader />
            {gate.user.offline && (
              <p role="status" className="flex items-center gap-2 bg-muted px-4 py-2 text-sm text-muted-foreground">
                <WifiOff className="size-4 shrink-0" aria-hidden />
                {t("shell.offlineBanner")}
              </p>
            )}
            <main className="flex-1 pb-20">{children}</main>
            <VerifiBottomNav />
          </VerifiUserProvider>
        ) : gate.state === "no-profile" ? (
          <main className="flex flex-1 flex-col justify-center gap-2 p-6 text-center">
            <h1 className="text-lg font-semibold">{t("shell.noProfileTitle")}</h1>
            <p className="text-sm text-muted-foreground">{t("shell.noProfile")}</p>
          </main>
        ) : (
          <main aria-busy className="flex flex-1 flex-col gap-3 p-4">
            <p className="sr-only">{t("app.preparing")}</p>
            <Skeleton className="h-14" />
            <Skeleton className="h-32" />
            {gate.state === "switch" && <SwitchUser gate={gate} />}
          </main>
        )}
      </div>
    </div>
  );
}

function SwitchUser({ gate }: { gate: Extract<ReturnType<typeof useVerifiGate>, { state: "switch" }> }) {
  const t = useT();
  return (
    <AlertDialog open>
      <AlertDialogContent className="verifi-area">
        <AlertDialogHeader>
          <AlertDialogTitle>{t("shell.switchTitle")}</AlertDialogTitle>
          <AlertDialogDescription>{t("shell.switchWarning", { n: gate.unsent, name: gate.previousName })}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="h-11" onClick={gate.signOut}>
            {t("shell.switchSignOut")}
          </AlertDialogCancel>
          <AlertDialogAction className="h-11" variant="destructive" onClick={() => void gate.proceed()}>
            {t("shell.switchContinue")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
