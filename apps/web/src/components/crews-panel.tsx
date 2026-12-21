"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MoreHorizontal, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Field } from "@/components/customer-form";
import { StatusBadge } from "@/components/status-badge";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { LoadError } from "@/components/warehouse/list-parts";
import { api, ApiError } from "@/lib/api";
import { useAfterMenuCloses, useReturnFocus } from "@/lib/focus";
import { fullName, qs } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe, useSession } from "@/lib/session";
import type { Crew, Person } from "@/lib/types";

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
        {canCreate && (
          <Button className="ml-auto" onClick={() => setEditing("new")}>
            <Plus /> New crew
          </Button>
        )}
      </div>
      {crews.isError ? (
        <LoadError error={crews.error} onRetry={() => void crews.refetch()} />
      ) : (
      <Card className="overflow-hidden p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Crew</TableHead>
              <TableHead>Leader</TableHead>
              <TableHead className="hidden md:table-cell">Driver</TableHead>
              <TableHead className="hidden md:table-cell">Members</TableHead>
              {canEdit && <TableHead className="w-12"><span className="sr-only">Actions</span></TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {crews.isPending && (
              <TableRow>
                <TableCell colSpan={5} className="pl-4">
                  <Skeleton className="h-8 w-full" />
                </TableCell>
              </TableRow>
            )}
            {crews.data?.map((c) => (
              <TableRow key={c.id}>
                <TableCell className="pl-4">
                  <div className="flex items-center gap-2 font-medium">
                    {c.name}
                    {!c.isActive && <StatusBadge tone="neutral">Inactive</StatusBadge>}
                  </div>
                  <div className="text-xs text-muted-foreground">{c.area ?? "No area"}</div>
                </TableCell>
                <TableCell>{fullName(c.leader)}</TableCell>
                <TableCell className="hidden md:table-cell">{c.driver ? fullName(c.driver) : "—"}</TableCell>
                <TableCell className="hidden max-w-xs md:table-cell">
                  <span className="line-clamp-2">{c.members.map((m) => fullName(m.user)).join(", ") || "—"}</span>
                </TableCell>
                {canEdit && (
                  <TableCell className="pr-3 text-right">
                    <DropdownMenu modal={false}>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" aria-label={`Actions for ${c.name}`}>
                          <MoreHorizontal />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" onCloseAutoFocus={menu.onCloseAutoFocus}>
                        <DropdownMenuItem onSelect={menu.select(() => setEditing(c))}>Edit</DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => setActive.mutate(c)}>{c.isActive ? "Deactivate" : "Reactivate"}</DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                )}
              </TableRow>
            ))}
            {crews.isSuccess && crews.data.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="py-12 text-center text-muted-foreground">
                  No crews yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
      )}
      {editing && <CrewDialog crew={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
    </>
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
