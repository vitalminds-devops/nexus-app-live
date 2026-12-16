"use client";

import { MIN_SHARPNESS } from "@nexus/verifi-shared";
import { useQueryClient } from "@tanstack/react-query";
import { SwitchCamera, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { frameQuality, overexposed } from "../../../_shared/device/frame-quality";
import { profileKey } from "../../../_shared/offline/profile";
import { queuePhoto, syncPhotos } from "../../../_shared/offline/queue";
import { uploadQueuedPhoto } from "../../../_shared/offline/upload";
import { useT, useVerifiUser } from "../../../_shared/ui/verifi-context";
import { useJob } from "../../evidence";
import { takeShot } from "../shutter";
import { useCamera, useLocation } from "../use-device";

const HINT_EVERY_MS = 700;

/** The capture screen (guide 9.4): live camera, location, a sharpness hint, and the photo saved on the phone first. */
export function CaptureView({ jobId, category, replacesId }: { jobId: string; category: string; replacesId: string | null }) {
  const t = useT();
  const user = useVerifiUser();
  const router = useRouter();
  const cache = useQueryClient();
  const job = useJob(jobId);
  const { video: videoRef, state: cameraState, flip } = useCamera();
  const location = useLocation();
  const [hint, setHint] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  // A live hint from the same measure as the server's blur check (A19).
  useEffect(() => {
    if (cameraState !== "ready") return;
    const timer = setInterval(() => {
      const video = videoRef.current;
      if (!video?.videoWidth) return;
      const quality = frameQuality(video, { x: 0, y: 0, width: video.videoWidth, height: video.videoHeight });
      setHint(
        quality.brightness < 25 ? t("capture.imageDark") : overexposed(quality) ? t("capture.imageBright") : quality.sharpnessVariance < MIN_SHARPNESS ? t("misc.holdSteady") : null,
      );
    }, HINT_EVERY_MS);
    return () => clearInterval(timer);
  }, [cameraState, videoRef, t]);

  const step = job.data?.requirements.find((r) => r.code === category);
  const blocked =
    job.isError || (!job.data && !job.isPending)
      ? t("capture.openOnlineFirst")
      : category === "SIGNED_SAR"
        ? t("capture.useSarForm")
        : job.data && !["IN_PROGRESS", "RETAKE_REQUIRED"].includes(job.data.status)
          ? t("capture.startFirst")
          : location.state === "denied"
            ? t("capture.locationDenied")
            : location.state === "unsupported"
              ? t("capture.locationUnsupported")
              : cameraState === "unavailable"
                ? t("capture.cameraUnavailable")
                : null;

  async function shoot() {
    const video = videoRef.current;
    if (!video || !job.data || saving) return;
    setSaving(true);
    setFailed(null);
    try {
      const fix = await location.fresh();
      const shot = await takeShot(video, job.data.jobOrder.joNumber, user.name, fix);
      const userKey = profileKey(user.userId, user.tenantId);
      // Saved on the phone before any upload (guide 9.4), with a clientId reused on every retry.
      await queuePhoto({
        clientId: crypto.randomUUID(),
        userKey,
        jobId,
        category,
        ...shot,
        ...(fix && { latitude: fix.latitude, longitude: fix.longitude, locationAccuracy: fix.accuracy }),
        ...(replacesId && { replacesId }),
      });
      void syncPhotos(userKey, uploadQueuedPhoto).then(() => cache.invalidateQueries({ queryKey: ["verifi"] }));
      // Back to the job page it came from: history works without signal, a new page load may not.
      if (window.history.length > 1) router.back();
      else router.push(`/verifi/jobs/${jobId}`);
    } catch {
      setFailed(t("capture.saveFailed"));
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold tracking-wider text-muted-foreground">{t("capture.guided")}</p>
          <h1 className="truncate text-lg font-semibold">{step?.snapshot.title ?? category}</h1>
        </div>
        <Button asChild variant="ghost" size="icon" className="size-11" aria-label={t("capture.closeCamera")}>
          <Link href={`/verifi/jobs/${jobId}`}>
            <X />
          </Link>
        </Button>
      </div>
      {step && <p className="text-sm text-muted-foreground">{step.snapshot.instructions}</p>}
      <div className="relative overflow-hidden rounded-xl bg-black">
        <video ref={videoRef} playsInline muted aria-label={t("capture.positionEvidence")} className="aspect-[3/4] w-full object-cover" />
        {cameraState === "starting" && <p className="absolute inset-0 grid place-items-center text-sm text-white">{t("capture.preparing")}</p>}
        {hint && cameraState === "ready" && (
          <p role="status" className="absolute inset-x-3 top-3 rounded-md bg-black/60 p-2 text-center text-sm text-white">
            {hint}
          </p>
        )}
      </div>
      {location.state === "locating" && <p className="text-sm text-muted-foreground">{t("capture.gettingLocation")}</p>}
      {location.state === "no-fix" && <p className="text-sm text-warning">{t("capture.noGpsFix")}</p>}
      {(blocked || failed) && (
        <p role="alert" className="text-sm text-destructive">
          {blocked ?? failed}
        </p>
      )}
      <div className="flex gap-2">
        <Button variant="outline" size="icon" className="size-11" aria-label={t("capture.flipCamera")} disabled={cameraState !== "ready"} onClick={flip}>
          <SwitchCamera />
        </Button>
        <Button className="h-11 flex-1" disabled={!!blocked || cameraState !== "ready" || location.state === "locating" || saving} onClick={() => void shoot()}>
          {saving ? t("capture.saving") : t("capture.takePhoto")}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">{t("capture.privacySync")}</p>
    </div>
  );
}
