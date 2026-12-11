"use client";

import { UNRESTRICTABLE_ROLES } from "@nexus/shared";
import { Building2, ListChecks, ShieldCheck, Target, UserCog } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { ReferenceDataPanel } from "@/components/reference-data-panel";
import { ActivationTargetsPanel } from "@/components/reporting/activation-targets";
import { RoleRestrictionsPanel } from "@/components/role-restrictions-panel";
import { TenantSettingsPanel } from "@/components/tenant-settings-panel";
import { UsersPanel } from "@/components/users-panel";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";

// Same underline tabs as the pipeline and dispatch pages.
const tabClass =
  "h-11 flex-none gap-2 rounded-none px-3 text-muted-foreground data-active:text-foreground group-data-horizontal/tabs:after:bottom-[-1px]";

/**
 * Settings (UI-7): users, the tenant itself, role access and reference data.
 * Each tab shows only for roles the matrix lets manage it (Sales Support reaches Settings for reference data).
 */
export default function SettingsPage() {
  const me = useMe();
  const users = can(me, "USERS", "C");
  const tenant = can(me, "TENANTS", "U");
  // The API lets only administrators manage access (role-restrictions.controller.ts), not every role with SETTINGS.
  const access = UNRESTRICTABLE_ROLES.includes(me.role);
  // Every role that reaches Settings reads it; which lists show depends on the module each list belongs to.
  const reference = can(me, "SETTINGS", "R");
  const targets = reference && can(me, "SALES", "R");

  return (
    <>
      <PageHeader title="Settings" description="Who can sign in to this tenant, what each role can open, the lists behind the pickers, and how the tenant looks and works." />
      <Tabs defaultValue={users ? "users" : tenant ? "tenant" : "reference"} className="gap-6">
        <div className="overflow-x-auto border-b">
          <TabsList variant="line" aria-label="Settings sections" className="h-11 gap-0 p-0">
            {users && (
              <TabsTrigger value="users" className={tabClass}>
                <UserCog aria-hidden /> Users
              </TabsTrigger>
            )}
            {tenant && (
              <TabsTrigger value="tenant" className={tabClass}>
                <Building2 aria-hidden /> Tenant
              </TabsTrigger>
            )}
            {access && (
              <TabsTrigger value="access" className={tabClass}>
                <ShieldCheck aria-hidden /> Role access
              </TabsTrigger>
            )}
            {reference && (
              <TabsTrigger value="reference" className={tabClass}>
                <ListChecks aria-hidden /> Reference data
              </TabsTrigger>
            )}
            {targets && (
              <TabsTrigger value="targets" className={tabClass}>
                <Target aria-hidden /> Activation targets
              </TabsTrigger>
            )}
          </TabsList>
        </div>
        {users && (
          <TabsContent value="users">
            <UsersPanel />
          </TabsContent>
        )}
        {tenant && (
          <TabsContent value="tenant">
            <TenantSettingsPanel />
          </TabsContent>
        )}
        {access && (
          <TabsContent value="access">
            <RoleRestrictionsPanel />
          </TabsContent>
        )}
        {reference && (
          <TabsContent value="reference">
            <ReferenceDataPanel />
          </TabsContent>
        )}
        {targets && (
          <TabsContent value="targets">
            <ActivationTargetsPanel />
          </TabsContent>
        )}
      </Tabs>
    </>
  );
}
