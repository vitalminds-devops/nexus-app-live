import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";

// The session lives in the browser, so the server only ever renders the shell's skeleton, never these pages:
// there is nothing for instant-navigation validation to check. A Client Component cannot export this, hence the wrapper.
export const instant = false;

export default function AppLayout({ children }: { children: ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
