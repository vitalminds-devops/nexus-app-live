"use client";

import {
  canManageJobOrderHold,
  HOLD_REASON_LABEL,
  HOLD_REASON_STATUSES,
  HOLD_REASONS,
  JOB_ORDER_STATUS_LABEL,
  JOB_ORDER_TYPE_LABEL,
  type HoldReason,
  type JobOrderStatus,
  type JobOrderType,
} from "@nexus/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, MoreHorizontal } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { CursorPager, PAGE_SIZE, useCursor } from "@/components/cursor-pager";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useJobOrderActions } from "@/components/job-order-moves";
import { RowActions } from "@/components/row-actions";
import { StageTracker } from "@/components/stage-tracker";
import { TransitionDialog } from "@/components/transition-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { LoadError } from "@/components/warehouse/list-parts";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, ApiError } from "@/lib/api";
import { useAfterMenuCloses } from "@/lib/focus";
import { dateTime, fullName, qs } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";
import type { AllowedTransition, JobOrderSummary } from "@/lib/types";

/** Job orders per status in the caller's scope. Under the "job-orders" key so every move or hold refreshes it. */
export function useJobOrderCounts() {
  return useQuery({
    queryKey: ["job-orders", "counts"],
    queryFn: () => api<Partial<Record<JobOrderStatus, number>>>("GET", "/job-orders/counts"),
  });
}

export interface JobOrderFilters {
  status?: JobOrderStatus;
  type?: JobOrderType;
  holdReason?: HoldReason;
}

/** A queue of job orders in one status (0002), with the moves the server allows this user (GET /job-orders/:id/transitions). */
export function JobOrderQueue({ status, empty }: { status: JobOrderStatus; empty: string }) {
  return <JobOrderTable filters={{ status }} empty={empty} />;
}

/**
 * Job orders matching `filters`, newest first, with keyset paging. A Status column appears when the list spans
 * statuses. Rows open the detail page; the row's pill and menu offer only the moves the server allows (`allowedMoves`).
 */
export function JobOrderTable({ filters, empty, initialPages }: { filters: JobOrderFilters; empty: string; /** Cursors of the pages already walked, to come back to a page. */ initialPages?: string[] }) {
  const me = useMe();
  const cursor = useCursor(initialPages);
  const [move, setMove] = useState<{ jo: JobOrderSummary; t: AllowedTransition } | null>(null);
  const list = useQuery({
    queryKey: ["job-orders", filters, cursor.after],
    queryFn: () => api<JobOrderSummary[]>("GET", `/job-orders${qs({ ...filters, after: cursor.after, limit: PAGE_SIZE })}`),
  });
  const tz = me.tenant?.timezone;
  const canAct = can(me, "JOB_ORDERS", "U");
  // Focus target when the control that had focus is gone: the queue's tab panel (Pipeline) or this list region.
  const region = useRef<HTMLDivElement>(null);
  const regionFocus = () => region.current?.closest<HTMLElement>("[role=tabpanel]") ?? region.current;
  // A move can take the row out of this list; then the first remaining row, else the region.
  const rowFocus = () => region.current?.querySelector<HTMLElement>("a[data-open-row]") ?? regionFocus();

  return (
    <>
      {list.isPending && <p role="status" className="sr-only">Loading job orders</p>}
      <div ref={region} tabIndex={-1} className="outline-none">
      {list.isError ? (
        // Only the list is replaced: an open sheet or transition dialog stays mounted below.
        <LoadError
          error={list.error}
          onRetry={() => {
            regionFocus()?.focus();
            void list.refetch();
          }}
        />
      ) : (
      <>
      <Card className="overflow-hidden p-0">
        <Table>
          <TableHeader className="bg-muted/40">
            <TableRow>
              <TableHead className="h-10 pl-4">Job order</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead className="hidden md:table-cell">Type</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="hidden md:table-cell">Hold</TableHead>
              <TableHead className="hidden lg:table-cell">Created</TableHead>
              {canAct && <TableHead className="w-12"><span className="sr-only">Actions</span></TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.isPending && (
              <TableRow>
                <TableCell colSpan={7} className="pl-4">
                  <Skeleton className="h-8 w-full" />
                </TableCell>
              </TableRow>
            )}
            {list.data?.map((jo) => (
              <JobOrderRow key={jo.id} jo={jo} tz={tz} canAct={canAct} from={qs({ ...filters, pages: cursor.stack.join(",") || undefined })} onMove={(t) => setMove({ jo, t })} />
            ))}
            {list.isSuccess && list.data.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="whitespace-normal">
                  <Empty>
                    <EmptyHeader>
                      <EmptyTitle>{empty}</EmptyTitle>
                    </EmptyHeader>
                  </Empty>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
      <CursorPager cursor={cursor} rows={list.data} />
      </>
      )}
      </div>
      {move && <TransitionDialog jo={move.jo} transition={move.t} onClose={() => setMove(null)} fallbackFocus={rowFocus} />}
    </>
  );
}

/** Moves and holds for one job order. `button` shows a labelled button (detail sheet) instead of the row icon. */
export function JobOrderActions({ jo, onMove, button }: { jo: JobOrderSummary; onMove: (t: AllowedTransition) => void; button?: boolean }) {
  const { role } = useMe();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  // The move dialog opens after the menu has given focus back to its trigger, so the dialog returns focus there.
  const menu = useAfterMenuCloses();
  // Loaded when the menu opens: the server decides which moves this user may make (0002).
  const transitions = useQuery({
    queryKey: ["transitions", jo.id, jo.status],
    queryFn: () => api<AllowedTransition[]>("GET", `/job-orders/${jo.id}/transitions`),
    enabled: open,
  });
  const hold = useMutation({
    mutationFn: (holdReason: HoldReason | null) => api("POST", `/job-orders/${jo.id}/hold`, { holdReason }),
    onSuccess: (_, reason) => {
      toast.success(reason ? `On hold: ${HOLD_REASON_LABEL[reason]}` : "Hold released");
      void qc.invalidateQueries({ queryKey: ["job-orders"] });
      void qc.invalidateQueries({ queryKey: ["job-order", jo.id] });
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Could not change the hold"),
  });
  const holds = HOLD_REASONS.filter((reason) =>
    HOLD_REASON_STATUSES[reason].includes(jo.status) && reason !== jo.holdReason && canManageJobOrderHold(role, reason),
  );
  const canRelease = jo.holdReason !== null && canManageJobOrderHold(role, jo.holdReason);

  return (
    <DropdownMenu modal={false} open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        {button ? (
          <Button>
            Move or hold <ChevronDown />
          </Button>
        ) : (
          <Button variant="ghost" size="icon" aria-label={`Actions for ${jo.joNumber}`}>
            <MoreHorizontal />
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56" onCloseAutoFocus={menu.onCloseAutoFocus}>
        <DropdownMenuLabel>Move to</DropdownMenuLabel>
        {transitions.isPending && <DropdownMenuItem disabled>Loading…</DropdownMenuItem>}
        {transitions.data?.length === 0 && <DropdownMenuItem disabled>No moves for your role</DropdownMenuItem>}
        {transitions.isError && (
          <>
            {/* A label, not a disabled item: the message stays at full contrast. */}
            <DropdownMenuLabel className="font-normal whitespace-normal text-destructive">{transitions.error.message}</DropdownMenuLabel>
            {/* preventDefault keeps the menu open for the moves that load. Retry leaves with the error and the menu is not
                modal (no focus trap), so focus the first item that replaced it. */}
            <DropdownMenuItem
              onSelect={(e) => {
                e.preventDefault();
                const menuEl = (e.target as HTMLElement).closest<HTMLElement>('[role="menu"]');
                void transitions.refetch().then(() => requestAnimationFrame(() => menuEl?.querySelector<HTMLElement>('[role="menuitem"]:not([data-disabled])')?.focus() ?? menuEl?.focus()));
              }}
            >
              Retry
            </DropdownMenuItem>
          </>
        )}
        {transitions.data?.map((t) => (
          <DropdownMenuItem key={t.to} onSelect={menu.select(() => onMove(t))}>
            {JOB_ORDER_STATUS_LABEL[t.to]}
          </DropdownMenuItem>
        ))}
        {(holds.length > 0 || canRelease) && <DropdownMenuSeparator />}
        {holds.length > 0 && <DropdownMenuLabel>Put on hold</DropdownMenuLabel>}
        {holds.map((r) => (
          <DropdownMenuItem key={r} onSelect={() => hold.mutate(r)}>
            {HOLD_REASON_LABEL[r]}
          </DropdownMenuItem>
        ))}
        {canRelease && <DropdownMenuItem onSelect={() => hold.mutate(null)}>Release hold</DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function JobOrderRow({ jo, tz, canAct, from, onMove }: { jo: JobOrderSummary; tz?: string; canAct: boolean; from: string; onMove: (t: AllowedTransition) => void }) {
  const router = useRouter();
  const { primary, secondary, menu } = useJobOrderActions(jo, jo.allowedMoves, onMove);
  const href = `/job-orders/${jo.id}${from ? `?list=${encodeURIComponent(from.slice(1))}` : ""}`;
  return (
    <TableRow className="cursor-pointer" onClick={() => router.push(href)}>
      <TableCell className="pl-4">
        <Link href={href} data-open-row aria-label={`Open ${jo.joNumber}`} className="font-mono text-[13px] font-medium underline-offset-4 hover:underline" onClick={(e) => e.stopPropagation()}>
          {jo.joNumber}
        </Link>
      </TableCell>
      <TableCell className="font-medium whitespace-nowrap">{fullName(jo.customer)}</TableCell>
      <TableCell className="hidden whitespace-nowrap text-muted-foreground md:table-cell">{JOB_ORDER_TYPE_LABEL[jo.type]}</TableCell>
      <TableCell>
        <StageTracker status={jo.status} />
      </TableCell>
      <TableCell className="hidden md:table-cell">
        {jo.holdReason ? <Badge variant="secondary" className="rounded-full">{HOLD_REASON_LABEL[jo.holdReason]}</Badge> : null}
      </TableCell>
      <TableCell className="hidden whitespace-nowrap text-muted-foreground tabular-nums lg:table-cell">{dateTime(jo.joAt, tz)}</TableCell>
      {canAct && (
        <TableCell className="pr-3 text-right">
          <RowActions name={jo.joNumber} primary={primary} menu={[...(secondary ? [secondary] : []), ...menu]} />
        </TableCell>
      )}
    </TableRow>
  );
}
