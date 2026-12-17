"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { fetchFile } from "@/lib/api";
import { useT } from "../../../_shared/ui/verifi-context";
import type { JobPhoto } from "../api";

const STATUS: Record<string, { key: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  PENDING: { key: "jobPage.photoStatus.checking", variant: "secondary" },
  PASSED: { key: "jobPage.photoStatus.passed", variant: "default" },
  FAILED: { key: "jobPage.photoStatus.failed", variant: "destructive" },
  RETAKE_REQUIRED: { key: "jobPage.photoStatus.retakeRequired", variant: "destructive" },
};

/** One uploaded photo: its thumbnail, its check's verdict and fix tip, an admin's reason, and Retake / Re-check. */
export function PhotoTile({
  photo,
  title,
  jobId,
  editable,
  rechecking,
  onRecheck,
}: {
  photo: JobPhoto;
  title: string;
  jobId: string;
  editable: boolean;
  rechecking: boolean;
  onRecheck: () => void;
}) {
  const t = useT();
  const check = photo.verifications[0];
  const sentBack = photo.decisions[0];
  const status = STATUS[photo.status] ?? STATUS.PENDING;
  const problems = (check?.findings ?? []).filter((f) => f.result !== "PASS");
  const thumbnail = useQuery({
    queryKey: ["verifi", "thumbnail", photo.id],
    queryFn: async () => URL.createObjectURL(await fetchFile(`/verifi/photos/${photo.id}/content?thumbnail=true`)),
    staleTime: Infinity,
    retry: false,
  });
  useEffect(() => () => void (thumbnail.data && URL.revokeObjectURL(thumbnail.data)), [thumbnail.data]);

  return (
    <article className="flex flex-col gap-2 rounded-lg border p-3" aria-label={t("jobPage.photoOf", { title })}>
      <div className="flex gap-3">
        {thumbnail.data ? (
          // A private file read with the session token: next/image can't send it.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumbnail.data} alt={t("jobPage.photoOf", { title })} className="size-20 shrink-0 rounded-md object-cover" />
        ) : (
          <div className="size-20 shrink-0 rounded-md bg-muted" aria-hidden />
        )}
        <div className="flex min-w-0 flex-col gap-1">
          <Badge variant={status.variant} className="self-start">
            {t(status.key)}
          </Badge>
          {check?.summary && <p className="text-sm">{check.summary}</p>}
        </div>
      </div>
      {sentBack && (
        <p className="rounded-md bg-destructive/10 p-2 text-sm text-destructive">
          <span className="font-medium">{t("jobPage.adminRetake")}:</span> {sentBack.reason}
        </p>
      )}
      {problems.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm text-muted-foreground">
          {problems.map((f) => (
            <li key={f.key}>{f.explanation}</li>
          ))}
        </ul>
      )}
      {check?.suggestion && photo.status !== "PASSED" && (
        <p className="text-sm">
          <span className="font-medium">{t("screens.howToFix")}</span>{" "}
          {check.suggestion}
        </p>
      )}
      {editable && photo.status !== "PASSED" && photo.status !== "PENDING" && (
        <div className="flex flex-wrap gap-2">
          <Button asChild className="h-11">
            <Link href={`/verifi/jobs/${jobId}/capture/${photo.category}?replaces=${photo.id}`}>{t("capture.retake")}</Link>
          </Button>
          {!sentBack && (
            <Button variant="outline" className="h-11" disabled={rechecking} onClick={onRecheck}>
              {t("screens.checkAgain")}
            </Button>
          )}
        </div>
      )}
    </article>
  );
}
