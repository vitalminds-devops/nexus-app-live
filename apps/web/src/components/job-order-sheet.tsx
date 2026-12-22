"use client";

import {
  HOLD_REASON_LABEL,
  JOB_ORDER_SOURCE_LABEL,
  JOB_ORDER_STATUS_LABEL,
  JOB_ORDER_STATUS_TONE,
  JOB_ORDER_TYPE_LABEL,
  type JobOrderStatus,
} from "@nexus/shared";
import { useQuery } from "@tanstack/react-query";
import { ArrowRightCircle, Check, CircleDot, X } from "lucide-react";
import { useState } from "react";
import { JobOrderMaterials } from "@/components/job-order-materials";
import { ContactAttempts, DispatchAttempts, JobOrderAttachments, ModemPullOutRecord } from "@/components/job-order-records";
import { JobOrderActions } from "@/components/job-order-queue";
import { JobOrderSar } from "@/components/job-order-sar";
import { StatusBadge } from "@/components/status-badge";
import { TransitionDialog } from "@/components/transition-dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api } from "@/lib/api";
import { userKeyOf } from "@/lib/offline/db";
import { offlineRead } from "@/lib/offline/reads";
import { useReturnFocus } from "@/lib/focus";
import { dateTime, fullName } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";
import type { AllowedTransition, JobOrderDetail, Named, Plan, StatusHistoryEntry } from "@/lib/types";

/** Small uppercase section title (DESIGN-SYSTEM § 3, panel label). */
const SECTION = "mb-3 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase";

/** The road a close deal travels (0002). Each status maps to the step it sits on. */
// Short verbs: six steps share the panel's width (full words like "Confirmation" ran into each other).
const STEPS = ["Deal", "Verify", "Validate", "Confirm", "Dispatch", "Install"] as const;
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
          <li key={label} className="flex min-w-0 flex-1 flex-col items-center gap-2 text-center" aria-current={state === "current" ? "step" : undefined}>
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
            <span
              className={`w-max text-[11px] leading-tight tracking-tight whitespace-nowrap ${
                state === "current" ? "font-semibold text-info" : state === "stopped" ? "font-semibold text-destructive" : state === "todo" ? "text-muted-foreground" : "font-medium"
              }`}
            >
              {label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * One job order. Overview: progress, what happens next, the deal, materials, its history, and the moves this user may make.
 * The other tabs hold the records that hang off it: dispatch attempts, calls, attachments and, for a pull-out, its record.
 */
export function JobOrderSheet({ id, onClose, fallbackFocus }: { id: string | null; onClose: () => void; fallbackFocus?: () => HTMLElement | null | undefined }) {
  const me = useMe();
  const tz = me.tenant?.timezone;
  const [move, setMove] = useState<AllowedTransition | null>(null);
  // No Trigger opens this sheet, so focus goes back to whatever opened it.
  const returnFocus = useReturnFocus(fallbackFocus);
  // A technician's job orders stay readable without signal (0013 § 20); nobody else's are kept on the device.
  const fieldUser = me.role === "TECHNICIAN" ? userKeyOf(me.id, me.tenantId) : null;
  const jo = useQuery({
    queryKey: ["job-order", id],
    queryFn: () => offlineRead(fieldUser, `job-order:${id}`, () => api<JobOrderDetail>("GET", `/job-orders/${id}`)),
    enabled: !!id,
    networkMode: "offlineFirst",
  });
  const history = useQuery({
    queryKey: ["job-order", id, "history"],
    queryFn: () => api<StatusHistoryEntry[]>("GET", `/job-orders/${id}/history`),
    enabled: !!id,
  });
  // Sales reference data; roles without Sales read (technicians, inventory staff) see "—" instead of a 403.
  const salesData = !!id && can(me, "SALES", "R");
  const plans = useQuery({ queryKey: ["plans"], queryFn: () => api<Plan[]>("GET", "/plans"), enabled: salesData });
  const sources = useQuery({ queryKey: ["sales-sources"], queryFn: () => api<Named[]>("GET", "/sales-sources"), enabled: salesData });

  const j = jo.data;
  const plan = plans.data?.find((p) => p.id === j?.planId);
  const address = j && [j.serviceStreet, j.serviceBarangay, j.serviceCity, j.serviceProvince].filter(Boolean).join(", ");
  const details: [string, string][] = j
    ? [
        ["Account number", j.customer.accountNumber ?? "Not yet (set at activation)"],
        ["Source", JOB_ORDER_SOURCE_LABEL[j.source]],
        ["Plan", plan ? `${plan.family} · ${plan.name}` : "—"],
        ["Sales source", sources.data?.find((s) => s.id === j.salesSourceId)?.name ?? "—"],
        ["Installation type", j.installationType ?? "—"],
        ["Closed", dateTime(j.closedDealAt, tz)],
        ["Installation schedule", j.installationSchedule ? dateTime(j.installationSchedule, tz) : j.instantInstall ? "Instant install" : "Not set"],
        ["Service address", address || "—"],
        ...(j.dispatchRemarks ? ([["Remarks for dispatch", j.dispatchRemarks]] as [string, string][]) : []),
        ...(j.isComplementary ? ([["Complementary", "Yes"]] as [string, string][]) : []),
      ]
    : [];
  // Field data appears as the job order collects it (dispatch, field result, activation).
  const field: [string, string][] = j
    ? (
        [
          ["Dispatched", j.dispatchedAt && dateTime(j.dispatchedAt, tz)],
          ["Completed", j.completedAt && dateTime(j.completedAt, tz)],
          ["Activated", j.activatedAt && dateTime(j.activatedAt, tz)],
          ["NAP", j.napCode && (j.napPortNumber === null ? j.napCode : `${j.napCode} · port ${j.napPortNumber}`)],
          ["Modem serial", j.modemSerialNumber],
          ["Bundle box serial", j.bundleBoxSerialNumber],
          ["Converge JO", j.convergeJoNumber],
          ["Quality", j.qualityEvaluation && (j.qualityEvaluation === "STANDARD" ? "Standard" : `Substandard: ${j.qualityItems.join(", ")}`)],
        ] as [string, string | null][]
      ).filter((row): row is [string, string] => !!row[1])
    : [];

  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        className="w-full! gap-0 overflow-y-auto p-0 sm:max-w-xl"
        {...returnFocus}
      >
        {/* pr-12 keeps the title clear of the sheet's close button. */}
        <SheetHeader className="gap-3 border-b px-6 pt-6 pb-5 pr-12">
          <div className="space-y-1">
            <SheetTitle className="text-xl font-semibold tracking-tight">{j?.joNumber ?? "Job order"}</SheetTitle>
            <SheetDescription>{j ? `${JOB_ORDER_TYPE_LABEL[j.type]} · ${fullName(j.customer)}` : "Loading…"}</SheetDescription>
          </div>
          {j && (
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone={JOB_ORDER_STATUS_TONE[j.status]}>{JOB_ORDER_STATUS_LABEL[j.status]}</StatusBadge>
              {j.holdReason && <StatusBadge tone="warning">{`On hold: ${HOLD_REASON_LABEL[j.holdReason]}`}</StatusBadge>}
            </div>
          )}
        </SheetHeader>

        {!j ? (
          <div className="space-y-3 p-5">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : (
          // key: a different job order opens on Overview.
          <Tabs key={j.id} defaultValue="overview" className="gap-0">
            <TabsList variant="line" aria-label="Job order records" className="group-data-horizontal/tabs:h-11 w-full justify-start gap-0 overflow-x-auto overflow-y-hidden border-b px-4 py-0 [scrollbar-width:none]">
              <TabsTrigger value="overview" className="flex-none px-3 data-active:border-transparent group-data-horizontal/tabs:after:bottom-[-1px]">Overview</TabsTrigger>
              <TabsTrigger value="dispatches" className="flex-none px-3 data-active:border-transparent group-data-horizontal/tabs:after:bottom-[-1px]">Dispatches</TabsTrigger>
              {can(me, "CONTACT_ATTEMPTS", "R") && <TabsTrigger value="calls" className="flex-none px-3 data-active:border-transparent group-data-horizontal/tabs:after:bottom-[-1px]">Calls</TabsTrigger>}
              <TabsTrigger value="files" className="flex-none px-3 data-active:border-transparent group-data-horizontal/tabs:after:bottom-[-1px]">Files</TabsTrigger>
              {can(me, "TECHNICIAN_PORTAL", "R") && <TabsTrigger value="sar" className="flex-none px-3 data-active:border-transparent group-data-horizontal/tabs:after:bottom-[-1px]">SAR</TabsTrigger>}
              {j.type === "MODEM_PULL_OUT" && <TabsTrigger value="pull-out" className="flex-none px-3 data-active:border-transparent group-data-horizontal/tabs:after:bottom-[-1px]">Pull-out</TabsTrigger>}
            </TabsList>
            <TabsContent value="overview">
              <div className="space-y-8 px-6 py-6">
                {j.type === "ACTIVATION" && (
                  <section>
                    <h3 className={SECTION}>Progress</h3>
                    <Stepper status={j.status} history={history.data} />
                  </section>
                )}
                <div className="space-y-3 rounded-lg border bg-canvas p-4">
                  <p className="flex items-start gap-2 text-sm leading-relaxed">
                    <ArrowRightCircle className="mt-0.5 size-4 shrink-0 text-info" aria-hidden />
                    {NEXT[j.status]}
                  </p>
                  {can(me, "JOB_ORDERS", "U") && <JobOrderActions jo={j} onMove={setMove} button />}
                </div>

                <section>
                  <h3 className={SECTION}>Details</h3>
                  <dl className="divide-y text-sm">
                    {details.map(([k, v]) => (
                      <div key={k} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4 py-2.5">
                        <dt className="text-muted-foreground">{k}</dt>
                        <dd className="text-right font-medium break-words">{v}</dd>
                      </div>
                    ))}
                  </dl>
                </section>

                {field.length > 0 && (
                  <section>
                    <h3 className={SECTION}>Field</h3>
                    <dl className="divide-y text-sm">
                      {field.map(([k, v]) => (
                        <div key={k} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4 py-2.5">
                          <dt className="text-muted-foreground">{k}</dt>
                          <dd className="text-right font-medium break-words">{v}</dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                )}

                <JobOrderMaterials jo={j} />

                <section>
                  <h3 className={SECTION}>History</h3>
                  <ol className="ml-1.5 space-y-5 border-l pl-5">
                    {history.data?.toReversed().map((h) => (
                      <li key={h.id} className="relative text-sm">
                        {/* Centred on the 1 px line: pl-5 (20 px) + half the 10 px dot. */}
                        <span className="absolute top-1 -left-[25.5px] size-2.5 rounded-full bg-muted-foreground ring-4 ring-background" aria-hidden />
                        <div className="font-medium">
                          {h.fromStatus === h.toStatus
                            ? h.toHoldReason
                              ? `On hold: ${HOLD_REASON_LABEL[h.toHoldReason]}`
                              : "Hold released"
                            : h.fromStatus
                              ? `${JOB_ORDER_STATUS_LABEL[h.fromStatus]} → ${JOB_ORDER_STATUS_LABEL[h.toStatus]}`
                              : `Created in ${JOB_ORDER_STATUS_LABEL[h.toStatus]}`}
                        </div>
                        <div className="mt-0.5 text-xs text-muted-foreground">
                          {fullName(h.createdBy)} · {dateTime(h.createdAt, tz)}
                        </div>
                        {h.note && <p className="mt-2 rounded-md bg-muted px-3 py-2 text-sm">{h.note}</p>}
                      </li>
                    ))}
                  </ol>
                </section>
              </div>
            </TabsContent>
            <TabsContent value="dispatches" className="px-6 py-6">
              <DispatchAttempts jo={j} />
            </TabsContent>
            <TabsContent value="calls" className="px-6 py-6">
              <ContactAttempts jo={j} />
            </TabsContent>
            <TabsContent value="files" className="px-6 py-6">
              <JobOrderAttachments jo={j} />
            </TabsContent>
            {can(me, "TECHNICIAN_PORTAL", "R") && <TabsContent value="sar" className="min-w-0 px-4 py-5 sm:px-6">
              <JobOrderSar jobOrderId={j.id} />
            </TabsContent>}
            <TabsContent value="pull-out" className="px-6 py-6">
              <ModemPullOutRecord jo={j} />
            </TabsContent>
          </Tabs>
        )}
        {j && move && <TransitionDialog jo={j} transition={move} onClose={() => setMove(null)} />}
      </SheetContent>
    </Sheet>
  );
}
