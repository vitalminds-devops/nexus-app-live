"use client";

import { Building2, ChevronsUpDown, KeyRound, LogOut } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Credit } from "@/components/credit";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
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
import { api } from "@/lib/api";
import { visibleNav, type NavSection } from "@/lib/nav";
import { useMe, useSession } from "@/lib/session";

const ROLE_LABEL: Record<string, string> = {
  SUPER_ADMIN: "Super Administrator",
  ADMIN: "Administrator",
  SALES_SUPPORT: "Sales Support",
  SALES_AGENT: "Sales Agent",
  DISPATCH: "Dispatch",
  BC_OFFICER: "BC Officer",
  TECHNICIAN: "Technician",
  INVENTORY_STAFF: "Inventory Staff",
  VIEWER: "Viewer",
};

export const initials = (first: string, last: string) => `${first[0] ?? ""}${last[0] ?? ""}`.toUpperCase();

// 40 px rows (DESIGN-SYSTEM § 4); in the 64 px icon rail every button becomes a centred 40 px square.
const ROW = "h-10 gap-3 text-sm group-data-[collapsible=icon]:size-10! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0!";
// Labels are hidden outright in the rail, not just clipped (the clipped first letters were the bug).
const LABEL = "truncate group-data-[collapsible=icon]:hidden";

function NavSections({ sections }: { sections: NavSection[] }) {
  const pathname = usePathname();
  const { isMobile, setOpenMobile } = useSidebar();
  return sections.map((section) => (
    <SidebarGroup key={section.label} className="py-1">
      <SidebarGroupLabel className="text-[11px] font-semibold tracking-wider text-sidebar-foreground/50 uppercase">{section.label}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu className="gap-0.5">
          {section.items.map((item) => (
            <SidebarMenuItem key={item.href}>
              <SidebarMenuButton
                asChild
                isActive={pathname === item.href || pathname.startsWith(`${item.href}/`)}
                tooltip={item.label}
                className={`${ROW} [&_svg]:size-5`}
              >
                {/* The phone drawer closes on navigation; the desktop sidebar stays as it is. */}
                <Link href={item.href} onClick={() => isMobile && setOpenMobile(false)}>
                  <item.icon aria-hidden />
                  <span className={LABEL}>{item.label}</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  ));
}

/** SUPER_ADMIN has no tenant (0004) and picks one; screens send it as tenantId. */
function TenantSwitcher() {
  const { tenantId, setTenantId } = useSession();
  const [tenants, setTenants] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    api<{ id: string; name: string }[]>("GET", "/tenants").then(setTenants, () => setTenants([]));
  }, []);
  const current = tenants.find((t) => t.id === tenantId);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <SidebarMenuButton tooltip={current?.name ?? "Choose a tenant"} className={`${ROW} border border-sidebar-border group-data-[collapsible=icon]:border-0`}>
          <Building2 aria-hidden />
          <span className={`${LABEL} flex-1`}>{current?.name ?? "Choose a tenant"}</span>
          <ChevronsUpDown className="group-data-[collapsible=icon]:hidden" aria-hidden />
        </SidebarMenuButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="right" align="start" className="w-56">
        <DropdownMenuLabel>Act on tenant</DropdownMenuLabel>
        {tenants.map((t) => (
          <DropdownMenuItem key={t.id} onSelect={() => setTenantId(t.id)}>
            {t.name}
          </DropdownMenuItem>
        ))}
        {tenants.length === 0 && <DropdownMenuItem disabled>No tenants yet</DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function UserMenu() {
  const me = useMe();
  const { logout } = useSession();
  const { isMobile } = useSidebar();
  const router = useRouter();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <SidebarMenuButton
          tooltip={`${me.firstName} ${me.lastName}`}
          className="h-14 gap-3 group-data-[collapsible=icon]:size-10! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0!"
        >
          <Avatar className="size-8">
            <AvatarFallback className="bg-sidebar-accent text-xs text-sidebar-accent-foreground">{initials(me.firstName, me.lastName)}</AvatarFallback>
          </Avatar>
          <span className="grid flex-1 text-left leading-tight group-data-[collapsible=icon]:hidden">
            <span className="truncate font-medium text-sidebar-accent-foreground">
              {me.firstName} {me.lastName}
            </span>
            <span className="truncate text-xs">{ROLE_LABEL[me.role]}</span>
          </span>
          <ChevronsUpDown className="size-4 group-data-[collapsible=icon]:hidden" aria-hidden />
        </SidebarMenuButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent side={isMobile ? "top" : "right"} align="end" className="w-56">
        <DropdownMenuLabel className="font-normal">
          <div className="font-medium">
            {me.firstName} {me.lastName}
          </div>
          <div className="text-xs text-muted-foreground">{me.email ?? me.username}</div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => router.push("/change-password")}>
          <KeyRound /> Change password
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={async () => {
            await logout();
            router.replace("/login");
          }}
        >
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * Dark sidebar (DESIGN-SYSTEM § 5.1): logo, sectioned modules, user. On desktop it collapses to a 64 px icon rail
 * (button or Ctrl/⌘+B, remembered in a cookie); on phones it is a drawer opened from the top bar.
 */
export function AppSidebar() {
  const me = useMe();
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="gap-3 px-3 pt-5 pb-2">
        <div className="flex h-10 items-center justify-between group-data-[collapsible=icon]:justify-center">
          {/* The tenant logo needs an authenticated download route (WEB-UI § 6); until then the Nexus logo and the tenant name. */}
          {/* eslint-disable-next-line @next/next/no-img-element -- static SVG */}
          <img src="/brand/nexus-one-line-light.svg" alt="Nexus" className="h-7 w-auto group-data-[collapsible=icon]:hidden" />
          <SidebarTrigger
            aria-label="Collapse or expand the sidebar"
            className="size-9 text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground max-md:hidden"
          />
        </div>
        {me.tenant && <p className="truncate px-1 text-xs text-sidebar-foreground/60 group-data-[collapsible=icon]:hidden">{me.tenant.name}</p>}
        {me.role === "SUPER_ADMIN" && (
          <SidebarMenu>
            <SidebarMenuItem>
              <TenantSwitcher />
            </SidebarMenuItem>
          </SidebarMenu>
        )}
      </SidebarHeader>
      <SidebarContent className="gap-1 px-1">
        <NavSections sections={visibleNav(me)} />
      </SidebarContent>
      <SidebarFooter className="border-t border-sidebar-border p-3">
        <SidebarMenu>
          <SidebarMenuItem>
            <UserMenu />
          </SidebarMenuItem>
        </SidebarMenu>
        <Credit className="px-1 pt-1 text-sidebar-foreground/50 group-data-[collapsible=icon]:hidden" />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
