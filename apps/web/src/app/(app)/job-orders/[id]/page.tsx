"use client";

import { HOLD_REASON_LABEL, JOB_ORDER_STATUS_LABEL, JOB_ORDER_STATUS_TONE, JOB_ORDER_TYPE_LABEL } from "@nexus/shared";
import { useQuery } from "@tanstack/react-query";
import { ArrowRightCircle, CalendarClock, Flag, MoreHorizontal, PauseCircle, UserRound } from "lucide-react";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AppRecovery } from "@/components/app-recovery";
import { DetailHeader } from "@/components/detail-header";
import { JobOrderPanels, NEXT } from "@/components/job-order-sheet";
import { useJobOrderActions, type MoveAction } from "@/components/job-order-moves";
import { ContactAttempts, DispatchAttempts, JobOrderAttachments, ModemPullOutRecord } from "@/components/job-order-records";
import { JobOrderSar } from "@/components/job-order-sar";
import { KpiStrip } from "@/components/kpi-strip";
import { JOB_ORDER_STAGE, StageSteps, STAGES } from "@/components/stage-tracker";
import { StatusBadge } from "@/components/status-badge";
import { TransitionDialog } from "@/components/transition-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api, ApiError } from "@/lib/api";
import { date, fullName } from "@/lib/format";
import { can } from "@/lib/nav";
import { userKeyOf } from "@/lib/offline/db";
import { offlineRead } from "@/lib/offline/reads";
import { useMe } from "@/lib/session";
import type { AllowedTransition, JobOrderDetail, StatusHistoryEntry } from "@/lib/types";

/** One job order as a page (spec: Job orders, JobOrderDetail). The list links here; `?list=` and `?from=customer:<id>` shape the breadcrumb. */
export default function JobOrderPage() {
  return (
    <Suspense>
      <JobOrderView />
    </Suspense>
  );
}

const TAB = "flex-none px-3 data-active:border-transparent group-data-horizontal/tabs:after:bottom-[-1px]";

function JobOrderView() {
  const { id } = useParams<{ id: string }>();
  const search = useSearchParams();
  const me = useMe();
  const tz = me.tenant?.timezone;
  const [move, setMove] = useState<AllowedTransition | null>(null);
  // A technician's job orders stay readable without signal (0013 § 20); nobody else's are kept on the device.
  const fieldUser = me.role === "TECHNICIAN" ? userKeyOf(me.id, me.tenantId) : null;
  const jo = useQuery({
    queryKey: ["job-order", id],
    queryFn: () => offlineRead(fieldUser, `job-order:${id}`, () => api<JobOrderDetail>("GET", `/job-orders/${id}`)),
    networkMode: "offlineFirst",
  });
  const history = useQuery({ queryKey: ["job-order", id, "history"], queryFn: () => api<StatusHistoryEntry[]>("GET", `/job-orders/${id}/history`), enabled: jo.isSuccess });
  const canMove = can(me, "JOB_ORDERS", "U");
  const moves = useQuery({
    queryKey: ["transitions", id, jo.data?.status],
    queryFn: () => api<AllowedTransition[]>("GET", `/job-orders/${id}/transitions`),
    enabled: jo.isSuccess && canMove,
  });
  const j = jo.data;
  const actions = useJobOrderActions({ id, status: j?.status ?? "FOR_VERIFICATION", holdReason: j?.holdReason ?? null }, moves.data, setMove);

  // The API scopes by tenant and role and hides soft-deleted rows: a 404 (or a malformed id) means there is nothing to show.
  if (jo.error instanceof ApiError && (jo.error.status === 404 || jo.error.status === 400)) {
    return <AppRecovery title="Job order not found" description="This job order does not exist, or it is not in your scope. Check the address or go back to the list." />;
  }
  if (jo.isError) return <AppRecovery title="Could not load the job order" description={jo.error.message} reload />;
  if (!j) return <div className="space-y-4"><Skeleton className="h-24 w-full" /><Skeleton className="h-28 w-full" /><Skeleton className="h-64 w-full" /></div>;

  const from = search.get("from");
  const list = search.get("list");
  const crumbs = from?.startsWith("customer:")
    ? [{ label: "Customers", href: "/customers" }, { label: fullName(j.customer), href: `/customers/${j.customer.id}` }, { label: j.joNumber }]
    : [{ label: "Job orders", href: `/job-orders${list ? `?${list}` : ""}` }, { label: j.joNumber }];
  const stage = JOB_ORDER_STAGE[j.status];
  const schedule = j.installationSchedule ? date(j.installationSchedule, tz) : j.instantInstall ? "Instant" : "Not set";

  return (
    <>
      <DetailHeader
        crumbs={crumbs}
        title={j.joNumber}
        mono
        status={
          <>
            <StatusBadge tone={JOB_ORDER_STATUS_TONE[j.status]}>{JOB_ORDER_STATUS_LABEL[j.status]}</StatusBadge>
            {j.holdReason && <StatusBadge tone="warning">{`On hold: ${HOLD_REASON_LABEL[j.holdReason]}`}</StatusBadge>}
          </>
        }
        meta={[JOB_ORDER_TYPE_LABEL[j.type], fullName(j.customer), `Opened ${date(j.joAt, tz)}`]}
        actions={canMove && (moves.isError ? (
          <div role="alert" className="flex items-center gap-2 text-sm text-destructive">
            Could not load actions: {moves.error.message}
            <Button variant="outline" size="sm" onClick={() => void moves.refetch()}>Retry</Button>
          </div>
        ) : <HeaderActions primary={actions.primary} secondary={actions.secondary} menu={actions.menu} name={j.joNumber} />)}
      />

      <Card className="mb-4 gap-4 p-5">
        <p className="flex items-start gap-2 text-sm leading-relaxed">
          <ArrowRightCircle className="mt-0.5 size-4 shrink-0 text-info" aria-hidden />
          {NEXT[j.status]}
        </p>
        <StageSteps status={j.status} />
      </Card>

      <KpiStrip
        items={[
          { icon: Flag, label: "Stage", value: stage === 0 ? "Stopped" : `${stage} of ${STAGES.length}`, note: stage === 0 ? JOB_ORDER_STATUS_LABEL[j.status] : STAGES[stage - 1] },
          { icon: UserRound, label: "Customer", value: j.customer.accountNumber ?? "No account", note: fullName(j.customer) },
          { icon: CalendarClock, label: "Installation", value: schedule, note: j.installationSchedule ? "Scheduled" : "Schedule" },
          { icon: PauseCircle, label: "Hold", value: j.holdReason ? "On hold" : "None", note: j.holdReason ? HOLD_REASON_LABEL[j.holdReason] : "Not on hold" },
        ]}
      />

      <Card className="p-0">
        <Tabs defaultValue="overview" className="gap-0">
          <TabsList variant="line" aria-label="Job order records" className="group-data-horizontal/tabs:h-11 w-full justify-start gap-0 overflow-x-auto overflow-y-hidden border-b px-4 py-0 [scrollbar-width:none]">
            <TabsTrigger value="overview" className={TAB}>Overview</TabsTrigger>
            <TabsTrigger value="dispatches" className={TAB}>Dispatches</TabsTrigger>
            {can(me, "CONTACT_ATTEMPTS", "R") && <TabsTrigger value="calls" className={TAB}>Calls</TabsTrigger>}
            <TabsTrigger value="files" className={TAB}>Files</TabsTrigger>
            {can(me, "TECHNICIAN_PORTAL", "R") && <TabsTrigger value="sar" className={TAB}>SAR</TabsTrigger>}
            {j.type === "MODEM_PULL_OUT" && <TabsTrigger value="pull-out" className={TAB}>Pull-out</TabsTrigger>}
          </TabsList>
          <TabsContent value="overview" className="p-6"><JobOrderPanels j={j} history={history.data} /></TabsContent>
          <TabsContent value="dispatches" className="p-6"><DispatchAttempts jo={j} /></TabsContent>
          <TabsContent value="calls" className="p-6"><ContactAttempts jo={j} /></TabsContent>
          <TabsContent value="files" className="p-6"><JobOrderAttachments jo={j} /></TabsContent>
          {can(me, "TECHNICIAN_PORTAL", "R") && <TabsContent value="sar" className="min-w-0 p-4 sm:p-6"><JobOrderSar jobOrderId={j.id} /></TabsContent>}
          <TabsContent value="pull-out" className="p-6"><ModemPullOutRecord jo={j} /></TabsContent>
        </Tabs>
      </Card>
      {move && <TransitionDialog jo={j} transition={move} onClose={() => setMove(null)} />}
    </>
  );
}

/** Filled primary, outlined secondary, then `⋯` (spec rule 8). The same moves as the list row, with Put on hold and the red Cancel in the menu. */
function HeaderActions({ primary, secondary, menu, name }: { primary?: MoveAction; secondary?: MoveAction; menu: MoveAction[]; name: string }) {
  return (
    <>
      {primary && <Button className="rounded-full" onClick={primary.onSelect}>{primary.label}</Button>}
      {secondary && <Button variant="outline" className="rounded-full" onClick={secondary.onSelect}>{secondary.label}</Button>}
      {menu.length > 0 && (
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label={`More actions for ${name}`}><MoreHorizontal /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            {menu.map((i) => (
              <DropdownMenuItem key={i.label} variant={i.destructive ? "destructive" : "default"} onSelect={i.onSelect}>{i.label}</DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </>
  );
}
