"use client";

import { Building2, ChevronsUpDown, KeyRound, LogOut } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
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
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarSeparator,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { api } from "@/lib/api";
import { visibleNav, type NavItem } from "@/lib/nav";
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

function NavLinks({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <SidebarMenu>
      {items.map((item) => (
        <SidebarMenuItem key={item.href}>
          <SidebarMenuButton asChild isActive={pathname === item.href || pathname.startsWith(`${item.href}/`)} tooltip={item.label} size="lg" className="h-10">
            <Link href={item.href}>
              <item.icon className="size-5" />
              <span>{item.label}</span>
            </Link>
          </SidebarMenuButton>
        </SidebarMenuItem>
      ))}
    </SidebarMenu>
  );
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
        <SidebarMenuButton className="h-10 border border-sidebar-border" tooltip="Tenant">
          <Building2 className="size-4" />
          <span className="truncate">{current?.name ?? "All tenants"}</span>
          <ChevronsUpDown className="ml-auto size-4" />
        </SidebarMenuButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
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
  const router = useRouter();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <SidebarMenuButton size="lg" className="h-14">
          <Avatar className="size-8">
            <AvatarFallback className="bg-sidebar-accent text-xs text-sidebar-accent-foreground">{initials(me.firstName, me.lastName)}</AvatarFallback>
          </Avatar>
          <span className="grid flex-1 text-left leading-tight">
            <span className="truncate font-medium text-sidebar-accent-foreground">
              {me.firstName} {me.lastName}
            </span>
            <span className="truncate text-xs">{ROLE_LABEL[me.role]}</span>
          </span>
          <ChevronsUpDown className="ml-auto size-4" />
        </SidebarMenuButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-56">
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

/** Dark sidebar (DESIGN-SYSTEM § 5.1): logo, primary modules, settings, user. Collapses to an icon rail; a drawer on small screens. */
export function AppSidebar() {
  const me = useMe();
  const { main, footer } = visibleNav(me);
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="gap-3 px-3 pt-5">
        <div className="flex items-center justify-between group-data-[collapsible=icon]:justify-center">
          {/* The tenant logo needs an authenticated download route (WEB-UI § 6); until then the Nexus logo and the tenant name. */}
          {/* eslint-disable-next-line @next/next/no-img-element -- static SVG */}
          <img src="/brand/nexus-one-line-light.svg" alt="Nexus" className="h-7 w-auto group-data-[collapsible=icon]:hidden" />
          <SidebarTrigger className="text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground" />
        </div>
        {me.tenant && <p className="truncate px-1 text-xs text-sidebar-foreground/70 group-data-[collapsible=icon]:hidden">{me.tenant.name}</p>}
        {me.role === "SUPER_ADMIN" && (
          <SidebarMenu>
            <SidebarMenuItem>
              <TenantSwitcher />
            </SidebarMenuItem>
          </SidebarMenu>
        )}
      </SidebarHeader>
      <SidebarContent className="px-1">
        <SidebarGroup>
          <SidebarGroupContent>
            <NavLinks items={main} />
          </SidebarGroupContent>
        </SidebarGroup>
        {footer.length > 0 && (
          <>
            <SidebarSeparator />
            <SidebarGroup>
              <SidebarGroupContent>
                <NavLinks items={footer} />
              </SidebarGroupContent>
            </SidebarGroup>
          </>
        )}
      </SidebarContent>
      <SidebarFooter className="pb-4">
        <SidebarMenu>
          <SidebarMenuItem>
            <UserMenu />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
