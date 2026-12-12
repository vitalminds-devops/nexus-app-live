"use client";

import { redirect } from "next/navigation";
import { AppRecovery } from "@/components/app-recovery";
import { landing } from "@/lib/nav";
import { useMe } from "@/lib/session";

export default function NoAccessPage() {
  const startPage = landing(useMe());
  if (startPage !== "/no-access") redirect(startPage);

  return <AppRecovery title="No pages available" description="Ask your tenant administrator to review your role access." signOut />;
}
