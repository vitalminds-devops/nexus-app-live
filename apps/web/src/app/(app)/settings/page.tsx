"use client";

import { UserCog } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { UsersPanel } from "@/components/users-panel";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";

// Same underline tabs as the pipeline and dispatch pages.
const tabClass =
  "h-11 flex-none gap-2 rounded-none px-3 text-muted-foreground data-active:text-foreground group-data-horizontal/tabs:after:bottom-[-1px]";

/**
 * Settings (UI-7). Users first; reference data, role restrictions and tenant branding join as tabs when built.
 * Each tab shows only for roles the matrix lets manage it (Sales Support reaches Settings for reference data).
 */
export default function SettingsPage() {
  const me = useMe();
  const users = can(me, "USERS", "C");

  return (
    <>
      <PageHeader title="Settings" description="Who can sign in to this tenant, and with which role." />
      {users ? (
        <Tabs defaultValue="users" className="gap-6">
          <div className="overflow-x-auto border-b">
            <TabsList variant="line" aria-label="Settings sections" className="h-11 gap-0 p-0">
              <TabsTrigger value="users" className={tabClass}>
                <UserCog aria-hidden /> Users
              </TabsTrigger>
            </TabsList>
          </div>
          <TabsContent value="users">
            <UsersPanel />
          </TabsContent>
        </Tabs>
      ) : (
        <Card className="py-16 text-center text-muted-foreground">Reference data settings are built in a later step of the web UI plan (UI-7).</Card>
      )}
    </>
  );
}
