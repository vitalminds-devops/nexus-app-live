"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MoreHorizontal, Plus, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useDeferredValue, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AccessDenied } from "@/components/app-recovery";
import { Field } from "@/components/customer-form";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { useTenantForm } from "@/components/tenant-form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { LoadError } from "@/components/warehouse/list-parts";
import { api, ApiError } from "@/lib/api";
import { date } from "@/lib/format";
import { useAfterMenuCloses } from "@/lib/focus";
import { canRead, navItem } from "@/lib/nav";
import { useMe, useSession } from "@/lib/session";
import type { Tenant } from "@/lib/types";

/** Tenants (UI-7, SUPER_ADMIN): every MSP on the platform. The API returns the list whole. */
export default function TenantsPage() {
  const me = useMe();
  const router = useRouter();
  const qc = useQueryClient();
  const { setTenantId } = useSession();
  const [search, setSearch] = useState("");
  const term = useDeferredValue(search.trim().toLowerCase());
  const [editing, setEditing] = useState<Tenant | "new" | null>(null);
  const [deactivating, setDeactivating] = useState<Tenant | null>(null);
  const menu = useAfterMenuCloses();
  const allowed = canRead(me, navItem("/tenants")!);
  const tenants = useQuery({ queryKey: ["tenants"], queryFn: () => api<Tenant[]>("GET", "/tenants"), enabled: allowed });

  const setActive = useMutation({
    mutationFn: ({ tenant, isActive }: { tenant: Tenant; isActive: boolean }) => api("PATCH", `/tenants/${tenant.id}`, { isActive }),
    onSuccess: (_, { tenant, isActive }) => {
      toast.success(`${tenant.name} ${isActive ? "reactivated" : "deactivated"}`);
      void qc.invalidateQueries({ queryKey: ["tenants"] });
      if (!isActive) setDeactivating((target) => target?.id === tenant.id ? null : target);
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Could not change the tenant"),
  });

  if (!allowed) {
    return <AccessDenied description="Your role does not have access to tenant administration." />;
  }

  const rows = (tenants.data ?? []).filter((t) => !term || [t.name, t.slug, t.legalName].some((v) => v?.toLowerCase().includes(term)));

  return (
    <>
      <PageHeader
        title="Tenants"
        description="Every MSP on the platform: name, branding, timezone and service area."
        actions={
          <Button id="new-tenant" onClick={() => setEditing("new")}>
            <Plus /> New tenant
          </Button>
        }
      />
      <div className="mb-4">
        <div className="relative w-full sm:w-72">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            id="tenant-search"
            type="search"
            aria-label="Search tenants"
            placeholder="Search by name or slug"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-10 rounded-full pl-9"
          />
        </div>
      </div>
      {tenants.isError ? (
        <LoadError error={tenants.error} onRetry={() => void tenants.refetch()} focusAfter={() => document.getElementById("tenant-search")} />
      ) : (
      <Card className="overflow-hidden p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Tenant</TableHead>
              <TableHead className="hidden md:table-cell">Timezone</TableHead>
              <TableHead className="hidden md:table-cell">Service area</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="hidden lg:table-cell">Created</TableHead>
              <TableHead className="w-12">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {tenants.isPending && (
              <TableRow>
                <TableCell colSpan={6} className="pl-4">
                  <Skeleton className="h-8 w-full" />
                </TableCell>
              </TableRow>
            )}
            {rows.map((t) => (
              <TableRow key={t.id}>
                <TableCell className="pl-4">
                  <div className="flex items-center gap-3">
                    <span
                      className="size-4 shrink-0 rounded-full border"
                      style={{ backgroundColor: t.primaryColor ?? "#111827" }}
                      title={t.primaryColor ?? "Default colour"}
                      aria-hidden
                    />
                    <div>
                      <div className="font-medium">{t.name}</div>
                      <div className="text-xs text-muted-foreground">{t.slug}</div>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="hidden md:table-cell">{t.timezone}</TableCell>
                <TableCell className="hidden md:table-cell">
                  {t.serviceArea.length ? `${t.serviceArea.length} province${t.serviceArea.length === 1 ? "" : "s"}` : "Every province"}
                </TableCell>
                <TableCell>
                  <StatusBadge tone={t.isActive ? "success" : "neutral"}>{t.isActive ? "Active" : "Inactive"}</StatusBadge>
                </TableCell>
                <TableCell className="hidden lg:table-cell">{date(t.createdAt)}</TableCell>
                <TableCell className="pr-3 text-right">
                  {/* Stays modal like the tenant switcher: Manage users switches tenant, and Deactivate opens its dialog straight from the menu. */}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" id={`tenant-actions-${t.id}`} aria-label={`Actions for ${t.name}`}>
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" onCloseAutoFocus={(event) => {
                      if (deactivating?.id === t.id) event.preventDefault();
                      menu.onCloseAutoFocus();
                    }}>
                      <DropdownMenuItem onSelect={menu.select(() => setEditing(t))}>Edit</DropdownMenuItem>
                      <DropdownMenuItem
                        onSelect={() => {
                          setTenantId(t.id);
                          router.push("/settings");
                        }}
                      >
                        Manage users
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem disabled={setActive.isPending} onSelect={() => {
                        if (t.isActive) {
                          setActive.reset();
                          setDeactivating(t);
                        } else {
                          setActive.mutate({ tenant: t, isActive: true });
                        }
                      }}>
                        {t.isActive ? "Deactivate" : "Reactivate"}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            ))}
            {tenants.data && rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="py-12 text-center text-muted-foreground">
                  {term ? "No tenants match." : "No tenants yet."}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
      )}
      {editing && <TenantDialog tenant={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
      {deactivating && (
        <AlertDialog open onOpenChange={(open) => {
          if (!open && !setActive.isPending) setDeactivating(null);
        }}>
          <AlertDialogContent onCloseAutoFocus={(event) => {
            event.preventDefault();
            document.getElementById(`tenant-actions-${deactivating.id}`)?.focus();
          }}>
            <AlertDialogHeader>
              <AlertDialogTitle>Deactivate {deactivating.name}?</AlertDialogTitle>
              <AlertDialogDescription>
                Its users are signed out and cannot log in until the tenant is reactivated. Its data is kept.
              </AlertDialogDescription>
            </AlertDialogHeader>
            {setActive.isError && (
              <Alert variant="destructive">
                <AlertDescription>{setActive.error.message}</AlertDescription>
              </Alert>
            )}
            <AlertDialogFooter>
              <AlertDialogCancel disabled={setActive.isPending}>Cancel</AlertDialogCancel>
              <Button type="button" variant="destructive" disabled={setActive.isPending} onClick={() => setActive.mutate({ tenant: deactivating, isActive: false })}>
                {setActive.isPending ? "Deactivating…" : "Deactivate"}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </>
  );
}

/** Create or edit a tenant. The slug is set once, at creation. */
function TenantDialog({ tenant, onClose }: { tenant?: Tenant; onClose: () => void }) {
  const qc = useQueryClient();
  const me = useMe();
  const { refreshMe } = useSession();
  const [error, setError] = useState<string | null>(null);
  const form = useTenantForm(tenant);
  // One request per submit (DESIGN-SYSTEM § 6 Form submit).
  const saving = useRef(false);
  const save = useMutation({
    mutationFn: (body: object) => (tenant ? api("PATCH", `/tenants/${tenant.id}`, body) : api("POST", "/tenants", body)),
    onSettled: () => {
      saving.current = false;
    },
    onSuccess: () => {
      toast.success(tenant ? "Tenant saved" : "Tenant created");
      void qc.invalidateQueries({ queryKey: ["tenants"] });
      if (tenant && tenant.id === me.tenantId) void refreshMe();
      onClose();
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : "Could not save the tenant"),
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving.current) return;
    saving.current = true;
    const data = new FormData(e.currentTarget);
    const body = form.body(data);
    save.mutate(tenant ? body : { ...body, slug: String(data.get("slug") ?? "").trim() });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      {/* Opened from the toolbar or a row's menu, without a Trigger: focus goes back there. */}
      <DialogContent
        className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          document.getElementById(tenant ? `tenant-actions-${tenant.id}` : "new-tenant")?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>{tenant ? `Edit ${tenant.name}` : "New tenant"}</DialogTitle>
          <DialogDescription>
            {tenant ? `Slug: ${tenant.slug}. Changes apply from the next request of its users.` : "Create its first Administrator from Settings → Users afterwards."}
          </DialogDescription>
        </DialogHeader>
        <form id="tenant-form" onSubmit={submit} className="space-y-5">
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {!tenant && (
            <Field label="Slug" htmlFor="slug">
              <Input
                id="slug"
                name="slug"
                required
                maxLength={50}
                pattern="[a-z0-9](?:[a-z0-9\-]{0,48}[a-z0-9])?"
                title="Lowercase letters, digits and dashes; cannot start or end with a dash"
                placeholder="e.g. northfiber"
              />
            </Field>
          )}
          {form.fields}
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="tenant-form" disabled={save.isPending || form.invalid}>
            {save.isPending ? "Saving…" : tenant ? "Save" : "Create tenant"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
