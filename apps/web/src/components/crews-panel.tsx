"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Plus, TriangleAlert, UsersRound, ClipboardList } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Field } from "@/components/customer-form";
import { FacetFilter } from "@/components/facet-filter";
import { useJobOrderCounts } from "@/components/job-order-queue";
import { KpiStrip } from "@/components/kpi-strip";
import { ListToolbar } from "@/components/list-toolbar";
import { RowActions } from "@/components/row-actions";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusGlyph } from "@/components/status-glyph";
import { LoadError } from "@/components/warehouse/list-parts";
import { api, ApiError } from "@/lib/api";
import { useReturnFocus } from "@/lib/focus";
import { fullName, qs } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe, useSession } from "@/lib/session";
import type { Crew, Person } from "@/lib/types";

export interface CrewBalance {
  materialId: string;
  locationId: string;
  quantity: string | number;
  material: { code: string; description: string; kind: "SERIALIZED" | "REEL" | "BULK" };
}

/** What each crew holds: one read of every balance, grouped by location. Dispatch may read the warehouse. */
export function useCrewStock() {
  const me = useMe();
  const canSeeStock = can(me, "WAREHOUSE", "R");
  const stock = useQuery({ queryKey: ["/stock/balances", { crews: true }], queryFn: () => api<CrewBalance[]>("GET", "/stock/balances"), enabled: canSeeStock });
  return { canSeeStock, stock, heldBy: (c: Crew) => (stock.data ?? []).filter((b) => b.locationId === c.stockLocationId && Number(b.quantity) > 0) };
}

/** Why a crew cannot take a dispatch for today (the server needs a leader and at least one member), or "" when it can. */
export function missingForDispatch(c: Crew) {
  const noLeader = !c.leader;
  const noMember = c.members.length === 0;
  return noLeader && noMember ? "Needs a leader and a member" : noLeader ? "Needs a leader" : noMember ? "Needs a member" : "";
}

/** Today's load as "3 out · 2 done", or "" when the crew has no dispatches today. */
export const todayText = (c: Crew) => {
  const total = c.dispatchesToday ?? 0;
  const out = c.dispatchesOpenToday ?? total;
  return total ? [out ? `${out} out` : "", total - out ? `${total - out} done` : ""].filter(Boolean).join(" · ") : "";
};

/** Activate or deactivate a crew (PATCH /crews/:id). Shared by the list's menu and the crew page. */
export function useSetCrewActive() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (crew: Crew) => api("PATCH", `/crews/${crew.id}`, { isActive: !crew.isActive }),
    onSuccess: (_, crew) => {
      toast.success(crew.isActive ? `${crew.name} deactivated` : `${crew.name} reactivated`);
      void qc.invalidateQueries({ queryKey: ["crews"] });
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Could not change the crew"),
  });
}

/** Crews (I-F3): a leader, an optional driver and members, all technicians. The API returns the list whole, so there is no pager. */
export function CrewsPanel() {
  const me = useMe();
  const router = useRouter();
  const params = useSearchParams();
  const showInactive = params.get("inactive") === "1";
  const [editing, setEditing] = useState<Crew | "new" | null>(null);
  const canCreate = can(me, "DISPATCH", "C");
  const canEdit = can(me, "DISPATCH", "U");
  const counts = useJobOrderCounts();
  const crews = useQuery({
    queryKey: ["crews", { showInactive }],
    queryFn: () => api<Crew[]>("GET", `/crews${qs({ includeInactive: showInactive || undefined })}`),
  });
  const { canSeeStock, stock, heldBy } = useCrewStock();
  const setActive = useSetCrewActive();
  const list = crews.data ?? [];
  const back = showInactive ? "?tab=crews&inactive=1" : "?tab=crews";

  return (
    <>
      {!crews.isError && (
        <KpiStrip
          loading={crews.isPending}
          items={[
            { icon: UsersRound, label: "Crews", value: list.filter((c) => c.isActive).length, note: showInactive ? "Active, on this list" : "Active crews" },
            { icon: CalendarClock, label: "Out now", value: list.filter((c) => (c.dispatchesOpenToday ?? 0) > 0).length, note: "Crews with a dispatch still out" },
            { icon: TriangleAlert, label: "Need attention", value: list.filter((c) => c.isActive && missingForDispatch(c)).length, note: "No leader or no member" },
            { icon: ClipboardList, label: "Waiting for dispatch", value: counts.data?.FOR_DISPATCH ?? 0, note: "Confirmed, not yet planned" },
          ]}
        />
      )}
      <ListToolbar
        facets={<>
          <FacetFilter label="Inactive crews" value={showInactive ? "shown" : undefined} onChange={(v) => router.replace(v ? "?tab=crews&inactive=1" : "?tab=crews", { scroll: false })} options={[{ value: "shown", label: "Shown" }]} />
          {canCreate && (
            <Button className="ml-auto rounded-full" onClick={() => setEditing("new")}>
              <Plus /> New crew
            </Button>
          )}
        </>}
      />
      {crews.isError ? (
        <LoadError error={crews.error} onRetry={() => void crews.refetch()} />
      ) : crews.isPending ? (
        <Skeleton className="h-52 w-full" />
      ) : list.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>No crews yet.</EmptyTitle>
            <EmptyDescription>{canCreate ? "Create a crew to start dispatching." : "Dispatch staff create the crews."}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <Card className="overflow-hidden p-0">
          <Table>
            <TableHeader className="bg-muted/40">
              <TableRow>
                <TableHead className="h-10 pl-4">Crew</TableHead>
                <TableHead className="hidden md:table-cell">Area</TableHead>
                <TableHead className="hidden lg:table-cell">Leader</TableHead>
                <TableHead className="hidden xl:table-cell">Driver</TableHead>
                <TableHead className="hidden sm:table-cell">Members</TableHead>
                <TableHead>Today</TableHead>
                {canSeeStock && <TableHead className="hidden xl:table-cell">Stock held</TableHead>}
                <TableHead className="w-12"><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.map((c) => {
                const href = `/dispatch/crews/${c.id}?list=${encodeURIComponent(back.slice(1))}`;
                const warn = c.isActive ? missingForDispatch(c) : "";
                const today = todayText(c);
                const held = heldBy(c);
                return (
                  <TableRow key={c.id} className="cursor-pointer" onClick={() => router.push(href)}>
                    <TableCell className="pl-4 whitespace-nowrap">
                      <Link href={href} data-open-row aria-label={`Open ${c.name}`} className="font-medium underline-offset-4 hover:underline" onClick={(e) => e.stopPropagation()}>
                        {c.name}
                      </Link>
                      {!c.isActive && <span className="ml-2 text-xs text-muted-foreground">Inactive</span>}
                      {warn && <span className="ml-2 inline-flex align-middle"><StatusGlyph shape="triangle" tone="warning">{warn}</StatusGlyph></span>}
                    </TableCell>
                    <TableCell className="hidden whitespace-nowrap text-muted-foreground md:table-cell">{c.area ?? "No area set"}</TableCell>
                    <TableCell className="hidden whitespace-nowrap lg:table-cell">{c.leader ? fullName(c.leader) : <span className="text-muted-foreground">No leader assigned</span>}</TableCell>
                    <TableCell className="hidden whitespace-nowrap text-muted-foreground xl:table-cell">{c.driver ? fullName(c.driver) : "No driver assigned"}</TableCell>
                    <TableCell className="hidden text-muted-foreground tabular-nums sm:table-cell">{c.members.length}<span className="sr-only"> members</span></TableCell>
                    <TableCell className="whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      {today ? (
                        <Link href={`/dispatch?tab=board&crew=${c.id}`} aria-label={`${c.name}: ${today} today. Show them on the Board`} className="text-sm font-medium underline underline-offset-4 tabular-nums">
                          Today · {today}
                        </Link>
                      ) : <span className="text-muted-foreground">No dispatches today</span>}
                    </TableCell>
                    {canSeeStock && (
                      <TableCell className="hidden whitespace-nowrap text-muted-foreground tabular-nums xl:table-cell">
                        {!c.stockLocationId ? "No stock location set." : stock.isPending ? "…" : stock.isError ? "Stock could not be loaded." : held.length ? `${held.length} ${held.length === 1 ? "material" : "materials"}` : "Nothing on hand."}
                      </TableCell>
                    )}
                    <TableCell className="pr-3 text-right">
                      <RowActions
                        name={c.name}
                        primary={canEdit ? { label: "Edit", onSelect: () => setEditing(c) } : undefined}
                        menu={canEdit ? [{ label: c.isActive ? "Deactivate" : "Reactivate", onSelect: () => setActive.mutate(c) }] : []}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      )}
      {editing && <CrewDialog crew={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

/** Create or edit a crew. Members replace the current ones; past dispatches keep their own snapshot. */
export function CrewDialog({ crew, onClose }: { crew?: Crew; onClose: () => void }) {
  const qc = useQueryClient();
  const { tenantId } = useSession();
  const [error, setError] = useState<string | null>(null);
  // Opened from a row menu or New crew, without a Trigger.
  const returnFocus = useReturnFocus();
  const [members, setMembers] = useState<Set<string>>(() => new Set(crew?.members.map((m) => m.user.id)));
  const technicians = useQuery({
    queryKey: ["people", tenantId, "TECHNICIAN"],
    queryFn: () => api<Person[]>("GET", `/users/lookup${qs({ role: "TECHNICIAN", tenantId })}`),
  });
  const save = useMutation({
    mutationFn: (body: object) => (crew ? api("PATCH", `/crews/${crew.id}`, body) : api("POST", "/crews", body)),
    onSuccess: () => {
      toast.success(crew ? "Crew saved" : "Crew created");
      void qc.invalidateQueries({ queryKey: ["crews"] });
      onClose();
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : "Could not save the crew"),
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "").trim() || null;
    save.mutate({
      name: value("name"),
      area: value("area"),
      leaderId: value("leaderId"),
      driverId: value("driverId"),
      memberIds: [...members],
      // SUPER_ADMIN has no tenant (0004): the crew goes to the tenant picked in the sidebar.
      ...(crew ? {} : { tenantId: tenantId ?? undefined }),
    });
  }

  const people = technicians.data ?? [];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto" {...returnFocus}>
        <DialogHeader>
          <DialogTitle>{crew ? `Edit ${crew.name}` : "New crew"}</DialogTitle>
          <DialogDescription>A dispatch for today or earlier needs a crew with a leader and at least one member.</DialogDescription>
        </DialogHeader>
        <form id="crew-form" onSubmit={submit} className="space-y-4">
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {technicians.isError && (
            <Alert variant="destructive">
              <AlertTitle>Could not load the technicians</AlertTitle>
              <AlertDescription>
                {technicians.error.message}
                <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => {
                    // Retry leaves with the alert: keep focus in the form.
                    document.getElementById("name")?.focus();
                    void technicians.refetch();
                  }}
                >
                  Retry
                </Button>
              </AlertDescription>
            </Alert>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" htmlFor="name">
              <Input id="name" name="name" required maxLength={100} defaultValue={crew?.name} />
            </Field>
            <Field label="Area (optional)" htmlFor="area">
              <Input id="area" name="area" maxLength={100} defaultValue={crew?.area ?? ""} />
            </Field>
            <Field label="Leader" htmlFor="leaderId">
              {/* key: remount once the options exist, so the saved leader and driver are selected (defaultValue applies on mount only). */}
              <NativeSelect key={String(!!technicians.data)} id="leaderId" name="leaderId" defaultValue={crew?.leaderId ?? ""} className="w-full!">
                <NativeSelectOption value="">No leader</NativeSelectOption>
                {people.map((p) => (
                  <NativeSelectOption key={p.id} value={p.id}>
                    {fullName(p)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Driver (optional)" htmlFor="driverId">
              <NativeSelect key={String(!!technicians.data)} id="driverId" name="driverId" defaultValue={crew?.driverId ?? ""} className="w-full!">
                <NativeSelectOption value="">No driver</NativeSelectOption>
                {people.map((p) => (
                  <NativeSelectOption key={p.id} value={p.id}>
                    {fullName(p)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
          </div>
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-medium">Members</legend>
            {technicians.isPending && <Skeleton className="h-16 w-full" />}
            {technicians.data?.length === 0 && <p className="text-sm text-muted-foreground">No active technicians in this tenant.</p>}
            <div className="grid max-h-56 gap-2 overflow-y-auto sm:grid-cols-2">
              {people.map((p) => (
                <Label key={p.id} className="flex items-center gap-2 text-sm font-normal">
                  <Checkbox
                    checked={members.has(p.id)}
                    onCheckedChange={(v) =>
                      setMembers((s) => {
                        const next = new Set(s);
                        if (v === true) next.add(p.id);
                        else next.delete(p.id);
                        return next;
                      })
                    }
                  />
                  {fullName(p)}
                </Label>
              ))}
            </div>
          </fieldset>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          {/* Until the technicians load, Leader and Driver have no options and would save as cleared. */}
          <Button type="submit" form="crew-form" disabled={!technicians.data || save.isPending}>
            {save.isPending ? "Saving…" : crew ? "Save" : "Create crew"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
