"use client";

import { ArrowRight, Mail } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { PasswordInput } from "@/components/password-input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api";
import { landing } from "@/lib/nav";
import { useSession } from "@/lib/session";

// No "remember me", "forgot password" or SSO: see DESIGN-SYSTEM § 9 (0005).
export default function LoginPage() {
  const { session, login } = useSession();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (session.status === "authenticated") {
      router.replace(session.me.mustChangePassword ? "/change-password" : landing(session.me));
    }
  }, [session, router]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    try {
      await login(String(form.get("login")), String(form.get("password")));
    } catch (err) {
      // 401 = wrong credentials, 423/429 = locked or throttled: the API's message says which.
      setError(err instanceof ApiError ? err.message : "Cannot reach the server. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <h1 className="text-4xl font-bold tracking-tight">Sign in to your account</h1>
      <p className="mt-2 text-[15px] text-muted-foreground">Access your job orders, field work and business operations.</p>

      <form onSubmit={submit} className="mt-10 space-y-6" noValidate>
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <div className="space-y-2">
          <Label htmlFor="login" className="text-base font-semibold">
            Email or username
          </Label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input id="login" name="login" autoComplete="username" required placeholder="you@company.com" className="h-12 pl-10" />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="password" className="text-base font-semibold">
            Password
          </Label>
          <PasswordInput id="password" name="password" autoComplete="current-password" required placeholder="Enter your password" />
        </div>
        <Button type="submit" className="h-12 w-full text-base" disabled={pending}>
          {pending ? "Signing in…" : "Sign in"}
          <ArrowRight aria-hidden />
        </Button>
      </form>

      <p className="mt-10 text-center text-sm text-muted-foreground">
        Don&apos;t have an account or forgot your password? Contact your administrator.
      </p>
    </>
  );
}
