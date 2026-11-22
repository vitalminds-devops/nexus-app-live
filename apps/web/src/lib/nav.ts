import { permissionScope, type Module, type Role } from "@nexus/shared";
import {
  Building2,
  CalendarCheck,
  FileSpreadsheet,
  Headset,
  LayoutDashboard,
  type LucideIcon,
  Package,
  Settings,
  ShoppingBag,
  Truck,
  Users,
  Wallet,
  WifiOff,
  Wrench,
} from "lucide-react";
import type { Me } from "./session";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  module: Module;
  /** Which UI step builds the screen (docs/plan/WEB-UI.md § 4). */
  step: string;
  /** Needs `all` scope: e.g. Tenants, where ADMIN's own-scope read is their tenant settings, not the list. */
  allScope?: boolean;
}

export const NAV: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, module: "REPORTS", step: "UI-8" },
  { href: "/sales", label: "Sales", icon: ShoppingBag, module: "SALES", step: "UI-2" },
  { href: "/customers", label: "Customers", icon: Users, module: "JOB_ORDERS", step: "UI-2" },
  { href: "/job-orders", label: "Job orders", icon: Wrench, module: "JOB_ORDERS", step: "UI-3" },
  { href: "/dispatch", label: "Dispatch", icon: Truck, module: "DISPATCH", step: "UI-3" },
  { href: "/warehouse", label: "Warehouse", icon: Package, module: "WAREHOUSE", step: "UI-4" },
  { href: "/business-center", label: "Business center", icon: Headset, module: "BUSINESS_CENTER", step: "UI-5" },
  { href: "/outages", label: "Outages", icon: WifiOff, module: "NETWORK", step: "UI-5" },
  { href: "/collections", label: "Collections", icon: Wallet, module: "COLLECTIONS", step: "UI-6" },
  { href: "/reports", label: "Reports", icon: FileSpreadsheet, module: "REPORTS", step: "UI-8" },
];

export const NAV_FOOTER: NavItem[] = [
  { href: "/settings", label: "Settings", icon: Settings, module: "SETTINGS", step: "UI-7" },
  { href: "/tenants", label: "Tenants", icon: Building2, module: "TENANTS", step: "UI-7", allScope: true },
];

/** Technicians get the field layout only (WEB-UI § 3, QUI-3). */
const FIELD_NAV: NavItem[] = [{ href: "/today", label: "Today", icon: CalendarCheck, module: "TECHNICIAN_PORTAL", step: "UI-3" }];

const LANDING: Record<Role, string> = {
  SUPER_ADMIN: "/dashboard",
  ADMIN: "/dashboard",
  VIEWER: "/dashboard",
  SALES_SUPPORT: "/sales",
  SALES_AGENT: "/sales",
  DISPATCH: "/dispatch",
  BC_OFFICER: "/business-center",
  INVENTORY_STAFF: "/warehouse",
  TECHNICIAN: "/today",
};

/** The 0003 matrix, narrowed by the tenant's restrictions: the same rule the API guard applies. */
export function canRead(me: Me, item: NavItem) {
  const scope = permissionScope(me.role, item.module, "R");
  if (!scope || me.restrictedModules.includes(item.module)) return false;
  return !item.allScope || scope === "all";
}

export function visibleNav(me: Me) {
  if (me.role === "TECHNICIAN") return { main: FIELD_NAV.filter((i) => canRead(me, i)), footer: [] };
  return { main: NAV.filter((i) => canRead(me, i)), footer: NAV_FOOTER.filter((i) => canRead(me, i)) };
}

/** Landing page by role (Inventory P2-2), falling back to the first screen the role can open. */
export function landing(me: Me): string {
  const { main, footer } = visibleNav(me);
  const items = [...main, ...footer];
  return items.find((i) => i.href === LANDING[me.role])?.href ?? items[0]?.href ?? "/no-access";
}

export function navItem(pathname: string): NavItem | undefined {
  return [...NAV, ...NAV_FOOTER, ...FIELD_NAV].find((i) => pathname === i.href || pathname.startsWith(`${i.href}/`));
}
