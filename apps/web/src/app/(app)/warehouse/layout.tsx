import type { ReactNode } from "react";
import { WarehouseShell } from "@/components/warehouse/warehouse-shell";

// The signed-in area renders only in the browser (0005: the access token lives in memory), so the server can't
// prerender this segment and instant-navigation validation would always flag it. `instant` must live in a Server Component.
export const instant = false;

export default function WarehouseLayout({ children }: { children: ReactNode }) {
  return <WarehouseShell>{children}</WarehouseShell>;
}
