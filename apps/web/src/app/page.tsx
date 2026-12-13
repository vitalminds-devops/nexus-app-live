"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { landing } from "@/lib/nav";
import { useSession } from "@/lib/session";

/** `/` sends each user to their start page (landing by role), or to login. */
export default function Home() {
  const { session } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (session.status === "anonymous") router.replace("/login");
    if (session.status === "authenticated") router.replace(session.me.mustChangePassword ? "/change-password" : landing(session.me));
  }, [session, router]);
  // Shown until the redirect, so the restore is never a blank page.
  return (
    <main className="p-6">
      <p role="status" className="text-sm text-muted-foreground">Checking your session…</p>
    </main>
  );
}
