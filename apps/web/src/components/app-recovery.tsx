"use client";

import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { landing } from "@/lib/nav";
import { useSession } from "@/lib/session";

export function AppRecovery({ title, description, reload = false, signOut = false }: {
  title: string;
  description: string;
  reload?: boolean;
  signOut?: boolean;
}) {
  const { session, logout, logoutStatus } = useSession();
  const startPage = session.status === "authenticated" ? landing(session.me) : "/";
  const linkClass = "rounded-sm text-sm font-medium underline underline-offset-4";

  return (
    <>
      <PageHeader title={title} />
      <Card>
        <CardContent className="flex flex-col items-center gap-4 px-4 py-12 text-center sm:py-16">
          <p className="max-w-md text-muted-foreground">{description}</p>
          {signOut ? (
            <Button variant="outline" disabled={logoutStatus === "pending"} onClick={() => void logout()}>Sign out</Button>
          ) : reload ? (
            // Clear the failed render and its cached data.
            <a href={startPage} className={linkClass}>Go to your start page</a>
          ) : (
            <Link href={startPage} className={linkClass}>Go to your start page</Link>
          )}
        </CardContent>
      </Card>
    </>
  );
}

export function AccessDenied({ description = "Your role does not have access to this page." }: { description?: string }) {
  return <AppRecovery title="Access denied" description={description} />;
}
