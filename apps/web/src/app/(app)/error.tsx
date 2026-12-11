"use client";

import { AppRecovery } from "@/components/app-recovery";

export default function AppError() {
  return <AppRecovery title="Something went wrong" description="The page could not load. Return to your start page to continue." reload />;
}
