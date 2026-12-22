"use client";

import { JOB_ORDER_STATUS_LABEL, JOB_ORDER_STATUS_TONE, JOB_ORDER_TYPE_LABEL } from "@nexus/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type Announcements, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, rectSortingStrategy, SortableContext, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ChevronDown, ChevronLeft, ChevronRight, GripVertical, MapPin, Tag, UsersRound, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Field } from "@/components/customer-form";
import { DatePicker } from "@/components/date-picker";
import { JobOrderSheet } from "@/components/job-order-sheet";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { LoadError } from "@/components/warehouse/list-parts";
import { api, ApiError } from "@/lib/api";
import { useReturnFocus } from "@/lib/focus";
import { dateTime, fullName } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";
import type { Crew, DispatchRow } from "@/lib/types";
import { cn } from "@/lib/utils";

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
 * the order the crews go out. Cards are reordered by dragging their handle within a group; the handle also
 * works by keyboard (Space picks up, arrow keys move, Space drops, Escape cancels) (DESIGN-SYSTEM § 7).
 */
export function DispatchBoard({ crewId, onClearCrew }: { crewId?: string | null; onClearCrew?: () => void }) {
  const me = useMe();
  const qc = useQueryClient();
  const tz = me.tenant?.timezone;
  const [day, setDay] = useState(() => today(tz));
  const [open, setOpen] = useState<string | null>(null);
  const [grouping, setGrouping] = useState<DispatchRow | null>(null);
  const canEdit = can(me, "DISPATCH", "U");
  const crews = useQuery({ queryKey: ["crews", { showInactive: false }], queryFn: () => api<Crew[]>("GET", "/crews"), enabled: !!crewId });
  const board = useQuery({ queryKey: ["dispatches", day], queryFn: () => api<DispatchRow[]>("GET", `/dispatches?date=${day}`) });

  // The order just dropped, shown until the server answers. Local state, not the query cache: it must land in the same
  // render that ends the drag, or the card snaps back for a frame and then slides into place.
  const [pending, setPending] = useState<string[] | null>(null);
  const reorder = useMutation({
    mutationFn: (dispatchIds: string[]) => api<DispatchRow[]>("PUT", "/dispatches/sequence", { date: day, dispatchIds }),
    onSuccess: (rows) => {
      qc.setQueryData(["dispatches", day], rows);
      setPending(null);
    },
    onError: (e) => {
      setPending(null);
      toast.error(e instanceof ApiError ? e.message : "Could not reorder");
      // A refusal usually means the day changed under us (a row moved to another day): show what the server has.
      void qc.invalidateQueries({ queryKey: ["dispatches", day] });
    },
  });
  // The card dropped last: it changes place, so focus returns to its handle once the new order renders.
  const moved = useRef<string | null>(null);
  useEffect(() => {
    const joNumber = moved.current;
    // Wait for the board to settle: a refused save reloads the day first.
    if (!joNumber || reorder.isPending || board.isFetching) return;
    moved.current = null;
    const target = document.querySelector<HTMLButtonElement>(`button[data-handle="${joNumber}"]`)
      ?? document.querySelector<HTMLButtonElement>(`button[aria-label^="Set group for ${joNumber}"]`)
      ?? document.querySelector<HTMLButtonElement>('button[aria-label^="Dispatch day"]');
    target?.focus();
  }, [board.data, board.isFetching, reorder.isPending]);

  // The API returns board order (group, then sequence); groups keep that order.
  const saved = board.isError ? [] : board.data ?? [];
  const rows = pending && pending.length === saved.length && pending.every((id) => saved.some((r) => r.id === id))
    ? pending.map((id) => saved.find((r) => r.id === id)!)
    : saved;
  // A crew filter only hides cards: places and the saved order still come from the whole day.
  const visible = crewId ? rows.filter((r) => r.crew?.id === crewId) : rows;
  const groups = [...new Set(visible.map((r) => r.municipalityGroup ?? UNGROUPED))];
  const groupOf = (r: DispatchRow) => r.municipalityGroup ?? UNGROUPED;
  const sensors = useSensors(
    // A short drag distance keeps a click on the card (open the order) from starting a drag.
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const byId = (id: string | number) => rows.find((r) => r.id === id);
  const placeOf = (id: string | number) => {
    const r = byId(id);
    const run = r ? rows.filter((x) => groupOf(x) === groupOf(r)) : [];
    return r ? `place ${run.indexOf(r) + 1} of ${run.length}` : "";
  };
  const nameOf = (id: string | number) => {
    const r = byId(id);
    return r ? `${fullName(r.jobOrder.customer)}, ${r.jobOrder.joNumber}` : String(id);
  };
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${nameOf(active.id)}, ${placeOf(active.id)}.`,
    onDragOver: ({ active, over }) => (over ? `${nameOf(active.id)} is over ${placeOf(over.id)}.` : undefined),
    onDragEnd: ({ active, over }) => (over ? `${nameOf(active.id)} dropped at ${placeOf(over.id)}.` : `${nameOf(active.id)} dropped.`),
    onDragCancel: ({ active }) => `Reorder cancelled. ${nameOf(active.id)} stays at ${placeOf(active.id)}.`,
  };
  const drop = ({ active, over }: DragEndEvent) => {
    const from = byId(active.id);
    const to = over && byId(over.id);
    // Only within a group: the server keeps each municipality's run in its own order.
    if (!from || !to || from.id === to.id || groupOf(from) !== groupOf(to)) return;
    // Not while saving: the next drop must start from the saved order.
    if (reorder.isPending) return;
    const run = rows.filter((r) => groupOf(r) === groupOf(from)).map((r) => r.id);
    const next = arrayMove(run, run.indexOf(from.id), run.indexOf(to.id));
    let k = 0;
    const ids = rows.map((r) => (groupOf(r) === groupOf(from) ? next[k++] : r.id));
    moved.current = from.jobOrder.joNumber;
    // Show the new order at once; a refused save reloads the day.
    setPending(ids);
    reorder.mutate(ids);
  };
  const isToday = day === today(tz);

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-3">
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
        {crewId && (
          <Button variant="secondary" size="sm" onClick={onClearCrew} aria-label="Show every crew">
            <UsersRound /> {rows.find((r) => r.crew?.id === crewId)?.crew?.name ?? crews.data?.find((x) => x.id === crewId)?.name ?? "One crew"} <X />
          </Button>
        )}
        <span className="ml-auto text-sm text-muted-foreground tabular-nums">
          {board.data && !board.isError ? `${visible.length} ${visible.length === 1 ? "dispatch" : "dispatches"}` : ""}
        </span>
      </div>

      {board.isPending && <Skeleton className="h-48 w-full" />}
      {board.isError && (
        <LoadError error={board.error?.message ? board.error : new Error("Could not load the dispatch board.")} onRetry={() => void board.refetch()} />
      )}
      {board.data && !board.isError && crewId && rows.length > 0 && visible.length === 0 && (
        <Card className="py-16 text-center text-muted-foreground">
          <p>This crew has no dispatches on this day.</p>
        </Card>
      )}
      {board.data && !board.isError && rows.length === 0 && (
        <Card className="py-16 text-center text-muted-foreground">
          <p>No dispatches on this day.</p>
          <p className="mt-1 text-sm">Job orders appear here once they are dispatched to a crew for the day.</p>
        </Card>
      )}

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={drop} accessibility={{ announcements, screenReaderInstructions: { draggable: "To reorder, press Space on the handle, move with the arrow keys, then press Space to drop or Escape to cancel." } }}>
        <div className="space-y-8">
          {groups.map((g) => {
            const run = rows.filter((r) => groupOf(r) === g);
            const shown = crewId ? run.filter((r) => r.crew?.id === crewId) : run;
            return (
              <section key={g} aria-label={g}>
                <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
                  <MapPin className="size-4 text-muted-foreground" aria-hidden />
                  {g}
                  <Badge variant="secondary" className="tabular-nums">
                    {shown.length}
                  </Badge>
                </h2>
                <SortableContext items={shown.map((r) => r.id)} strategy={rectSortingStrategy}>
                  <div className="grid gap-3 xl:grid-cols-2">
                    {shown.map((r) => (
                      <DispatchCard
                        key={r.id}
                        row={r}
                        place={run.indexOf(r) + 1}
                        total={run.length}
                        group={g}
                        ungrouped={g === UNGROUPED}
                        canEdit={canEdit}
                        canDrag={canEdit && !crewId}
                        tz={tz}
                        onOpen={() => setOpen(r.jobOrder.id)}
                        onGroup={() => setGrouping(r)}
                      />
                    ))}
                  </div>
                </SortableContext>
              </section>
            );
          })}
        </div>
      </DndContext>
      {grouping && <GroupDialog row={grouping} day={day} groups={groups.filter((g) => g !== UNGROUPED)} onClose={() => setGrouping(null)} />}
      <JobOrderSheet id={open} onClose={() => setOpen(null)} />
    </>
  );
}

/** One dispatch on the board: its place in the run, the order and where it goes, and (for staff who can edit) the handle that drags it. */
function DispatchCard({ row: r, place, total, group, ungrouped, canEdit, canDrag, tz, onOpen, onGroup }: {
  row: DispatchRow;
  place: number;
  total: number;
  group: string;
  ungrouped: boolean;
  canEdit: boolean;
  /** Dragging reorders the whole day, so it is off while the board is filtered to one crew. */
  canDrag: boolean;
  tz?: string;
  onOpen: () => void;
  onGroup: () => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: r.id, disabled: !canDrag });
  const address = [r.jobOrder.serviceStreet, r.jobOrder.serviceBarangay, r.jobOrder.serviceCity].filter(Boolean).join(", ");
  return (
    <Card
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "relative gap-3 px-4 py-4 transition-colors hover:bg-muted/40 has-[[data-opener]:focus-visible]:ring-2 has-[[data-opener]:focus-visible]:ring-ring",
        isDragging && "z-20 shadow-lg ring-2 ring-ring",
      )}
    >
      <div className="flex items-start gap-3">
        {/* Run order: the place in this group's list, with the handle that changes it. */}
        <div className="relative z-10 -ml-1.5 flex shrink-0 flex-col items-center gap-0.5">
          {canDrag && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  ref={setActivatorNodeRef}
                  variant="ghost"
                  size="icon-sm"
                  data-handle={r.jobOrder.joNumber}
                  aria-label={`Reorder ${r.jobOrder.joNumber}`}
                  className="cursor-grab touch-none active:cursor-grabbing"
                  {...attributes}
                  {...listeners}
                >
                  <GripVertical />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Drag to reorder</TooltipContent>
            </Tooltip>
          )}
          <span className="text-lg leading-none font-semibold tabular-nums">
            <span aria-hidden>{place}</span>
            <span className="sr-only">Place {place} of {total} in {group}</span>
          </span>
        </div>
        <div className="min-w-0 flex-1 space-y-3">
          {/* The opener's ::after covers the whole card, so a click anywhere opens the order; the handle and the group chip sit above it. */}
          <Button
            data-opener
            variant="ghost"
            onClick={onOpen}
            className="h-auto w-full min-w-0 flex-col items-start justify-start gap-0.5 whitespace-normal p-0 text-left font-normal outline-none after:absolute after:inset-0 active:not-aria-[haspopup]:translate-none hover:bg-transparent dark:hover:bg-transparent focus-visible:border-transparent focus-visible:ring-0"
          >
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-base font-semibold">{fullName(r.jobOrder.customer)}</span>
              <StatusBadge tone={JOB_ORDER_STATUS_TONE[r.jobOrder.status]}>{JOB_ORDER_STATUS_LABEL[r.jobOrder.status]}</StatusBadge>
            </span>
            <span className="text-xs text-muted-foreground tabular-nums">
              {r.jobOrder.joNumber} · {JOB_ORDER_TYPE_LABEL[r.jobOrder.type]}
              {r.jobOrder.customer.mobileNumber && ` · ${r.jobOrder.customer.mobileNumber}`}
            </span>
          </Button>
          <p className={cn("flex items-start gap-2 text-sm", !address && "text-muted-foreground")}>
            <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
            {address || "No service address"}
          </p>
          {r.remarks && <p className="rounded-md bg-muted px-3 py-1.5 text-sm">{r.remarks}</p>}
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t pt-3 text-xs text-muted-foreground">
            <div className="flex flex-col gap-0.5">
              <span className="flex items-center gap-2">
                <UsersRound className="size-4 shrink-0" aria-hidden />
                {r.crew ? `${r.crew.name} · ${fullName(r.leader)}${r.members.length ? ` + ${r.members.length}` : ""}` : "No crew yet"}
              </span>
              <span className="pl-6 tabular-nums">out {dateTime(r.dispatchedAt, tz)}</span>
            </div>
            {canEdit && (
              <Button
                variant="outline"
                size="sm"
                className="relative z-10"
                aria-label={`Set group for ${r.jobOrder.joNumber}${ungrouped ? "" : `, currently ${group}`}`}
                onClick={onGroup}
              >
                <Tag /> {ungrouped ? "Set group" : group} <ChevronDown />
              </Button>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}

/** Puts a dispatch in a municipality group for the day's board (PATCH /dispatches/:id). Empty clears it. */
function GroupDialog({ row, day, groups, onClose }: { row: DispatchRow; day: string; groups: string[]; onClose: () => void }) {
  const qc = useQueryClient();
  // A new group moves the row to another section, so its button is new: find it by name.
  const returnFocus = useReturnFocus(() => document.querySelector<HTMLElement>(`button[aria-label^="Set group for ${row.jobOrder.joNumber}"]`));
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
