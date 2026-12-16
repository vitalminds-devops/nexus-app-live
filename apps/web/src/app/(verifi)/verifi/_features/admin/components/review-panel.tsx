"use client";

import { requirements } from "@nexus/verifi-shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { fetchFile } from "@/lib/api";
import { useT } from "../../../_shared/ui/verifi-context";
import { requestRetake, review, type ReviewPhoto, type ReviewStatus } from "../api";

const FILTERS: { status?: ReviewStatus; label: string }[] = [
  { label: "admin.all" },
  { status: "PASSED", label: "review.passed" },
  { status: "PENDING", label: "review.pending" },
  { status: "RETAKE", label: "review.retake" },
];
const title = (code: string) => requirements.find((r) => r.code === code)?.title ?? code;

/** Admin → Review: the last 7 days of photos; any can be sent back to the technician with a reason (section 6.7). */
export function ReviewPanel() {
  const t = useT();
  const [status, setStatus] = useState<ReviewStatus>();
  const [page, setPage] = useState(1);
  const [sending, setSending] = useState<ReviewPhoto | null>(null);
  const list = useQuery({ queryKey: ["verifi", "admin", "review", status, page], queryFn: () => review(status, page), refetchOnWindowFocus: true });

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">{t("review.description")}</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t("screens.filterPhotos")}>
        {FILTERS.map((f) => (
          <Button
            key={f.label}
            variant={status === f.status ? "default" : "outline"}
            className="h-11"
            aria-pressed={status === f.status}
            onClick={() => {
              setStatus(f.status);
              setPage(1);
            }}
          >
            {t(f.label)}
          </Button>
        ))}
      </div>
      {list.isError ? (
        <p role="alert" className="text-sm text-destructive">{list.error.message}</p>
      ) : !list.data ? (
        <Skeleton className="h-40" />
      ) : !list.data.rows.length ? (
        <p className="rounded-xl border p-6 text-center text-sm text-muted-foreground">{t("review.empty")}</p>
      ) : (
        <ul className="flex flex-col gap-3" aria-label={t("review.title")}>
          {list.data.rows.map((photo) => (
            <ReviewRow key={photo.id} photo={photo} onSendBack={() => setSending(photo)} />
          ))}
        </ul>
      )}
      {list.data && list.data.total > page * list.data.pageSize && (
        <Button variant="outline" className="h-11" onClick={() => setPage((p) => p + 1)}>
          {t("jobs.more")}
        </Button>
      )}
      <SendBack photo={sending} onClose={() => setSending(null)} />
    </div>
  );
}

function ReviewRow({ photo, onSendBack }: { photo: ReviewPhoto; onSendBack: () => void }) {
  const t = useT();
  const thumbnail = useQuery({
    queryKey: ["verifi", "thumbnail", photo.id],
    queryFn: async () => URL.createObjectURL(await fetchFile(`/verifi/photos/${photo.id}/content?thumbnail=true`)),
    staleTime: Infinity,
    retry: false,
  });
  useEffect(() => () => void (thumbnail.data && URL.revokeObjectURL(thumbnail.data)), [thumbnail.data]);
  const sentBack = photo.decisions[0];
  return (
    <li className="flex flex-col gap-2 rounded-xl border p-3" aria-label={`${title(photo.category)} · ${photo.job.customerName}`}>
      <div className="flex gap-3">
        {thumbnail.data ? (
          // A private file read with the session token: next/image can't send it.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumbnail.data} alt={t("jobPage.photoOf", { title: title(photo.category) })} className="size-20 shrink-0 rounded-md object-cover" />
        ) : (
          <div className="size-20 shrink-0 rounded-md bg-muted" aria-hidden />
        )}
        <div className="min-w-0 text-sm">
          <p className="font-medium">{title(photo.category)}</p>
          <p className="text-muted-foreground">
            <Link href={`/verifi/jobs/${photo.job.id}`} className="underline">{photo.job.joNumber}</Link> · {photo.job.customerName}
          </p>
          <p className="text-muted-foreground">{photo.technician}</p>
          <Badge variant={photo.status === "PASSED" ? "default" : photo.status === "PENDING" ? "secondary" : "destructive"} className="mt-1">
            {photo.status === "PASSED" ? t("review.passed") : photo.status === "PENDING" ? t("review.pending") : t("review.retake")}
          </Badge>
        </div>
      </div>
      {photo.verifications[0]?.summary && <p className="text-sm">{photo.verifications[0].summary}</p>}
      {sentBack ? (
        <p className="text-sm text-muted-foreground">
          {t("jobPage.adminRetake")}: {sentBack.reason}
        </p>
      ) : (
        <Button variant="outline" className="h-11" onClick={onSendBack}>
          {t("jobPage.requestRetake")}
        </Button>
      )}
    </li>
  );
}

function SendBack({ photo, onClose }: { photo: ReviewPhoto | null; onClose: () => void }) {
  const t = useT();
  const cache = useQueryClient();
  const [reason, setReason] = useState("");
  const send = useMutation({
    mutationFn: () => requestRetake(photo!.id, reason.trim()),
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ["verifi", "admin"] });
      setReason("");
      onClose();
    },
  });
  const tooShort = reason.trim().length < 5;
  return (
    <Dialog open={!!photo} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="verifi-area">
        <DialogHeader>
          <DialogTitle>{t("jobPage.requestRetake")}</DialogTitle>
          <DialogDescription>
            {photo?.job.status === "APPROVED" ? t("jobPage.requestRetakeApproved") : t("jobPage.requestRetakeHint")}
          </DialogDescription>
        </DialogHeader>
        <label className="flex flex-col gap-1 text-sm font-medium">
          {t("screens.reason")}
          <Textarea rows={3} maxLength={500} placeholder={t("jobPage.retakeReasonPlaceholder")} value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>
        {send.isError && <p role="alert" className="text-sm text-destructive">{send.error.message}</p>}
        <DialogFooter>
          <Button variant="outline" className="h-11" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button className="h-11" disabled={tooShort || send.isPending} onClick={() => send.mutate()}>
            {t("jobPage.sendBack")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
