"use client";

import { useRouter } from "next/navigation";
import { useEffect, type CSSProperties, type ReactNode } from "react";
import { AppSidebar } from "@/components/app-sidebar";
import { TenantBrand } from "@/components/tenant-logo";
import { ThemeMenu } from "@/components/theme-menu";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { useSession } from "@/lib/session";

/**
 * Signed-in area. The guard is for navigation only: the API rejects every call without a valid token anyway.
 * A user who still has to change their password goes there first (0005).
 */
export function AppShell({ children }: { children: ReactNode }) {
  const { session, logout, logoutStatus } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (session.status === "anonymous") router.replace("/login");
    if (session.status === "authenticated" && session.me.mustChangePassword) router.replace("/change-password");
  }, [session, router]);

  if (session.status !== "authenticated" || session.me.mustChangePassword) {
    return (
      <div className="flex min-h-screen">
        <div className="w-64 bg-sidebar" />
        <div className="flex-1 space-y-4 p-8">
          <Skeleton className="h-9 w-64" />
          <Skeleton className="h-5 w-96" />
          <Skeleton className="h-64 w-full" />
        </div>
      </div>
    );
  }

  // Tenant colour replaces --primary (DESIGN-SYSTEM § 2.4); its contrast is checked when it is saved.
  const brand = session.me.tenant?.primaryColor;
  const style = brand ? ({ "--primary": brand, "--primary-foreground": "var(--tenant-primary-foreground)" } as CSSProperties) : undefined;
  return (
    <SidebarProvider style={style}>
      <AppSidebar />
      <SidebarInset className="bg-canvas">
        {/* Phones: the sidebar is a drawer, opened from this sticky bar (same 768 px breakpoint as the sidebar). */}
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b bg-background px-4 md:hidden">
          <SidebarTrigger aria-label="Open menu" className="size-10" />
          <TenantBrand className="h-6 w-auto" />
          {session.me.tenant && <span className="ml-auto truncate text-xs text-muted-foreground">{session.me.tenant.name}</span>}
          <ThemeMenu className={session.me.tenant ? "shrink-0" : "ml-auto shrink-0"} />
        </header>
        <div className="min-w-0 flex-1 px-4 py-6 sm:px-6 md:py-8 lg:px-8">
          {logoutStatus === "failed" && (
            <Alert variant="destructive" className="mb-4">
              <AlertTitle>Sign-out could not be confirmed</AlertTitle>
              <AlertDescription>Your session may still be active. Try signing out again.</AlertDescription>
              <Button className="mt-2 justify-self-start" size="sm" variant="outline" onClick={() => void logout()}>
                Retry sign out
              </Button>
            </Alert>
          )}
          {children}
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
