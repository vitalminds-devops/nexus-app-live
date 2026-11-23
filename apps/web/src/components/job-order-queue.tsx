"use client";

import {
  HOLD_REASON_LABEL,
  HOLD_REASON_STATUSES,
  HOLD_REASONS,
  JOB_ORDER_STATUS_LABEL,
  JOB_ORDER_TYPE_LABEL,
  type HoldReason,
  type JobOrderStatus,
} from "@nexus/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, MoreHorizontal } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { CursorPager, PAGE_SIZE, useCursor } from "@/components/cursor-pager";
import { Field } from "@/components/customer-form";
import { JobOrderSheet } from "@/components/job-order-sheet";
import { StatusBadge } from "@/components/status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError } from "@/lib/api";
import { dateTime, fromLocalInput, fullName, qs } from "@/lib/format";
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

/** Fields this dialog can collect; other `requires` belong to the dispatch screens (UI-3). */
const SUPPORTED = new Set(["note", "installationSchedule"]);

/** A queue of job orders in one status (0002), with the moves the server allows this user (GET /job-orders/:id/transitions). */
export function JobOrderQueue({ status, empty }: { status: JobOrderStatus; empty: string }) {
  const me = useMe();
  const cursor = useCursor();
  const [move, setMove] = useState<{ jo: JobOrderSummary; t: AllowedTransition } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const list = useQuery({
    queryKey: ["job-orders", { status }, cursor.after],
    queryFn: () => api<JobOrderSummary[]>("GET", `/job-orders${qs({ status, after: cursor.after, limit: PAGE_SIZE })}`),
  });
  const tz = me.tenant?.timezone;
  const canAct = can(me, "JOB_ORDERS", "U");

  return (
    <>
      <Card className="overflow-hidden p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Job order</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead className="hidden md:table-cell">Hold</TableHead>
              <TableHead className="hidden lg:table-cell">Created</TableHead>
              {canAct && <TableHead className="w-12" />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.isPending && (
              <TableRow>
                <TableCell colSpan={5} className="pl-4">
                  <Skeleton className="h-8 w-full" />
                </TableCell>
              </TableRow>
            )}
            {list.data?.map((jo) => (
              <TableRow key={jo.id} className="cursor-pointer" onClick={() => setOpen(jo.id)}>
                <TableCell className="pl-4">
                  <div className="font-medium">{jo.joNumber}</div>
                  <div className="text-xs text-muted-foreground">{JOB_ORDER_TYPE_LABEL[jo.type]}</div>
                </TableCell>
                <TableCell>
                  <div className="font-medium">{fullName(jo.customer)}</div>
                  <div className="text-xs text-muted-foreground">{jo.customer.accountNumber ?? "No account yet"}</div>
                </TableCell>
                <TableCell className="hidden md:table-cell">
                  {jo.holdReason ? <StatusBadge tone="warning">{HOLD_REASON_LABEL[jo.holdReason]}</StatusBadge> : "—"}
                </TableCell>
                <TableCell className="hidden lg:table-cell">{dateTime(jo.joAt, tz)}</TableCell>
                {canAct && (
                  <TableCell className="pr-3 text-right" onClick={(e) => e.stopPropagation()}>
                    <JobOrderActions jo={jo} onMove={(t) => setMove({ jo, t })} />
                  </TableCell>
                )}
              </TableRow>
            ))}
            {list.data?.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="py-12 text-center text-muted-foreground">
                  {empty}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
      <CursorPager cursor={cursor} rows={list.data} />
      {move && <TransitionDialog jo={move.jo} transition={move.t} onClose={() => setMove(null)} />}
      <JobOrderSheet id={open} onClose={() => setOpen(null)} />
    </>
  );
}

/** Moves and holds for one job order. `button` shows a labelled button (detail sheet) instead of the row icon. */
export function JobOrderActions({ jo, onMove, button }: { jo: JobOrderSummary; onMove: (t: AllowedTransition) => void; button?: boolean }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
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
  const holds = HOLD_REASONS.filter((r) => HOLD_REASON_STATUSES[r].includes(jo.status) && r !== jo.holdReason);

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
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
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>Move to</DropdownMenuLabel>
        {transitions.isPending && <DropdownMenuItem disabled>Loading…</DropdownMenuItem>}
        {transitions.data?.length === 0 && <DropdownMenuItem disabled>No moves for your role</DropdownMenuItem>}
        {transitions.data?.map((t) => (
          <DropdownMenuItem key={t.to} onSelect={() => onMove(t)}>
            {JOB_ORDER_STATUS_LABEL[t.to]}
          </DropdownMenuItem>
        ))}
        {(holds.length > 0 || jo.holdReason) && <DropdownMenuSeparator />}
        {holds.length > 0 && <DropdownMenuLabel>Put on hold</DropdownMenuLabel>}
        {holds.map((r) => (
          <DropdownMenuItem key={r} onSelect={() => hold.mutate(r)}>
            {HOLD_REASON_LABEL[r]}
          </DropdownMenuItem>
        ))}
        {jo.holdReason && <DropdownMenuItem onSelect={() => hold.mutate(null)}>Release hold</DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function TransitionDialog({ jo, transition, onClose }: { jo: JobOrderSummary; transition: AllowedTransition; onClose: () => void }) {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const unsupported = transition.requires.filter((r) => !SUPPORTED.has(r));
  // Confirmation needs a schedule unless the JO already has one or is an instant install (0002).
  const askSchedule = transition.requires.includes("installationSchedule") || (transition.to === "FOR_DISPATCH" && !jo.instantInstall);
  const destructive = transition.to === "CANCELLED" || transition.to === "BLACKLISTED";

  const save = useMutation({
    mutationFn: (body: object) => api("POST", `/job-orders/${jo.id}/transitions`, body),
    onSuccess: () => {
      toast.success(`${jo.joNumber}: ${JOB_ORDER_STATUS_LABEL[transition.to]}`);
      void qc.invalidateQueries({ queryKey: ["job-orders"] });
      void qc.invalidateQueries({ queryKey: ["job-order", jo.id] });
      void qc.invalidateQueries({ queryKey: ["leads"] });
      onClose();
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : "Could not move the job order"),
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const note = String(form.get("note") ?? "").trim();
    const schedule = fromLocalInput(String(form.get("installationSchedule") ?? ""));
    save.mutate({ to: transition.to, note: note || undefined, installationSchedule: schedule });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {jo.joNumber} → {JOB_ORDER_STATUS_LABEL[transition.to]}
          </DialogTitle>
          <DialogDescription>
            {fullName(jo.customer)} · now {JOB_ORDER_STATUS_LABEL[jo.status]}
          </DialogDescription>
        </DialogHeader>
        {unsupported.length ? (
          <Alert>
            <AlertDescription>This move needs {unsupported.join(", ")}; it is made from the dispatch screens.</AlertDescription>
          </Alert>
        ) : (
          <form id="transition-form" onSubmit={submit} className="space-y-4">
            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            {askSchedule && (
              <Field label="Installation schedule" htmlFor="installationSchedule">
                <Input
                  id="installationSchedule"
                  name="installationSchedule"
                  type="datetime-local"
                  required={transition.requires.includes("installationSchedule") || !jo.installationSchedule}
                />
              </Field>
            )}
            <Field label={transition.requires.includes("note") ? "Reason (required)" : "Note (optional)"} htmlFor="note">
              <Textarea id="note" name="note" required={transition.requires.includes("note")} maxLength={2000} rows={3} />
            </Field>
          </form>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          {!unsupported.length && (
            <Button type="submit" form="transition-form" variant={destructive ? "destructive" : "default"} disabled={save.isPending}>
              {save.isPending ? "Saving…" : `Move to ${JOB_ORDER_STATUS_LABEL[transition.to]}`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
