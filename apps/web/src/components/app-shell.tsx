"use client";

import { PanelLeftIcon, WifiOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, type CSSProperties, type ReactNode } from "react";
import { AppSidebar, PlatformTenantScope } from "@/components/app-sidebar";
import { TenantBrand } from "@/components/tenant-logo";
import { ThemeMenu } from "@/components/theme-menu";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { SidebarInset, SidebarProvider, useSidebar } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { STAFF_DRAWER_QUERY } from "@/hooks/use-mobile";
import { userKeyOf } from "@/lib/offline/db";
import { useSarSync } from "@/lib/offline/use-sar-sync";
import { useMe, useSession } from "@/lib/session";

function DesktopSidebar() {
  return useSidebar().isMobile ? null : <AppSidebar />;
}

function ShellHeader() {
  const { isMobile, openMobile, setOpenMobile, state } = useSidebar();
  const me = useMe();

  useEffect(() => {
    if (!isMobile && openMobile) setOpenMobile(false);
  }, [isMobile, openMobile, setOpenMobile]);

  return (
    <>
      <Sheet open={isMobile && openMobile} onOpenChange={setOpenMobile}>
        <header className="sticky top-0 z-20 flex h-14 min-w-0 items-center gap-2 border-b bg-background px-3 min-[1024px]:hidden">
          <SheetTrigger asChild>
            <Button id="staff-drawer-trigger" aria-label="Open menu" className="size-11 shrink-0" size="icon" variant="ghost">
              <PanelLeftIcon aria-hidden />
            </Button>
          </SheetTrigger>
          <TenantBrand className="h-6 w-auto max-w-24 shrink-0 [--tenant-logo-width:5rem]!" />
          {me.role === "SUPER_ADMIN" && <PlatformTenantScope className="ml-auto min-w-0" />}
          {me.tenant && <span className="ml-auto min-w-0 truncate text-xs text-muted-foreground">{me.tenant.name}</span>}
          <ThemeMenu className={me.tenant || me.role === "SUPER_ADMIN" ? "shrink-0" : "ml-auto shrink-0"} />
        </header>
        <SheetContent
          side="left"
          showCloseButton={false}
          className="w-72 max-w-[calc(100%_-_2rem)] gap-0 border-sidebar-border bg-sidebar p-0 text-sidebar-foreground motion-reduce:animate-none! motion-reduce:transition-none"
          onCloseAutoFocus={(event) => {
            if (!window.matchMedia(STAFF_DRAWER_QUERY).matches) {
              event.preventDefault();
              document.getElementById("staff-sidebar-toggle")?.focus();
            }
          }}
        >
          <SheetHeader className="sr-only">
            <SheetTitle>Navigation</SheetTitle>
            <SheetDescription>Choose a page or manage your account.</SheetDescription>
          </SheetHeader>
          <AppSidebar mobile />
        </SheetContent>
      </Sheet>
      {me.role === "SUPER_ADMIN" && state === "collapsed" && (
        <header className="hidden border-b bg-background px-6 py-3 min-[1024px]:block">
          <PlatformTenantScope />
        </header>
      )}
    </>
  );
}

/** The one Nexus page a technician can open without signal, from the profile saved on the phone (0013 § 20). */
const OFFLINE_PAGE = "/today";

/**
 * Signed-in area. The guard is for navigation only: the API rejects every call without a valid token anyway.
 * A user who still has to change their password goes there first (0005).
 */
export function AppShell({ children }: { children: ReactNode }) {
  const { session, logout, logoutStatus, restore } = useSession();
  const router = useRouter();
  const offline = session.status === "offline";
  // The offline state only exists in the browser, so the path is read there (usePathname would stop the catch-all
  // page from pre-rendering). Offline, nothing navigates: other pages aren't on the phone.
  const onOfflinePage = offline && typeof window !== "undefined" && window.location.pathname === OFFLINE_PAGE;
  const signedIn = session.status === "authenticated" && session.me.role === "TECHNICIAN";
  useSarSync(signedIn ? userKeyOf(session.me.id, session.me.tenantId) : null);

  useEffect(() => {
    if (session.status === "anonymous" || (session.status === "offline" && window.location.pathname !== OFFLINE_PAGE)) router.replace("/login");
    if (session.status === "authenticated" && session.me.mustChangePassword) router.replace("/change-password");
  }, [session, router]);

  // Opened without signal: try the refresh cookie again as soon as the phone is back online.
  useEffect(() => {
    if (!offline) return;
    const retry = () => void restore();
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [offline, restore]);

  if (!(session.status === "authenticated" || onOfflinePage) || session.me.mustChangePassword) {
    return (
      <div className="flex min-h-screen">
        <div className="hidden w-64 shrink-0 bg-sidebar min-[1024px]:block" />
        <div className="min-w-0 flex-1 space-y-4 p-4 sm:p-8">
          <Skeleton className="h-9 w-full max-w-64" />
          <Skeleton className="h-5 w-full max-w-96" />
          <Skeleton className="h-64 w-full" />
        </div>
      </div>
    );
  }

  // Tenant colour replaces --primary (DESIGN-SYSTEM § 2.4); its contrast is checked when it is saved.
  const brand = session.me.tenant?.primaryColor;
  const style = {
    "--sidebar-width-icon": "4rem",
    ...(brand && { "--primary": brand, "--primary-foreground": "var(--tenant-primary-foreground)" }),
  } as CSSProperties;
  return (
    <SidebarProvider style={style} data-tenant-brand={brand ? "" : undefined} className="[&>[data-slot=sidebar]]:block">
      <DesktopSidebar />
      <SidebarInset className="min-w-0 bg-canvas">
        <ShellHeader />
        <div className="min-w-0 flex-1 px-4 py-6 sm:px-6 md:py-8 lg:px-8">
          {offline && (
            <p role="status" className="mb-4 flex items-center gap-2 rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
              <WifiOff className="size-4 shrink-0" aria-hidden />
              Offline. Showing what this phone saved; signed SARs are sent when you have signal.
            </p>
          )}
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
