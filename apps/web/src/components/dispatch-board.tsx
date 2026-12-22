"use client";

import { JOB_ORDER_STATUS_LABEL, JOB_ORDER_STATUS_TONE, JOB_ORDER_TYPE_LABEL } from "@nexus/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, MapPin, Tag } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Field } from "@/components/customer-form";
import { DatePicker } from "@/components/date-picker";
import { JobOrderSheet } from "@/components/job-order-sheet";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { LoadError } from "@/components/warehouse/list-parts";
import { api, ApiError } from "@/lib/api";
import { useReturnFocus } from "@/lib/focus";
import { dateTime, fullName } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";
import type { DispatchRow } from "@/lib/types";

const UNGROUPED = "Not grouped";

/** Today as YYYY-MM-DD in the tenant's timezone (the API's business day). */
function today(timeZone?: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

function addDays(day: string, n: number) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * Monitoring board for one business day (I-F10): every dispatch of the day, grouped by municipality and in
 * the order the crews go out. Reordering uses up/down buttons so it works by keyboard (DESIGN-SYSTEM § 7).
 */
export function DispatchBoard() {
  const me = useMe();
  const qc = useQueryClient();
  const tz = me.tenant?.timezone;
  const [day, setDay] = useState(() => today(tz));
  const [open, setOpen] = useState<string | null>(null);
  const [grouping, setGrouping] = useState<DispatchRow | null>(null);
  const canEdit = can(me, "DISPATCH", "U");
  const board = useQuery({ queryKey: ["dispatches", day], queryFn: () => api<DispatchRow[]>("GET", `/dispatches?date=${day}`) });

  const reorder = useMutation({
    mutationFn: (dispatchIds: string[]) => api<DispatchRow[]>("PUT", "/dispatches/sequence", { date: day, dispatchIds }),
    onSuccess: (rows) => qc.setQueryData(["dispatches", day], rows),
    onError: (e) => {
      toast.error(e instanceof ApiError ? e.message : "Could not reorder");
      // A refusal usually means the day changed under us (a row moved to another day): show what the server has.
      void qc.invalidateQueries({ queryKey: ["dispatches", day] });
    },
  });
  // The Move button pressed last: its row changes place, so focus follows it once the new order renders.
  const moved = useRef<{ joNumber: string; by: -1 | 1 } | null>(null);
  useEffect(() => {
    const m = moved.current;
    // Wait for the board to settle: a refused save reloads the day first.
    if (!m || reorder.isPending || board.isFetching) return;
    moved.current = null;
    const move = (by: -1 | 1) => document.querySelector<HTMLButtonElement>(`button[aria-label="Move ${m.joNumber} ${by < 0 ? "up" : "down"}"]`);
    // The same direction, else the other (at the group's edge), else the row's group button (alone on the day), else the day picker.
    const target = [move(m.by), move(m.by === -1 ? 1 : -1)].find((b) => b && !b.disabled)
      ?? document.querySelector<HTMLButtonElement>(`button[aria-label="Set group for ${m.joNumber}"]`)
      ?? document.querySelector<HTMLButtonElement>('button[aria-label^="Dispatch day"]');
    target?.focus();
  }, [board.data, board.isFetching, reorder.isPending]);

  // The API returns board order (group, then sequence); groups keep that order.
  const rows = board.isError ? [] : board.data ?? [];
  const groups = [...new Set(rows.map((r) => r.municipalityGroup ?? UNGROUPED))];
  const move = (row: DispatchRow, by: -1 | 1) => {
    // Not `disabled` while saving: a focused button that becomes disabled drops keyboard focus.
    if (reorder.isPending) return;
    moved.current = { joNumber: row.jobOrder.joNumber, by };
    const ids = rows.map((r) => r.id);
    const i = ids.indexOf(row.id);
    [ids[i], ids[i + by]] = [ids[i + by], ids[i]];
    reorder.mutate(ids);
  };
  const sameGroup = (a: DispatchRow | undefined, b: DispatchRow) => a && (a.municipalityGroup ?? UNGROUPED) === (b.municipalityGroup ?? UNGROUPED);
  const isToday = day === today(tz);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="inline-flex items-center gap-1">
          <Button variant="outline" size="icon" aria-label="Previous day" onClick={() => setDay(addDays(day, -1))}>
            <ChevronLeft />
          </Button>
          <DatePicker label="Dispatch day" value={day} onChange={setDay} />
          <Button variant="outline" size="icon" aria-label="Next day" onClick={() => setDay(addDays(day, 1))}>
            <ChevronRight />
          </Button>
        </div>
        {!isToday && (
          <Button variant="ghost" onClick={() => setDay(today(tz))}>
            Today
          </Button>
        )}
        <span className="ml-auto text-sm text-muted-foreground tabular-nums">
          {board.data && !board.isError ? `${rows.length} ${rows.length === 1 ? "dispatch" : "dispatches"}` : ""}
        </span>
      </div>

      {board.isPending && <Skeleton className="h-48 w-full" />}
      {board.isError && (
        <LoadError error={board.error?.message ? board.error : new Error("Could not load the dispatch board.")} onRetry={() => void board.refetch()} />
      )}
      {board.data && !board.isError && rows.length === 0 && (
        <Card className="py-16 text-center text-muted-foreground">
          <p>No dispatches on this day.</p>
          <p className="mt-1 text-sm">Job orders appear here once they are dispatched to a crew for the day.</p>
        </Card>
      )}

      <div className="space-y-6">
        {groups.map((g) => (
          <section key={g} aria-label={g}>
            <h2 className="mb-2 flex items-center gap-2 text-sm font-medium">
              <MapPin className="size-4 text-muted-foreground" aria-hidden />
              {g}
              <span className="text-muted-foreground tabular-nums">· {rows.filter((r) => (r.municipalityGroup ?? UNGROUPED) === g).length}</span>
            </h2>
            <Card className="divide-y overflow-hidden p-0">
              {rows.map((r, i) =>
                (r.municipalityGroup ?? UNGROUPED) !== g ? null : (
                  <div key={r.id} className="flex items-start gap-3 px-4 py-3 hover:bg-muted">
                    <span className="mt-0.5 w-6 shrink-0 text-right text-sm font-semibold text-muted-foreground tabular-nums">{r.sequence ?? "–"}</span>
                    <Button
                      variant="ghost"
                      onClick={() => setOpen(r.jobOrder.id)}
                      className="h-auto min-w-0 flex-1 flex-col items-stretch justify-start gap-0 whitespace-normal p-0 text-left font-normal hover:bg-transparent"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{fullName(r.jobOrder.customer)}</span>
                        <StatusBadge tone={JOB_ORDER_STATUS_TONE[r.jobOrder.status]}>{JOB_ORDER_STATUS_LABEL[r.jobOrder.status]}</StatusBadge>
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {r.jobOrder.joNumber} · {JOB_ORDER_TYPE_LABEL[r.jobOrder.type]}
                        {r.jobOrder.customer.mobileNumber && ` · ${r.jobOrder.customer.mobileNumber}`}
                      </div>
                      <div className="mt-1 text-sm">
                        {[r.jobOrder.serviceStreet, r.jobOrder.serviceBarangay, r.jobOrder.serviceCity].filter(Boolean).join(", ") || "No service address"}
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {r.crew ? `${r.crew.name} · ${fullName(r.leader)}${r.members.length ? ` + ${r.members.length}` : ""}` : "No crew yet"} · out{" "}
                        {dateTime(r.dispatchedAt, tz)}
                      </div>
                      {r.remarks && <p className="mt-2 rounded-md bg-muted px-3 py-1.5 text-sm">{r.remarks}</p>}
                    </Button>
                    {canEdit && (
                      <div className="flex shrink-0 items-center gap-1">
                        <Button variant="ghost" size="icon" aria-label={`Set group for ${r.jobOrder.joNumber}`} onClick={() => setGrouping(r)}>
                          <Tag />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Move ${r.jobOrder.joNumber} up`}
                          disabled={!sameGroup(rows[i - 1], r)}
                          onClick={() => move(r, -1)}
                        >
                          <ArrowUp />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Move ${r.jobOrder.joNumber} down`}
                          disabled={!sameGroup(rows[i + 1], r)}
                          onClick={() => move(r, 1)}
                        >
                          <ArrowDown />
                        </Button>
                      </div>
                    )}
                  </div>
                ),
              )}
            </Card>
          </section>
        ))}
      </div>
      {grouping && <GroupDialog row={grouping} day={day} groups={groups.filter((g) => g !== UNGROUPED)} onClose={() => setGrouping(null)} />}
      <JobOrderSheet id={open} onClose={() => setOpen(null)} />
    </>
  );
}

/** Puts a dispatch in a municipality group for the day's board (PATCH /dispatches/:id). Empty clears it. */
function GroupDialog({ row, day, groups, onClose }: { row: DispatchRow; day: string; groups: string[]; onClose: () => void }) {
  const qc = useQueryClient();
  // A new group moves the row to another section, so its button is new: find it by name.
  const returnFocus = useReturnFocus(() => document.querySelector<HTMLElement>(`button[aria-label="Set group for ${row.jobOrder.joNumber}"]`));
  const save = useMutation({
    mutationFn: (municipalityGroup: string | null) => api("PATCH", `/dispatches/${row.id}`, { municipalityGroup }),
    // Close once the board shows the new group, so focus can go to the row in its new place.
    onSuccess: () => qc.invalidateQueries({ queryKey: ["dispatches", day] }).then(onClose),
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Could not set the group"),
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    save.mutate(String(new FormData(e.currentTarget).get("group") ?? "").trim() || null);
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent {...returnFocus}>
        <DialogHeader>
          <DialogTitle>Municipality group</DialogTitle>
          <DialogDescription>
            {row.jobOrder.joNumber} · {fullName(row.jobOrder.customer)}
            {row.jobOrder.serviceCity && ` · ${row.jobOrder.serviceCity}`}
          </DialogDescription>
        </DialogHeader>
        <form id="group-form" onSubmit={submit}>
          <Field label="Group (leave empty to clear)" htmlFor="group">
            <Input id="group" name="group" list="board-groups" defaultValue={row.municipalityGroup ?? row.jobOrder.serviceCity ?? ""} maxLength={100} autoFocus />
            <datalist id="board-groups">
              {groups.map((g) => (
                <option key={g} value={g} />
              ))}
            </datalist>
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="group-form" disabled={save.isPending}>
            {save.isPending ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
