"use client";

import { useQuery } from "@tanstack/react-query";
import { Building2, ChevronsUpDown, KeyRound, LogOut, XIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback } from "react";
import { Credit } from "@/components/credit";
import { useGuardedSignOut } from "@/components/sign-out-guard";
import { TenantBrand } from "@/components/tenant-logo";
import { ThemeMenu } from "@/components/theme-menu";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { SheetClose } from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { ROLE_LABEL } from "@nexus/shared";
import { STAFF_DRAWER_QUERY } from "@/hooks/use-mobile";
import { api } from "@/lib/api";
import { visibleNav, type NavSection } from "@/lib/nav";
import { useMe, useSession } from "@/lib/session";
import type { Tenant } from "@/lib/types";

export const initials = (first: string, last: string) => `${first[0] ?? ""}${last[0] ?? ""}`.toUpperCase();

// 40 px rows (DESIGN-SYSTEM § 4); in the 64 px icon rail every button becomes a centred 40 px square.
const ROW = "h-10 gap-3 text-sm group-data-[collapsible=icon]:size-10! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0!";
// Labels are hidden outright in the rail, not just clipped (the clipped first letters were the bug).
const LABEL = "truncate group-data-[collapsible=icon]:hidden";

function NavSections({ sections }: { sections: NavSection[] }) {
  const pathname = usePathname();
  const { isMobile, setOpenMobile, state } = useSidebar();
  return sections.map((section) => (
    <SidebarGroup key={section.label} className="py-1">
      <SidebarGroupLabel className="text-[11px] font-semibold tracking-wider text-sidebar-muted-foreground uppercase group-data-[collapsible=icon]:hidden">{section.label}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu className="gap-0.5">
          {section.items.map((item) => {
            const current = pathname === item.href;
            const active = current || pathname.startsWith(`${item.href}/`);
            return (
              <SidebarMenuItem key={item.href}>
                <SidebarMenuButton
                  asChild
                  isActive={active}
                  tooltip={!isMobile && state === "collapsed" ? item.label : undefined}
                  className={`${ROW} [&_svg]:size-5`}
                >
                  <Link
                    href={item.href}
                    aria-label={item.label}
                    aria-current={active ? (current ? "page" : "location") : undefined}
                    onNavigate={isMobile ? () => setOpenMobile(false) : undefined}
                  >
                    <item.icon aria-hidden />
                    <span className={LABEL}>{item.label}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  ));
}

function useTenantChoices() {
  // Share the Tenants page query so edits are reflected in both the selector and the scope label.
  return useQuery({ queryKey: ["tenants"], queryFn: () => api<Tenant[]>("GET", "/tenants") });
}

export function PlatformTenantScope({ className }: { className?: string }) {
  const { tenantId } = useSession();
  const { data, isPending } = useTenantChoices();
  const tenant = data?.find(({ id }) => id === tenantId);
  const scope = tenant?.name ?? (tenantId ? (isPending ? "Loading tenant" : "Tenant unavailable") : "Platform scope");
  return (
    <p role="status" title={tenantId ? `Selected tenant: ${scope}` : scope} className={`text-xs font-medium text-foreground ${className ?? ""}`}>
      {/* Visible on its own line, so the name keeps its width and is not read as a filter on platform-wide pages. */}
      {tenantId && <span className="block font-normal text-muted-foreground">Selected tenant: </span>}
      <span className="block truncate">{scope}</span>
    </p>
  );
}

/** SUPER_ADMIN has no tenant (0004) and picks one; screens send it as tenantId. */
function TenantSwitcher() {
  const { tenantId, setTenantId } = useSession();
  const { isMobile, state } = useSidebar();
  const { data: tenants = [], isPending, isError } = useTenantChoices();
  const current = tenants.find((t) => t.id === tenantId);
  const label = current?.name ?? (tenantId ? (isPending ? "Loading tenant" : "Tenant unavailable") : "Choose a tenant");
  return (
    // Stays modal, unlike the other menus (DESIGN-SYSTEM § 6 Data table): non-modal, switching tenant on Reports hung the page.
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <SidebarMenuButton aria-label={label} aria-describedby="tenant-switcher-description" tooltip={!isMobile && state === "collapsed" ? label : undefined} className={`${ROW} border border-sidebar-border group-data-[collapsible=icon]:border-0`}>
          <Building2 aria-hidden />
          <span className={`${LABEL} flex-1`}>{label}</span>
          <ChevronsUpDown className="group-data-[collapsible=icon]:hidden" aria-hidden />
        </SidebarMenuButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent side={isMobile ? "bottom" : "right"} align="start" className="w-56">
        <DropdownMenuLabel>Act on tenant</DropdownMenuLabel>
        {tenants.map((t) => (
          <DropdownMenuItem key={t.id} className="wrap-anywhere" onSelect={() => setTenantId(t.id)}>
            {t.name}
          </DropdownMenuItem>
        ))}
        {tenants.length === 0 && (
          <DropdownMenuItem disabled>
            {isPending ? "Loading tenants" : isError ? "Could not load tenants" : "No tenants yet"}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function UserMenu() {
  const me = useMe();
  const { logoutStatus } = useSession();
  const signOut = useGuardedSignOut();
  const { isMobile, setOpenMobile, state } = useSidebar();
  const router = useRouter();
  return (
    <>
    {signOut.dialog}
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <SidebarMenuButton
          tooltip={!isMobile && state === "collapsed" ? `${me.firstName} ${me.lastName}` : undefined}
          className="h-14 gap-3 group-data-[collapsible=icon]:size-10! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0!"
        >
          <Avatar aria-hidden="true" className="size-8">
            <AvatarFallback className="bg-sidebar-accent text-xs text-sidebar-accent-foreground">{initials(me.firstName, me.lastName)}</AvatarFallback>
          </Avatar>
          <span className="grid min-w-0 flex-1 text-left leading-tight group-data-[collapsible=icon]:sr-only">
            <span className="truncate font-medium text-sidebar-accent-foreground">
              {me.firstName} {me.lastName}
            </span>
            <span className="truncate text-xs">{ROLE_LABEL[me.role]}</span>
          </span>
          <ChevronsUpDown className="size-4 group-data-[collapsible=icon]:hidden" aria-hidden />
        </SidebarMenuButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side={isMobile ? "top" : "right"}
        align="end"
        className="w-56"
        // Sign out may open a prompt: focus belongs to it, not back on this menu's button.
        onCloseAutoFocus={(event) => signOut.prompting() && event.preventDefault()}
      >
        <DropdownMenuLabel className="wrap-anywhere font-normal">
          <div className="font-medium">
            {me.firstName} {me.lastName}
          </div>
          <div className="text-xs text-muted-foreground">{me.email ?? me.username}</div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => {
          if (isMobile) setOpenMobile(false);
          router.push("/change-password");
        }}>
          <KeyRound /> Change password
        </DropdownMenuItem>
        <DropdownMenuItem disabled={logoutStatus === "pending"} onSelect={() => void signOut.request()}>
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    </>
  );
}

/**
 * Dark sidebar (DESIGN-SYSTEM § 5.1): logo, sectioned modules, user. On desktop it collapses to a 64 px icon rail
 * (button or Ctrl/⌘+B, remembered in a cookie); on phones it is a drawer opened from the top bar.
 */
export function AppSidebar({ mobile = false }: { mobile?: boolean }) {
  const me = useMe();
  const { open } = useSidebar();
  const desktopRef = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    return () => {
      if (window.matchMedia(STAFF_DRAWER_QUERY).matches && node.contains(document.activeElement)) {
        queueMicrotask(() => document.getElementById("staff-drawer-trigger")?.focus());
      }
    };
  }, []);
  return (
    <Sidebar role={mobile ? undefined : "complementary"} aria-label={mobile ? undefined : "Nexus sidebar"} ref={mobile ? undefined : desktopRef} collapsible={mobile ? "none" : "icon"} className={mobile ? "w-full" : "flex"}>
      <SidebarHeader className="gap-3 px-3 pt-5 pb-2">
        <div className="flex h-10 items-center justify-between group-data-[collapsible=icon]:justify-center">
          <TenantBrand dark className="h-7 w-auto group-data-[collapsible=icon]:hidden" />
          {mobile ? (
            <SheetClose asChild>
              <Button aria-label="Close navigation" className="size-11 shrink-0 text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:border-sidebar-ring focus-visible:ring-sidebar-ring/50" variant="ghost" size="icon">
                <XIcon aria-hidden />
              </Button>
            </SheetClose>
          ) : (
            <SidebarTrigger
              id="staff-sidebar-toggle"
              aria-label="Collapse or expand the sidebar"
              aria-expanded={open}
              className="size-9 text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:border-sidebar-ring focus-visible:ring-sidebar-ring/50"
            />
          )}
        </div>
        {me.tenant && <p className="truncate px-1 text-xs text-sidebar-muted-foreground group-data-[collapsible=icon]:hidden">{me.tenant.name}</p>}
        {me.role === "SUPER_ADMIN" && (
          <SidebarMenu>
            <SidebarMenuItem>
              <span id="tenant-switcher-description" className="block px-1 pb-1 text-xs text-sidebar-muted-foreground group-data-[collapsible=icon]:hidden">Selected tenant</span>
              <TenantSwitcher />
            </SidebarMenuItem>
          </SidebarMenu>
        )}
      </SidebarHeader>
      <SidebarContent className="gap-1 px-1 group-data-[collapsible=icon]:overflow-y-auto">
        <nav aria-label="Main navigation"><NavSections sections={visibleNav(me)} /></nav>
      </SidebarContent>
      <SidebarFooter className="border-t border-sidebar-border p-3">
        <SidebarMenu>
          <SidebarMenuItem>
            <UserMenu />
          </SidebarMenuItem>
        </SidebarMenu>
        <div className="flex items-center justify-between gap-1 group-data-[collapsible=icon]:justify-center">
          <Credit className="px-1 pt-1 text-sidebar-muted-foreground group-data-[collapsible=icon]:hidden" />
          {!mobile && <ThemeMenu className="text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:border-sidebar-ring focus-visible:ring-sidebar-ring/50" />}
        </div>
      </SidebarFooter>
      {!mobile && <SidebarRail />}
    </Sidebar>
  );
}
