"use client";

import { needsActivationDetails } from "@nexus/verifi-shared";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ActivationForm, DispatchStatusPanel } from "../../dispatch";
import { statusKey } from "../../jobs";
import { useT, useVerifiUser } from "../../../_shared/ui/verifi-context";
import { useActivation, useJob, useStart, useSubmit } from "../hooks";
import { EvidenceList } from "./evidence-list";
import { SiteConditions } from "./site-conditions";

const EDITABLE = ["IN_PROGRESS", "RETAKE_REQUIRED"];

/** The job page (guide 9.2: `JobView` composed of evidence, dispatch and a details panel). */
export function JobView({ id }: { id: string }) {
  const t = useT();
  const user = useVerifiUser();
  const job = useJob(id);
  const start = useStart(id);
  const activation = useActivation(id);
  const submit = useSubmit(id);

  if (job.isError)
    return (
      <p role="alert" className="p-4 text-sm text-destructive">
        {t("jobPage.openFailed")} {job.error.message}
      </p>
    );
  if (!job.data)
    return (
      <div aria-busy className="flex flex-col gap-3 p-4">
        <Skeleton className="h-24" />
        <Skeleton className="h-64" />
      </div>
    );

  const j = job.data;
  const technician = user.role === "TECHNICIAN";
  const editable = technician && EDITABLE.includes(j.status);
  return (
    <div className="flex flex-col gap-4 p-4">
      <Link href="/verifi/jobs" className="flex min-h-11 items-center gap-1 self-start text-sm text-muted-foreground">
        <ArrowLeft className="size-4" aria-hidden /> {t("jobPage.back")}
      </Link>
      <header className="flex flex-col gap-1">
        <p className="text-xs text-muted-foreground">
          {j.jobOrder.joNumber} · {j.installationType}
        </p>
        <h1 className="text-xl font-semibold">{j.jobOrder.customerName}</h1>
        <p className="text-sm text-muted-foreground">{j.jobOrder.address}</p>
        <Badge className="mt-1 self-start">{t(statusKey(j.status))}</Badge>
      </header>

      {technician && j.status === "ASSIGNED" && (
        <Button className="h-11" disabled={start.isPending} onClick={() => start.mutate()}>
          {t("jobs.start")}
        </Button>
      )}
      {start.isError && <p role="alert" className="text-sm text-destructive">{start.error.message}</p>}

      <DispatchStatusPanel jobOrderId={j.jobOrderId} />
      {needsActivationDetails(j) && (
        <ActivationForm
          key={j.revision}
          initial={j.jobOrder}
          disabled={!editable}
          saving={activation.isPending}
          error={activation.isError ? activation.error.message : null}
          onSave={(details) => activation.mutate(details)}
        />
      )}
      <SiteConditions job={j} editable={editable} />
      <EvidenceList job={j} editable={editable} />

      <section className="flex flex-col gap-2 rounded-xl border p-4" aria-label={t("screens.sar")}>
        <h2 className="font-semibold">{t("screens.sarTitle")}</h2>
        <p className="text-sm text-muted-foreground">
          {j.sar.state === "COMPLETED"
            ? t("screens.sarCompleted", { number: j.sar.number ?? "" })
            : j.sar.state === "UNSIGNED"
              ? t("screens.sarUnsigned")
              : t("jobPage.blockers.sar")}
        </p>
        {technician && (
          <Button asChild variant="outline" className="h-11">
            <Link href={`/verifi/jobs/${j.id}/sar`}>{t("screens.openSar")}</Link>
          </Button>
        )}
      </section>

      {editable && (
        <div className="sticky bottom-16 flex flex-col gap-2 rounded-xl border bg-background p-3 shadow-sm">
          {submit.isError && (
            <p role="alert" className="text-sm text-destructive">
              {submit.error.message}
            </p>
          )}
          <Button className="h-11" disabled={submit.isPending} onClick={() => submit.mutate()}>
            {t("screens.submitInstallation")}
          </Button>
        </div>
      )}
      {j.status === "APPROVED" && (
        <p role="status" className="rounded-xl bg-success/10 p-3 text-sm text-success">
          {t("statusBadge.approved")}
        </p>
      )}
    </div>
  );
}
