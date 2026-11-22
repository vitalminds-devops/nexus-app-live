"use client";

import {
  HOLD_REASON_LABEL,
  JOB_ORDER_STATUS_LABEL,
  JOB_ORDER_STATUS_TONE,
  JOB_ORDER_TYPE_LABEL,
  type JobOrderStatus,
} from "@nexus/shared";
import { useQuery } from "@tanstack/react-query";
import { Check, CircleDot, X } from "lucide-react";
import { useState } from "react";
import { JobOrderActions, TransitionDialog } from "@/components/job-order-queue";
import { StatusBadge } from "@/components/status-badge";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { dateTime, fullName } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";
import type { AllowedTransition, JobOrderDetail, Named, Plan, StatusHistoryEntry } from "@/lib/types";

/** The road a close deal travels (0002). Each status maps to the step it sits on. */
const STEPS = ["Close deal", "Verification", "Validation", "Confirmation", "Dispatch", "Installed"] as const;
const STEP_OF: Partial<Record<JobOrderStatus, number>> = {
  FOR_VERIFICATION: 1,
  FOR_VALIDATION: 2,
  FOR_CONFIRMATION: 3,
  FOR_DISPATCH: 4,
  DISPATCHED: 4,
  PENDING: 4,
  RESCHEDULED: 4,
  OVERSPAN: 4,
  FULL_NAP: 4,
  FOC_INSTALLED: 5,
  ACTIVATED: 5,
  RESOLVED: 5,
};

const NEXT: Record<JobOrderStatus, string> = {
  FOR_VERIFICATION: "Next: Sales Support verifies the deal and its KYC documents.",
  FOR_VALIDATION: "Next: Sales Support validates the account.",
  FOR_CONFIRMATION: "Next: Sales Support or a BC officer confirms with the customer and sets the installation schedule.",
  FOR_DISPATCH: "Next: Dispatch assigns a crew.",
  DISPATCHED: "A crew is assigned and on its way.",
  PENDING: "Back with Dispatch: pending.",
  RESCHEDULED: "Back with Dispatch: rescheduled.",
  OVERSPAN: "Back with Dispatch: overspan.",
  FULL_NAP: "Back with Dispatch: the NAP is full.",
  FOC_INSTALLED: "Installed. Next: activation with the account number.",
  ACTIVATED: "Activated. The customer is a subscriber.",
  RESOLVED: "Resolved.",
  CANCELLED: "Cancelled. The reason is in the history below.",
  BLACKLISTED: "Blacklisted. The reason is in the history below.",
};

/** Where a stopped deal stopped: the step of the status it was cancelled or blacklisted from. */
function currentStep(status: JobOrderStatus, history: StatusHistoryEntry[] | undefined) {
  const step = STEP_OF[status];
  if (step !== undefined) return { step, stopped: false };
  const last = history?.findLast((h) => h.toStatus === status)?.fromStatus;
  return { step: (last && STEP_OF[last]) ?? 1, stopped: true };
}

function Stepper({ status, history }: { status: JobOrderStatus; history?: StatusHistoryEntry[] }) {
  const { step, stopped } = currentStep(status, history);
  const done = status === "ACTIVATED" || status === "RESOLVED";
  return (
    <ol className="flex items-start" aria-label="Progress">
      {STEPS.map((label, i) => {
        const state = i < step || (i === step && done) ? "done" : i === step ? (stopped ? "stopped" : "current") : "todo";
        return (
          <li key={label} className="flex flex-1 flex-col items-center gap-1.5 text-center" aria-current={state === "current" ? "step" : undefined}>
            <div className="flex w-full items-center">
              <span className={`h-0.5 flex-1 ${i === 0 ? "invisible" : i <= step ? "bg-success" : "bg-border"}`} />
              <span
                className={`flex size-6 shrink-0 items-center justify-center rounded-full border-2 ${
                  state === "done"
                    ? "border-success bg-success text-white"
                    : state === "current"
                      ? "border-info bg-info-soft text-info"
                      : state === "stopped"
                        ? "border-destructive bg-danger-soft text-destructive"
                        : "border-border bg-background text-muted-foreground"
                }`}
              >
                {state === "done" ? <Check className="size-3.5" /> : state === "stopped" ? <X className="size-3.5" /> : state === "current" ? <CircleDot className="size-3.5" /> : null}
              </span>
              <span className={`h-0.5 flex-1 ${i === STEPS.length - 1 ? "invisible" : i < step ? "bg-success" : "bg-border"}`} />
            </div>
            <span className={`text-[11px] leading-tight ${state === "todo" ? "text-muted-foreground" : "font-medium"}`}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** One job order: progress, what happens next, the deal, its history, and the moves this user may make. */
export function JobOrderSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const me = useMe();
  const tz = me.tenant?.timezone;
  const [move, setMove] = useState<AllowedTransition | null>(null);
  const jo = useQuery({ queryKey: ["job-order", id], queryFn: () => api<JobOrderDetail>("GET", `/job-orders/${id}`), enabled: !!id });
  const history = useQuery({
    queryKey: ["job-order", id, "history"],
    queryFn: () => api<StatusHistoryEntry[]>("GET", `/job-orders/${id}/history`),
    enabled: !!id,
  });
  const plans = useQuery({ queryKey: ["plans"], queryFn: () => api<Plan[]>("GET", "/plans"), enabled: !!id });
  const sources = useQuery({ queryKey: ["sales-sources"], queryFn: () => api<Named[]>("GET", "/sales-sources"), enabled: !!id });

  const j = jo.data;
  const plan = plans.data?.find((p) => p.id === j?.planId);
  const address = j && [j.serviceStreet, j.serviceBarangay, j.serviceCity, j.serviceProvince].filter(Boolean).join(", ");
  const details: [string, string][] = j
    ? [
        ["Customer", `${fullName(j.customer)}${j.customer.accountNumber ? ` · ${j.customer.accountNumber}` : ""}`],
        ["Plan", plan ? `${plan.family} · ${plan.name}` : "—"],
        ["Sales source", sources.data?.find((s) => s.id === j.salesSourceId)?.name ?? "—"],
        ["Installation type", j.installationType ?? "—"],
        ["Closed", dateTime(j.closedDealAt, tz)],
        ["Installation schedule", j.installationSchedule ? dateTime(j.installationSchedule, tz) : j.instantInstall ? "Instant install" : "Not set"],
        ["Service address", address || "—"],
        ...(j.isComplementary ? ([["Complementary", "Yes"]] as [string, string][]) : []),
      ]
    : [];

  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full gap-0 overflow-y-auto p-0 sm:max-w-lg">
        <SheetHeader className="border-b p-5">
          <SheetTitle className="text-xl">{j?.joNumber ?? "Job order"}</SheetTitle>
          <SheetDescription asChild>
            <div className="flex flex-wrap items-center gap-2">
              {j && (
                <>
                  <span>{JOB_ORDER_TYPE_LABEL[j.type]}</span>
                  <StatusBadge tone={JOB_ORDER_STATUS_TONE[j.status]}>{JOB_ORDER_STATUS_LABEL[j.status]}</StatusBadge>
                  {j.holdReason && <StatusBadge tone="warning">{`On hold: ${HOLD_REASON_LABEL[j.holdReason]}`}</StatusBadge>}
                </>
              )}
            </div>
          </SheetDescription>
        </SheetHeader>

        {!j ? (
          <div className="space-y-3 p-5">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : (
          <div className="space-y-6 p-5">
            {j.type === "ACTIVATION" && <Stepper status={j.status} history={history.data} />}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-canvas p-3 text-sm">
              <span>{NEXT[j.status]}</span>
              {can(me, "JOB_ORDERS", "U") && <JobOrderActions jo={j} onMove={setMove} button />}
            </div>

            <dl className="space-y-2.5 text-sm">
              {details.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4">
                  <dt className="shrink-0 text-muted-foreground">{k}</dt>
                  <dd className="text-right font-medium">{v}</dd>
                </div>
              ))}
            </dl>

            <section>
              <h3 className="mb-3 text-sm font-semibold">History</h3>
              <ol className="space-y-4 border-l pl-4">
                {history.data?.toReversed().map((h) => (
                  <li key={h.id} className="relative text-sm">
                    <span className="absolute top-1.5 -left-[21px] size-2.5 rounded-full border-2 border-background bg-muted-foreground" />
                    <div className="font-medium">
                      {h.fromStatus === h.toStatus
                        ? h.toHoldReason
                          ? `On hold: ${HOLD_REASON_LABEL[h.toHoldReason]}`
                          : "Hold released"
                        : h.fromStatus
                          ? `${JOB_ORDER_STATUS_LABEL[h.fromStatus]} → ${JOB_ORDER_STATUS_LABEL[h.toStatus]}`
                          : `Created in ${JOB_ORDER_STATUS_LABEL[h.toStatus]}`}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {fullName(h.createdBy)} · {dateTime(h.createdAt, tz)}
                    </div>
                    {h.note && <p className="mt-1 rounded-md bg-muted px-2 py-1.5 text-sm">{h.note}</p>}
                  </li>
                ))}
              </ol>
            </section>
          </div>
        )}
        {j && move && <TransitionDialog jo={j} transition={move} onClose={() => setMove(null)} />}
      </SheetContent>
    </Sheet>
  );
}
