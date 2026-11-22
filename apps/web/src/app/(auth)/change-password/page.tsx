"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { PasswordInput } from "@/components/password-input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api";
import { landing } from "@/lib/nav";
import { useSession } from "@/lib/session";

// First login (0005: every new, reset or imported account must change its password) and the user menu.
export default function ChangePasswordPage() {
  const { session, changePassword } = useSession();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (session.status === "anonymous") router.replace("/login");
  }, [session, router]);
  if (session.status !== "authenticated") return null;
  const me = session.me;
  const forced = me.mustChangePassword;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const next = String(form.get("next"));
    if (next !== form.get("confirm")) return setError("The new passwords do not match.");
    setPending(true);
    setError(null);
    try {
      await changePassword(String(form.get("current")), next);
      toast.success("Password changed");
      router.replace(landing(me));
    } catch (err) {
      // The password policy lives on the server; its message says what is missing.
      setError(err instanceof ApiError ? err.message : "Cannot reach the server. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <h1 className="text-4xl font-bold tracking-tight">{forced ? "Set a new password" : "Change password"}</h1>
      <p className="mt-2 text-[15px] text-muted-foreground">
        {forced ? "Your password was set by an administrator. Choose your own before you continue." : "Enter your current password and a new one."}
      </p>

      <form onSubmit={submit} className="mt-10 space-y-6" noValidate>
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <div className="space-y-2">
          <Label htmlFor="current" className="text-base font-semibold">
            Current password
          </Label>
          <PasswordInput id="current" name="current" autoComplete="current-password" required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="next" className="text-base font-semibold">
            New password
          </Label>
          <PasswordInput id="next" name="next" autoComplete="new-password" required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="confirm" className="text-base font-semibold">
            Confirm new password
          </Label>
          <PasswordInput id="confirm" name="confirm" autoComplete="new-password" required />
        </div>
        <Button type="submit" className="h-12 w-full text-base" disabled={pending}>
          {pending ? "Saving…" : "Save password"}
        </Button>
      </form>
      {!forced && (
        <p className="mt-8 text-center text-sm">
          <Link href={landing(me)} className="underline underline-offset-4">
            Back
          </Link>
        </p>
      )}
    </>
  );
}
