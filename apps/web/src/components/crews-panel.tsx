"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MapPin, MoreHorizontal, Package, Plus } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { initials } from "@/components/app-sidebar";
import { Field } from "@/components/customer-form";
import { StatusBadge } from "@/components/status-badge";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { LoadError } from "@/components/warehouse/list-parts";
import { api, ApiError } from "@/lib/api";
import { useAfterMenuCloses, useReturnFocus } from "@/lib/focus";
import { fullName, qs } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe, useSession } from "@/lib/session";
import type { Crew, Person } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Crews (I-F3): a leader, an optional driver and members, all technicians. The API returns the list whole. */
export function CrewsPanel() {
  const me = useMe();
  const qc = useQueryClient();
  const [showInactive, setShowInactive] = useState(false);
  const [editing, setEditing] = useState<Crew | "new" | null>(null);
  const canCreate = can(me, "DISPATCH", "C");
  const canEdit = can(me, "DISPATCH", "U");
  const menu = useAfterMenuCloses();
  const crews = useQuery({
    queryKey: ["crews", { showInactive }],
    queryFn: () => api<Crew[]>("GET", `/crews${qs({ includeInactive: showInactive || undefined })}`),
  });
  // What each crew holds: one read of every balance, grouped by location below. Dispatch may read the warehouse.
  const canSeeStock = can(me, "WAREHOUSE", "R");
  const stock = useQuery({ queryKey: ["/stock/balances", { crews: true }], queryFn: () => api<CrewBalance[]>("GET", "/stock/balances"), enabled: canSeeStock });
  const setActive = useMutation({
    mutationFn: (crew: Crew) => api("PATCH", `/crews/${crew.id}`, { isActive: !crew.isActive }),
    onSuccess: (_, crew) => {
      toast.success(crew.isActive ? `${crew.name} deactivated` : `${crew.name} reactivated`);
      void qc.invalidateQueries({ queryKey: ["crews"] });
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Could not change the crew"),
  });

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Label className="flex items-center gap-2 text-sm font-normal">
          <Checkbox checked={showInactive} onCheckedChange={(v) => setShowInactive(v === true)} /> Show inactive crews
        </Label>
        <span className="ml-auto text-sm text-muted-foreground tabular-nums">
          {crews.data ? `${crews.data.length} ${crews.data.length === 1 ? "crew" : "crews"}` : ""}
        </span>
        {canCreate && (
          <Button onClick={() => setEditing("new")}>
            <Plus /> New crew
          </Button>
        )}
      </div>
      {crews.isError ? (
        <LoadError error={crews.error} onRetry={() => void crews.refetch()} />
      ) : crews.isPending ? (
        <div className="grid gap-3 xl:grid-cols-2">
          <Skeleton className="h-52" />
          <Skeleton className="h-52" />
        </div>
      ) : crews.data.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>No crews yet.</EmptyTitle>
            <EmptyDescription>{canCreate ? "Create a crew to start dispatching." : "Dispatch staff create the crews."}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="grid gap-3 xl:grid-cols-2">
          {crews.data.map((c) => (
            <Card key={c.id} className={cn("gap-4 px-4 py-4", !c.isActive && "bg-muted/40")}>
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <h2 className="text-base font-semibold">{c.name}</h2>
                    {!c.isActive && <StatusBadge tone="neutral">Inactive</StatusBadge>}
                    {c.isActive && missingForDispatch(c) && <StatusBadge tone="warning">{missingForDispatch(c)}</StatusBadge>}
                  </div>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <MapPin className="size-3.5 shrink-0" aria-hidden />
                    {c.area ?? "No area set"}
                  </p>
                </div>
                {c.dispatchesToday !== undefined && <TodayBadge crew={c} />}
                {canEdit && (
                  <DropdownMenu modal={false}>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon-sm" className="-mt-1 -mr-1" aria-label={`Actions for ${c.name}`}>
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" onCloseAutoFocus={menu.onCloseAutoFocus}>
                      <DropdownMenuItem onSelect={menu.select(() => setEditing(c))}>Edit</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => setActive.mutate(c)}>{c.isActive ? "Deactivate" : "Reactivate"}</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Role label="Leader" person={c.leader} empty="No leader assigned" />
                <Role label="Driver" person={c.driver} empty="No driver assigned" />
              </div>
              <div className="border-t pt-3">
                <p className="mb-2 text-xs font-medium text-muted-foreground">
                  Members <span className="tabular-nums">({c.members.length})</span>
                </p>
                {c.members.length ? (
                  <ul className="flex flex-wrap gap-1.5">
                    {c.members.map((m) => (
                      <li key={m.user.id} className="flex items-center gap-1.5 rounded-full border bg-background py-0.5 pr-2.5 pl-0.5 text-sm">
                        <Avatar size="sm">
                          <AvatarFallback>{initials(m.user.firstName, m.user.lastName)}</AvatarFallback>
                        </Avatar>
                        {fullName(m.user)}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">No members yet.</p>
                )}
              </div>
              {canSeeStock && <Carrying crew={c} stock={stock} />}
            </Card>
          ))}
        </div>
      )}
      {editing && <CrewDialog crew={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

interface CrewBalance {
  materialId: string;
  locationId: string;
  quantity: string | number;
  material: { code: string; description: string; kind: "SERIALIZED" | "REEL" | "BULK" };
}

/** Why a crew cannot take a dispatch for today (the server needs a leader and at least one member), or "" when it can. */
function missingForDispatch(c: Crew) {
  const noLeader = !c.leader;
  const noMember = c.members.length === 0;
  return noLeader && noMember ? "Needs a leader and a member" : noLeader ? "Needs a leader" : noMember ? "Needs a member" : "";
}

/** Today's load, linking to the Board filtered to this crew: "3 out · 2 done", or "No dispatches today". */
function TodayBadge({ crew: c }: { crew: Crew }) {
  const total = c.dispatchesToday ?? 0;
  if (!total) return <Badge variant="outline">No dispatches today</Badge>;
  const out = c.dispatchesOpenToday ?? total;
  const done = total - out;
  const text = [out ? `${out} out` : "", done ? `${done} done` : ""].filter(Boolean).join(" · ");
  return (
    <Badge variant="secondary" className="tabular-nums" asChild>
      <Link href={`/dispatch?tab=board&crew=${c.id}`} aria-label={`${c.name}: ${text} today. Show them on the Board`}>
        Today · {text}
      </Link>
    </Badge>
  );
}

/** What the crew holds, from the balances of its stock location; the same numbers as Warehouse → Stock. */
function Carrying({ crew: c, stock }: { crew: Crew; stock: { isPending: boolean; isError: boolean; data?: CrewBalance[] } }) {
  const items = (stock.data ?? []).filter((b) => b.locationId === c.stockLocationId && Number(b.quantity) > 0);
  const shown = items.slice(0, 4);
  return (
    <div className="border-t pt-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <Package className="size-3.5" aria-hidden /> Carrying
        </p>
        {c.stockLocationId && (
          <Link href="/warehouse" className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
            View stock
          </Link>
        )}
      </div>
      {!c.stockLocationId ? (
        <p className="text-sm text-muted-foreground">No stock location set.</p>
      ) : stock.isPending ? (
        <Skeleton className="h-6 w-2/3" />
      ) : stock.isError ? (
        <p className="text-sm text-muted-foreground">Stock could not be loaded.</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing on hand.</p>
      ) : (
        <ul className="flex flex-wrap gap-1.5">
          {shown.map((b) => (
            <li key={b.materialId} className="rounded-md bg-muted px-2 py-0.5 text-sm tabular-nums">
              {b.material.description}
              <span className="ml-1.5 border-l pl-1.5 font-medium">{Number(b.quantity).toLocaleString("en-PH")}{b.material.kind === "REEL" ? " m" : ""}</span>
            </li>
          ))}
          {items.length > shown.length && <li className="px-1 py-0.5 text-sm text-muted-foreground">+{items.length - shown.length} more</li>}
        </ul>
      )}
    </div>
  );
}

/** A named role on a crew: the person with their initials, or what is missing. */
function Role({ label, person, empty }: { label: string; person: Person | null; empty: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <Avatar>
        <AvatarFallback>{person ? initials(person.firstName, person.lastName) : "–"}</AvatarFallback>
      </Avatar>
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={cn("truncate text-sm", person ? "font-medium" : "text-muted-foreground")}>{person ? fullName(person) : empty}</p>
      </div>
    </div>
  );
}

/** Create or edit a crew. Members replace the current ones; past dispatches keep their own snapshot. */
function CrewDialog({ crew, onClose }: { crew?: Crew; onClose: () => void }) {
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
