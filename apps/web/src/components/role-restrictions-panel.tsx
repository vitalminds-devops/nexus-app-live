"use client";

import { MODULE_LABEL, MODULES, permissionScope, ROLE_LABEL, ROLES, UNRESTRICTABLE_ROLES, type Action, type Module, type Role } from "@nexus/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { LoadError } from "@/components/warehouse/list-parts";
import { api, ApiError } from "@/lib/api";
import { activeTabPanel } from "@/lib/focus";
import { qs } from "@/lib/format";
import { useSession } from "@/lib/session";

interface Restriction {
  role: Role;
  module: Module;
}

const ROLES_SHOWN = ROLES.filter((r) => !UNRESTRICTABLE_ROLES.includes(r));
const ACTIONS: [Action, string][] = [
  ["R", "read"],
  ["C", "create"],
  ["U", "update"],
  ["A", "approve"],
];

/** What the 0003 matrix gives a role on a module, e.g. "Read, create, update (own)". Empty = nothing to switch off. */
function access(role: Role, module: Module) {
  const parts = ACTIONS.flatMap(([a, word]) => {
    const scope = permissionScope(role, module, a);
    return scope ? [`${word}${scope === "own" ? " (own)" : ""}`] : [];
  });
  const text = parts.join(", ");
  return text && text[0].toUpperCase() + text.slice(1);
}

/**
 * Settings → Role access (UI-7, 0003 Q0003-3): switch a module off for a role in this tenant. Narrow only: a role's
 * modules come from the matrix, and only those can be switched; Administrators can't be restricted.
 */
export function RoleRestrictionsPanel() {
  const { tenantId } = useSession();
  const qc = useQueryClient();
  const [role, setRole] = useState<Role>(ROLES_SHOWN[0]);
  const key = ["role-restrictions", tenantId];
  const list = useQuery({ queryKey: key, queryFn: () => api<Restriction[]>("GET", `/role-restrictions${qs({ tenantId })}`), enabled: !!tenantId });
  const set = useMutation({
    mutationFn: (body: Restriction & { restricted: boolean }) => api("PUT", "/role-restrictions", { ...body, tenantId }),
    onSuccess: (_, v) => {
      toast.success(`${MODULE_LABEL[v.module]} ${v.restricted ? "switched off" : "switched back on"} for ${ROLE_LABEL[v.role]}`);
      void qc.invalidateQueries({ queryKey: key });
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Could not change the access"),
  });

  if (!tenantId) return <Card className="py-16 text-center text-muted-foreground">Pick a tenant in the sidebar to manage its role access.</Card>;
  if (list.isError) return <LoadError error={list.error} onRetry={() => void list.refetch()} focusAfter={activeTabPanel} />;

  const off = (r: Role, m: Module) => !!list.data?.some((x) => x.role === r && x.module === m);
  const offCount = (r: Role) => list.data?.filter((x) => x.role === r).length ?? 0;
  const modules = MODULES.filter((m) => access(role, m));

  return (
    <div className="flex flex-col gap-6 lg:flex-row">
      <nav aria-label="Roles" className="lg:w-60 lg:shrink-0">
        <ul className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:gap-1 lg:overflow-visible">
          {ROLES_SHOWN.map((r) => (
            <li key={r} className="shrink-0">
              <button
                type="button"
                aria-current={r === role ? "true" : undefined}
                onClick={() => setRole(r)}
                className="flex h-10 w-full items-center justify-between gap-3 rounded-lg px-3 text-left text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none aria-current:bg-muted aria-current:text-foreground"
              >
                {ROLE_LABEL[r]}
                {offCount(r) > 0 && <span className="text-xs font-normal text-muted-foreground">{offCount(r)} off</span>}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <Card className="min-w-0 flex-1 p-0">
        <CardContent className="p-0">
          <div className="border-b px-5 py-4">
            <h2 className="font-semibold">{ROLE_LABEL[role]}</h2>
            <p className="text-sm text-muted-foreground">
              Switch a module off to take it away from every {ROLE_LABEL[role]} in this tenant. It applies at their next request. Modules the role never has are not listed.
            </p>
          </div>
          {!list.data ? (
            <Skeleton className="m-5 h-64" />
          ) : (
            <ul className="divide-y">
              {modules.map((m) => {
                const on = !off(role, m);
                const pending = set.isPending && set.variables.role === role && set.variables.module === m;
                const id = `restriction-${role}-${m}`;
                return (
                  <li key={m} className="flex items-center justify-between gap-4 px-5 py-3">
                    <label htmlFor={id} className="min-w-0 cursor-pointer">
                      <span className="block text-sm font-medium">{MODULE_LABEL[m]}</span>
                      <span className="block text-xs text-muted-foreground">{on ? access(role, m) : "Switched off"}</span>
                    </label>
                    <Switch id={id} checked={on} disabled={pending} onCheckedChange={(v) => set.mutate({ role, module: m, restricted: !v })} />
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
