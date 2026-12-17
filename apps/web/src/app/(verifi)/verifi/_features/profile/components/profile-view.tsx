"use client";

import { requirements } from "@nexus/verifi-shared";
import { useQuery } from "@tanstack/react-query";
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
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { LOCALE_KEY, savedLocale, type Locale } from "../../../_shared/i18n";
import { profileKey } from "../../../_shared/offline/profile";
import { discardPhoto, queuedPhotos, syncPhotos } from "../../../_shared/offline/queue";
import { uploadQueuedPhoto } from "../../../_shared/offline/upload";
import { useT, useVerifiUser } from "../../../_shared/ui/verifi-context";

const stepTitle = (code: string) => requirements.find((r) => r.code === code)?.title ?? code;

/** Profile (guide 9.2): the phone's photo queue (sync, retry, discard) and the app language. Account settings are Nexus's. */
export function ProfileView() {
  const t = useT();
  const user = useVerifiUser();
  const userKey = profileKey(user.userId, user.tenantId);
  const queue = useQuery({ queryKey: ["verifi", "queued", "all"], queryFn: () => queuedPhotos(userKey), networkMode: "always" });
  const [syncing, setSyncing] = useState<string | "all" | null>(null);
  const [discarding, setDiscarding] = useState<string | null>(null);
  const [attention, setAttention] = useState(false);

  async function sync(clientId?: string) {
    setSyncing(clientId ?? "all");
    const result = await syncPhotos(userKey, uploadQueuedPhoto, clientId);
    setAttention(result.kept > 0);
    await queue.refetch();
    setSyncing(null);
  }

  function setLocale(locale: Locale) {
    try {
      localStorage.setItem(LOCALE_KEY, locale);
      // The same tab hears no storage event of its own: announce it.
      window.dispatchEvent(new StorageEvent("storage", { key: LOCALE_KEY }));
    } catch {
      // Storage blocked: the language stays English.
    }
  }

  const photos = queue.data ?? [];
  return (
    <section className="flex flex-col gap-4 p-4">
      <h1 className="text-xl font-semibold">{t("profile.title")}</h1>
      <section className="flex flex-col gap-3 rounded-xl border p-4" aria-labelledby="device-heading">
        <h2 id="device-heading" className="font-semibold">
          {t("profile.onDevice")} · {photos.length} {t("profile.pending")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("profile.devicePhotos")}</p>
        {photos.length > 0 && (
          <Button className="h-11" disabled={!!syncing || user.offline} onClick={() => void sync()}>
            {syncing === "all" ? t("profile.syncing") : t("profile.syncPending")}
          </Button>
        )}
        {queue.data && (
          <p role="status" className={`text-sm ${attention ? "text-destructive" : "text-muted-foreground"}`}>
            {photos.length === 0 ? t("profile.allSynced") : attention ? t("profile.syncAttention") : null}
          </p>
        )}
        <ul className="flex flex-col gap-2">
          {photos.map((p) => (
            <li key={p.clientId} className="flex flex-col gap-2 rounded-lg border p-3" aria-label={stepTitle(p.category)}>
              <p className="text-sm font-medium">{stepTitle(p.category)}</p>
              <p className="text-xs text-muted-foreground">{new Date(p.capturedAt).toLocaleString()}</p>
              {p.error && <p className="text-sm text-destructive">{p.error}</p>}
              <div className="flex gap-2">
                <Button variant="outline" className="h-11 flex-1" disabled={!!syncing || user.offline} onClick={() => void sync(p.clientId)}>
                  {syncing === p.clientId ? t("profile.syncing") : t("profile.retry")}
                </Button>
                <Button variant="destructive" className="h-11 flex-1" disabled={!!syncing} onClick={() => setDiscarding(p.clientId)}>
                  {t("profile.discard")}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <label className="flex flex-col gap-1 rounded-xl border p-4">
        <span className="font-semibold">{t("settings.languageTitle")}</span>
        <span className="text-sm text-muted-foreground">{t("settings.languageDescription")}</span>
        <NativeSelect className="mt-2 w-full! [&>select]:min-h-11" aria-label={t("settings.languageLabel")} defaultValue={savedLocale()} onChange={(e) => setLocale(e.target.value as Locale)}>
          <NativeSelectOption value="en">{t("settings.english")}</NativeSelectOption>
          <NativeSelectOption value="tl">{t("settings.tagalog")}</NativeSelectOption>
        </NativeSelect>
      </label>

      <AlertDialog open={discarding !== null} onOpenChange={(open) => !open && setDiscarding(null)}>
        <AlertDialogContent className="verifi-area">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("jobPage.discardTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("jobPage.discardMessage")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11">{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="h-11"
              variant="destructive"
              onClick={() => void (discarding && discardPhoto(discarding).then(() => queue.refetch()))}
            >
              {t("jobPage.discardConfirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
