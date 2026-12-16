"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ImageUp, Trash2 } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { useTenantForm } from "@/components/tenant-form";
import { useTenantLogo } from "@/components/tenant-logo";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { InlineError, LoadError } from "@/components/warehouse/list-parts";
import { api, ApiError } from "@/lib/api";
import { activeTabPanel } from "@/lib/focus";
import { useMe, useSession } from "@/lib/session";
import type { Tenant } from "@/lib/types";

/** Settings → Tenant (UI-7): the Administrator's own tenant, or the one a SUPER_ADMIN picked in the sidebar. */
export function TenantSettingsPanel() {
  const me = useMe();
  const { tenantId } = useSession();
  const tenant = useQuery({
    queryKey: ["tenants", tenantId],
    queryFn: () => api<Tenant>("GET", `/tenants/${tenantId}`),
    enabled: !!tenantId,
  });

  if (!tenantId) return <Card className="py-16 text-center text-muted-foreground">Pick a tenant in the sidebar to edit its settings.</Card>;
  // A failed background refetch keeps the form and its unsaved edits; only a first read with no data replaces it.
  if (tenant.isError && !tenant.data) return <LoadError error={tenant.error} onRetry={() => void tenant.refetch()} focusAfter={activeTabPanel} />;
  if (!tenant.data) return <Skeleton className="h-96 w-full" />;
  const own = tenant.data.id === me.tenantId;
  return (
    <div className="space-y-6">
      {tenant.isError && <InlineError error={tenant.error} onRetry={() => void tenant.refetch()} focusAfter={activeTabPanel} />}
      {/* Keyed by version so the uncontrolled fields reset to what was saved. */}
      <TenantSettingsForm key={`${tenant.data.id}:${tenant.data.updatedAt}`} tenant={tenant.data} own={own} />
      <TenantLogoCard tenant={tenant.data} own={own} />
    </div>
  );
}

function TenantSettingsForm({ tenant, own }: { tenant: Tenant; own: boolean }) {
  const qc = useQueryClient();
  const { refreshMe } = useSession();
  const [error, setError] = useState<string | null>(null);
  const form = useTenantForm(tenant);
  // One request per submit (DESIGN-SYSTEM § 6 Form submit).
  const saving = useRef(false);
  const save = useMutation({
    mutationFn: (body: object) => api<Tenant>("PATCH", `/tenants/${tenant.id}`, body),
    onSuccess: () => {
      setError(null);
      toast.success("Tenant settings saved");
      void qc.invalidateQueries({ queryKey: ["tenants"] });
      // Name, colour and timezone in the shell come from /auth/me.
      if (own) void refreshMe();
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : "Could not save the tenant settings"),
    onSettled: () => {
      saving.current = false;
    },
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving.current) return;
    saving.current = true;
    save.mutate(form.body(new FormData(e.currentTarget)));
  }

  return (
    <Card>
      <CardContent>
        <form onSubmit={submit} className="max-w-3xl space-y-5">
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {form.fields}
          <div className="flex items-center gap-3 border-t pt-5">
            <Button type="submit" disabled={save.isPending || form.invalid}>
              {save.isPending ? "Saving…" : "Save settings"}
            </Button>
            <span className="text-xs text-muted-foreground">Slug: {tenant.slug}</span>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

/** Same limit as the API (tenants.controller.ts LOGO_MAX_BYTES). */
const LOGO_MAX_BYTES = 2 * 1024 * 1024;

/**
 * The tenant's logo (DESIGN-SYSTEM § 10): PNG or JPEG, shown in the sidebar for every user of the tenant. Saved on its
 * own, so changing it doesn't reset unsaved edits in the settings form above.
 */
function TenantLogoCard({ tenant, own }: { tenant: Tenant; own: boolean }) {
  const qc = useQueryClient();
  const { refreshMe } = useSession();
  const input = useRef<HTMLInputElement>(null);
  const uploadButton = useRef<HTMLButtonElement>(null);
  const removeButton = useRef<HTMLButtonElement>(null);
  // Removal soft-deletes the file and every user of the tenant sees the Nexus logo, so it is confirmed (DESIGN-SYSTEM § 6).
  const [removing, setRemoving] = useState(false);
  const saving = useRef(false);
  const { url } = useTenantLogo(tenant.id, tenant.logoFileId);
  const done = (logoFileId: string | null, message: string) => {
    toast.success(message);
    // Only the logo changes here: patch the cached tenant instead of refetching, which would remount the form.
    qc.setQueryData<Tenant>(["tenants", tenant.id], (old) => old && { ...old, logoFileId });
    if (own) void refreshMe();
  };
  const settled = () => {
    saving.current = false;
  };
  const upload = useMutation({
    mutationFn: (file: File) => {
      const body = new FormData();
      body.set("file", file);
      return api<Tenant>("PUT", `/tenants/${tenant.id}/logo`, body);
    },
    onSuccess: (t) => done(t.logoFileId, "Logo uploaded"),
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Could not upload the logo"),
    onSettled: settled,
  });
  const remove = useMutation({
    mutationFn: () => api("DELETE", `/tenants/${tenant.id}/logo`),
    onSuccess: () => {
      setRemoving(false);
      done(null, "Logo removed; the Nexus logo shows instead");
    },
    onSettled: settled,
  });
  const busy = upload.isPending || remove.isPending;

  return (
    <Card>
      <CardContent className="space-y-4">
        <div>
          <h2 className="font-semibold">Logo</h2>
          <p className="text-sm text-muted-foreground">Shown at the top of the sidebar for everyone in this tenant. PNG or JPEG, up to 2 MB; a wide logo with little empty space works best.</p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          {/* How the sidebar shows it: on the logo surface over the dark sidebar, never recoloured. */}
          <div className="flex h-16 w-56 items-center rounded-lg bg-sidebar px-4">
            {url ? (
              <span className="inline-flex h-7 rounded-md bg-logo-surface px-2 py-1">
                {/* eslint-disable-next-line @next/next/no-img-element -- blob URL of a private file */}
                <img src={url} alt={`${tenant.name} logo`} className="h-full max-w-40 object-contain" />
              </span>
            ) : (
              <span className="text-sm text-sidebar-foreground/60">No logo: Nexus shows</span>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              ref={input}
              type="file"
              accept="image/png,image/jpeg"
              className="hidden"
              aria-label="Logo file"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file || saving.current) return;
                if (file.size > LOGO_MAX_BYTES) return void toast.error("The logo is larger than 2 MB");
                saving.current = true;
                upload.mutate(file);
              }}
            />
            <Button ref={uploadButton} type="button" variant="outline" disabled={busy} onClick={() => input.current?.click()}>
              <ImageUp /> {tenant.logoFileId ? "Replace logo" : "Upload logo"}
            </Button>
            {tenant.logoFileId && (
              <Button
                ref={removeButton}
                type="button"
                variant="ghost"
                className="text-destructive hover:text-destructive"
                disabled={busy}
                onClick={() => {
                  remove.reset();
                  setRemoving(true);
                }}
              >
                <Trash2 /> Remove
              </Button>
            )}
          </div>
        </div>
      </CardContent>
      <AlertDialog open={removing} onOpenChange={(open) => !open && !remove.isPending && setRemoving(false)}>
        <AlertDialogContent
          onCloseAutoFocus={(event) => {
            // Back to Remove, or to Upload logo once the logo (and its Remove button) is gone.
            event.preventDefault();
            (removeButton.current?.isConnected ? removeButton.current : uploadButton.current)?.focus();
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>Remove the logo?</AlertDialogTitle>
            <AlertDialogDescription>Everyone in {tenant.name} sees the Nexus logo instead. Upload it again to bring it back.</AlertDialogDescription>
          </AlertDialogHeader>
          {remove.isError && (
            <Alert variant="destructive">
              <AlertDescription>{remove.error instanceof ApiError ? remove.error.message : "Could not remove the logo."}</AlertDescription>
            </Alert>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>Cancel</AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              disabled={remove.isPending}
              onClick={() => {
                if (saving.current) return;
                saving.current = true;
                remove.mutate();
              }}
            >
              {remove.isPending ? "Removing…" : "Remove logo"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
