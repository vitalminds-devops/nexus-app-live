"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { useTenantForm } from "@/components/tenant-form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { api, ApiError } from "@/lib/api";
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
  if (tenant.isPending) return <Skeleton className="h-96 w-full" />;
  if (!tenant.data) return <Card className="py-16 text-center text-muted-foreground">Could not load the tenant.</Card>;
  // Keyed by version so the uncontrolled fields reset to what was saved.
  return <TenantSettingsForm key={`${tenant.data.id}:${tenant.data.updatedAt}`} tenant={tenant.data} own={tenant.data.id === me.tenantId} />;
}

function TenantSettingsForm({ tenant, own }: { tenant: Tenant; own: boolean }) {
  const qc = useQueryClient();
  const { refreshMe } = useSession();
  const [error, setError] = useState<string | null>(null);
  const form = useTenantForm(tenant);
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
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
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
            <span className="text-xs text-muted-foreground">Slug: {tenant.slug}. Logo upload comes with the tenant logo endpoint.</span>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
