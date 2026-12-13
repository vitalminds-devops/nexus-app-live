"use client";

import { ArrowRight, Mail } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { PasswordInput } from "@/components/password-input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { ApiError } from "@/lib/api";
import { landing } from "@/lib/nav";
import { useSession } from "@/lib/session";

const REQUIRED = { login: "Enter your email or username", password: "Enter your password" } as const;
type FieldName = keyof typeof REQUIRED;

// No "remember me", "forgot password" or SSO: see DESIGN-SYSTEM § 9 (0005).
export default function LoginPage() {
  const { session, login } = useSession();
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (session.status === "authenticated") {
      router.replace(session.me.mustChangePassword ? "/change-password" : landing(session.me));
    }
  }, [session, router]);

  // The submit button is disabled while pending, which drops keyboard focus: bring it back to the field to retry.
  useEffect(() => {
    if (error) focusField("password");
  }, [error]);

  function focusField(name: FieldName) {
    (form.current?.elements.namedItem(name) as HTMLInputElement | null)?.focus();
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const values = { login: String(data.get("login") ?? ""), password: String(data.get("password") ?? "") };
    // Same rule as the API (an empty value is refused); everything else is the server's call.
    const missing = (Object.keys(REQUIRED) as FieldName[]).filter((name) => values[name] === "");
    setFieldErrors(Object.fromEntries(missing.map((name) => [name, REQUIRED[name]])));
    setError(null);
    if (missing.length) return focusField(missing[0]);
    setPending(true);
    try {
      await login(values.login, values.password);
    } catch (err) {
      // 401 = wrong credentials, 423/429 = locked or throttled: the API's message says which.
      setError(err instanceof ApiError ? err.message : "Cannot reach the server. Try again.");
    } finally {
      setPending(false);
    }
  }

  // A server refusal is form-level, but focus lands on Password as it appears: describe that field with it too.
  const invalid = (name: FieldName) =>
    fieldErrors[name] ? { "aria-invalid": true, "aria-describedby": `${name}-error` } : error && name === "password" ? { "aria-describedby": "form-error" } : {};

  return (
    <>
      <h1 className="text-4xl font-bold tracking-tight">Sign in to your account</h1>
      <p className="mt-2 text-[15px] text-muted-foreground">Access your job orders, field work and business operations.</p>

      <form ref={form} onSubmit={submit} className="mt-10 space-y-6" noValidate>
        {error && (
          <Alert variant="destructive">
            <AlertDescription id="form-error">{error}</AlertDescription>
          </Alert>
        )}
        <FieldGroup className="gap-6">
          <Field data-invalid={!!fieldErrors.login}>
            <FieldLabel htmlFor="login" className="text-base font-semibold">
              Email or username
            </FieldLabel>
            <InputGroup className="h-12">
              <InputGroupInput id="login" name="login" autoComplete="username" required placeholder="you@company.com" {...invalid("login")} />
              <InputGroupAddon align="inline-start">
                <Mail aria-hidden />
              </InputGroupAddon>
            </InputGroup>
            <FieldError id="login-error">{fieldErrors.login}</FieldError>
          </Field>
          <Field data-invalid={!!fieldErrors.password}>
            <FieldLabel htmlFor="password" className="text-base font-semibold">
              Password
            </FieldLabel>
            <PasswordInput id="password" name="password" autoComplete="current-password" required placeholder="Enter your password" {...invalid("password")} />
            <FieldError id="password-error">{fieldErrors.password}</FieldError>
          </Field>
        </FieldGroup>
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
