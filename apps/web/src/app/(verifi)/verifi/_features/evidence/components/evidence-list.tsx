"use client";

import { isOptional, photoLimit, requiredCount, scenariosSchema } from "@nexus/verifi-shared";
import { Camera } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useT } from "../../../_shared/ui/verifi-context";
import type { Job } from "../api";
import { useQueuedPhotos, useRecheck } from "../hooks";
import { PhotoTile } from "./photo-tile";

/** The job's photo steps (guide 9.5): required first in guide order, optional last; the SAR has its own card. */
export function EvidenceList({ job, editable }: { job: Job; editable: boolean }) {
  const t = useT();
  const queued = useQueuedPhotos(job.id);
  const recheck = useRecheck(job.id);
  const scenarios = scenariosSchema.parse(job.scenarios ?? {});
  const steps = job.requirements
    .filter((r) => r.code !== "SIGNED_SAR")
    .sort((a, b) => Number(isOptional(a)) - Number(isOptional(b)) || a.snapshot.order - b.snapshot.order);

  return (
    <section className="flex flex-col gap-4" aria-labelledby="evidence-heading">
      <h2 id="evidence-heading" className="text-lg font-semibold">
        {t("jobPage.evidence")}
      </h2>
      {recheck.isError && (
        <p role="alert" className="text-sm text-destructive">
          {recheck.error.message}
        </p>
      )}
      {steps.map((step) => {
        const photos = job.photos.filter((p) => p.category === step.code);
        const onPhone = (queued.data ?? []).filter((p) => p.category === step.code);
        const needed = requiredCount(step, scenarios);
        const optional = isOptional(step);
        const full = photos.length + onPhone.length >= photoLimit(step.minPhotos);
        return (
          <article key={step.code} className="flex flex-col gap-3 rounded-xl border p-4" aria-label={step.snapshot.title}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-semibold">{step.snapshot.title}</h3>
                <p className="text-xs text-muted-foreground">
                  {optional || !needed ? t("jobPage.optional") : t("jobPage.uploadedOf", { n: photos.length, total: needed })}
                </p>
              </div>
              {editable && !full && (
                <Button asChild size="icon" className="size-11 shrink-0" aria-label={`${t("capture.takePhoto")}: ${step.snapshot.title}`}>
                  <Link href={`/verifi/jobs/${job.id}/capture/${step.code}`}>
                    <Camera />
                  </Link>
                </Button>
              )}
            </div>
            <p className="text-sm text-muted-foreground">{step.snapshot.instructions}</p>
            {onPhone.length > 0 && (
              <p role="status" className="rounded-md bg-muted p-2 text-sm">
                {t("a11y.photosSaved", { n: onPhone.length })}
                {onPhone.some((p) => p.error) && ` · ${onPhone.find((p) => p.error)!.error}`}
              </p>
            )}
            {photos.map((photo) => (
              <PhotoTile
                key={photo.id}
                photo={photo}
                title={step.snapshot.title}
                jobId={job.id}
                editable={editable}
                rechecking={recheck.isPending && recheck.variables === photo.id}
                onRecheck={() => recheck.mutate(photo.id)}
              />
            ))}
          </article>
        );
      })}
    </section>
  );
}
