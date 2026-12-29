"use client";

import { JOB_ORDER_TYPE_LABEL } from "@nexus/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type Announcements, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ChevronLeft, ChevronRight, ClipboardList, GripVertical, ListTodo, MapPin, TriangleAlert, UsersRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { ChangeDispatchCrewDialog } from "@/components/change-dispatch-crew-dialog";
import { Field } from "@/components/customer-form";
import { DatePicker } from "@/components/date-picker";
import { FacetFilter } from "@/components/facet-filter";
import { useJobOrderCounts } from "@/components/job-order-queue";
import { KpiStrip } from "@/components/kpi-strip";
import { ListToolbar } from "@/components/list-toolbar";
import { RecordResultDialog } from "@/components/record-result-dialog";
import { RowActions } from "@/components/row-actions";
import { StageTracker } from "@/components/stage-tracker";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { LoadError } from "@/components/warehouse/list-parts";
import { api, ApiError } from "@/lib/api";
import { useReturnFocus } from "@/lib/focus";
import { dateTime, fullName } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe, useSession } from "@/lib/session";
import type { Crew, DispatchRow } from "@/lib/types";
import { cn } from "@/lib/utils";

const UNGROUPED = "Not grouped";

/** Today as YYYY-MM-DD in the tenant's timezone (the API's business day). */
export function today(timeZone?: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

function addDays(day: string, n: number) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Where focus goes when the control that had it left the page: the row's menu button, else the first handle. */
const rowMenu = (joNumber: string) =>
  document.querySelector<HTMLElement>(`button[aria-label="Actions for ${joNumber}"]`) ?? document.querySelector<HTMLElement>(`button[aria-label="Reorder ${joNumber}"]`);

/**
 * Monitoring board for one business day (I-F10): every dispatch of the day, grouped by municipality and in
 * the order the crews go out. Rows are reordered by dragging their handle within a group; the handle also
 * works by keyboard (Space picks up, arrow keys move, Space drops, Escape cancels) (DESIGN-SYSTEM § 7).
 */
export function DispatchBoard({ crewId, onCrewChange }: { crewId?: string | null; onCrewChange?: (id: string | undefined) => void }) {
  const me = useMe();
  const qc = useQueryClient();
  const tz = me.tenant?.timezone;
  const [day, setDay] = useState(() => today(tz));
  const [grouping, setGrouping] = useState<DispatchRow | null>(null);
  const [crewing, setCrewing] = useState<DispatchRow | null>(null);
  const [resulting, setResulting] = useState<DispatchRow | null>(null);
  const canEdit = can(me, "DISPATCH", "U");
  const crews = useQuery({ queryKey: ["crews", { showInactive: false }], queryFn: () => api<Crew[]>("GET", "/crews") });
  const board = useQuery({ queryKey: ["dispatches", day], queryFn: () => api<DispatchRow[]>("GET", `/dispatches?date=${day}`) });
  const counts = useJobOrderCounts();

  // The order just dropped, shown until the server answers. Local state, not the query cache: it must land in the same
  // render that ends the drag, or the row snaps back for a frame and then slides into place.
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
  // The row dropped last: it changes place, so focus returns to its handle once the new order renders.
  const moved = useRef<string | null>(null);
  useEffect(() => {
    const joNumber = moved.current;
    // Wait for the board to settle: a refused save reloads the day first.
    if (!joNumber || reorder.isPending || board.isFetching) return;
    moved.current = null;
    const target = document.querySelector<HTMLButtonElement>(`button[data-handle="${joNumber}"]`)
      ?? rowMenu(joNumber)
      ?? document.querySelector<HTMLButtonElement>('button[aria-label^="Dispatch day"]');
    target?.focus();
  }, [board.data, board.isFetching, reorder.isPending]);

  // The API returns board order (group, then sequence); groups keep that order.
  const saved = board.isError ? [] : board.data ?? [];
  const rows = pending && pending.length === saved.length && pending.every((id) => saved.some((r) => r.id === id))
    ? pending.map((id) => saved.find((r) => r.id === id)!)
    : saved;
  // A crew filter only hides rows: places and the saved order still come from the whole day.
  const visible = crewId ? rows.filter((r) => r.crew?.id === crewId) : rows;
  const groups = [...new Set(visible.map((r) => r.municipalityGroup ?? UNGROUPED))];
  const groupOf = (r: DispatchRow) => r.municipalityGroup ?? UNGROUPED;
  const sensors = useSensors(
    // A short drag distance keeps a click on the row (open the order) from starting a drag.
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
  const crewOptions = [...(crews.data ?? []).map((c) => ({ value: c.id, label: c.name }))];
  const filtered = rows.find((r) => r.crew?.id === crewId)?.crew;
  if (crewId && !crewOptions.some((o) => o.value === crewId) && filtered) crewOptions.push({ value: crewId, label: filtered.name });
  const out = new Set(rows.flatMap((r) => (r.crew ? [r.crew.id] : [])));

  return (
    <>
      {/* Counted from the day on the board (and the live count of orders waiting for dispatch). */}
      {!board.isError && (
        <KpiStrip
          loading={board.isPending}
          items={[
            { icon: ListTodo, label: "Dispatches", value: rows.length, note: isToday ? "Today" : "On this day" },
            { icon: UsersRound, label: "Crews out", value: crews.data ? `${out.size} of ${crews.data.length}` : out.size, note: "Crews with a dispatch" },
            { icon: TriangleAlert, label: "No crew yet", value: rows.filter((r) => !r.crew).length, note: "Needs a crew before it goes out" },
            { icon: ClipboardList, label: "Waiting for dispatch", value: counts.data?.FOR_DISPATCH ?? 0, note: "Confirmed, not yet planned" },
          ]}
        />
      )}
      <ListToolbar
        facets={<>
          <div className="inline-flex items-center gap-1">
            <Button variant="outline" size="icon" className="rounded-full" aria-label="Previous day" onClick={() => setDay(addDays(day, -1))}>
              <ChevronLeft />
            </Button>
            <DatePicker label="Dispatch day" value={day} onChange={setDay} />
            <Button variant="outline" size="icon" className="rounded-full" aria-label="Next day" onClick={() => setDay(addDays(day, 1))}>
              <ChevronRight />
            </Button>
          </div>
          {!isToday && <Button variant="ghost" onClick={() => setDay(today(tz))}>Today</Button>}
          <FacetFilter label="Crew" value={crewId ?? undefined} onChange={(id) => onCrewChange?.(id)} options={crewOptions} />
          <span className="ml-auto text-sm text-muted-foreground">Drag a handle to reorder inside a municipality. Dragging is off while a crew filter is on.</span>
        </>}
      />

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
        <div className="space-y-6">
          {groups.map((g) => {
            const run = rows.filter((r) => groupOf(r) === g);
            const shown = crewId ? run.filter((r) => r.crew?.id === crewId) : run;
            return (
              <section key={g} aria-label={g}>
                <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold">
                  <MapPin className="size-4 text-muted-foreground" aria-hidden />
                  {g}
                  <Badge variant="secondary" className="tabular-nums">
                    {shown.length}
                  </Badge>
                </h2>
                <Card className="overflow-hidden p-0">
                  <Table>
                    <TableHeader className="bg-muted/40">
                      <TableRow>
                        <TableHead className="h-9 w-16 pl-3">Run</TableHead>
                        <TableHead>Customer</TableHead>
                        <TableHead className="hidden lg:table-cell">Address</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="hidden md:table-cell">Crew</TableHead>
                        <TableHead className="hidden sm:table-cell">Out</TableHead>
                        <TableHead className="w-12"><span className="sr-only">Actions</span></TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      <SortableContext items={shown.map((r) => r.id)} strategy={verticalListSortingStrategy}>
                        {shown.map((r) => (
                          <DispatchLine
                            key={r.id}
                            row={r}
                            place={run.indexOf(r) + 1}
                            total={run.length}
                            group={g}
                            canEdit={canEdit}
                            canDrag={canEdit && !crewId}
                            tz={tz}
                            onGroup={() => setGrouping(r)}
                            onCrew={() => setCrewing(r)}
                            onResult={() => setResulting(r)}
                          />
                        ))}
                      </SortableContext>
                    </TableBody>
                  </Table>
                </Card>
              </section>
            );
          })}
        </div>
      </DndContext>
      {grouping && <GroupDialog row={grouping} day={day} groups={groups.filter((g) => g !== UNGROUPED)} onClose={() => setGrouping(null)} />}
      {crewing && <BoardCrewDialog row={crewing} onClose={() => setCrewing(null)} />}
      {resulting && <RecordResultDialog jobOrderId={resulting.jobOrder.id} joNumber={resulting.jobOrder.joNumber} onClose={() => setResulting(null)} fallbackFocus={() => rowMenu(resulting.jobOrder.joNumber)} />}
    </>
  );
}

/** Change crew from a board row: the crews dialog needs the tenant, which a board row does not carry. */
function BoardCrewDialog({ row, onClose }: { row: DispatchRow; onClose: () => void }) {
  const { tenantId } = useSession();
  if (!tenantId) return null;
  return <ChangeDispatchCrewDialog jobOrderId={row.jobOrder.id} tenantId={tenantId} attempt={{ id: row.id, crew: row.crew }} onClose={onClose} />;
}

/** One dispatch on the board: its place in the run and the handle that drags it, the order and where it goes, the crew, and the row's moves. */
function DispatchLine({ row: r, place, total, group, canEdit, canDrag, tz, onGroup, onCrew, onResult }: {
  row: DispatchRow;
  place: number;
  total: number;
  group: string;
  canEdit: boolean;
  /** Dragging reorders the whole day, so it is off while the board is filtered to one crew. */
  canDrag: boolean;
  tz?: string;
  onGroup: () => void;
  onCrew: () => void;
  onResult: () => void;
}) {
  const me = useMe();
  const router = useRouter();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: r.id, disabled: !canDrag });
  const address = [r.jobOrder.serviceStreet, r.jobOrder.serviceBarangay, r.jobOrder.serviceCity].filter(Boolean).join(", ");
  const href = `/job-orders/${r.jobOrder.id}`;
  const jo = r.jobOrder.joNumber;
  // Only an attempt still out can change crew or take a result; the server enforces both.
  const open = r.statusAtEnd === null;
  const canResult = open && r.jobOrder.status === "DISPATCHED" && can(me, "JOB_ORDERS", "U");
  const primary = open && canEdit && !r.crew ? { label: "Assign crew", onSelect: onCrew } : canResult && r.crew ? { label: "Record result", onSelect: onResult } : undefined;
  const menu = [
    ...(open && canEdit && r.crew ? [{ label: "Change crew", onSelect: onCrew }] : []),
    ...(canEdit ? [{ label: "Set group", onSelect: onGroup }] : []),
  ];
  return (
    <TableRow
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn("cursor-pointer", isDragging && "relative z-20 bg-card shadow-lg ring-2 ring-ring")}
      onClick={() => router.push(href)}
    >
      {/* Run order: the place in this group's list, with the handle that changes it. */}
      <TableCell className="pl-2">
        <span className="inline-flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
          {canDrag && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  ref={setActivatorNodeRef}
                  variant="ghost"
                  size="icon-sm"
                  data-handle={jo}
                  aria-label={`Reorder ${jo}`}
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
          <span className="font-mono text-[15px] font-semibold tabular-nums">
            <span aria-hidden>{place}</span>
            <span className="sr-only">Place {place} of {total} in {group}</span>
          </span>
        </span>
      </TableCell>
      <TableCell className="whitespace-nowrap">
        <Link href={href} data-open-row aria-label={`Open ${jo}`} className="font-medium underline-offset-4 hover:underline" onClick={(e) => e.stopPropagation()}>
          {fullName(r.jobOrder.customer)}
        </Link>
        <span className="ml-2 font-mono text-xs text-muted-foreground">{jo} · {JOB_ORDER_TYPE_LABEL[r.jobOrder.type]}</span>
      </TableCell>
      <TableCell className={cn("hidden max-w-56 truncate lg:table-cell", address ? "text-muted-foreground" : "text-muted-foreground/70")}>{address || "No service address"}</TableCell>
      <TableCell><StageTracker status={r.jobOrder.status} /></TableCell>
      <TableCell className={cn("hidden whitespace-nowrap md:table-cell", r.crew ? "" : "text-warning")}>{r.crew ? `${r.crew.name}` : "No crew yet"}</TableCell>
      <TableCell className="hidden whitespace-nowrap text-muted-foreground tabular-nums sm:table-cell">{dateTime(r.dispatchedAt, tz)}</TableCell>
      <TableCell className="pr-3 text-right">
        <RowActions name={jo} primary={primary} menu={menu} />
      </TableCell>
    </TableRow>
  );
}

/** Puts a dispatch in a municipality group for the day's board (PATCH /dispatches/:id). Empty clears it. */
function GroupDialog({ row, day, groups, onClose }: { row: DispatchRow; day: string; groups: string[]; onClose: () => void }) {
  const qc = useQueryClient();
  // A new group moves the row to another section, so its menu button is new: find it by name.
  const returnFocus = useReturnFocus(() => rowMenu(row.jobOrder.joNumber));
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
