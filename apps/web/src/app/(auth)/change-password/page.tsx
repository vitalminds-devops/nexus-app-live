"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { PasswordInput } from "@/components/password-input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { ApiError } from "@/lib/api";
import { landing } from "@/lib/nav";
import { useSession } from "@/lib/session";

const FIELDS = [
  { name: "current", label: "Current password", autoComplete: "current-password", required: "Enter your current password" },
  { name: "next", label: "New password", autoComplete: "new-password", required: "Enter a new password" },
  { name: "confirm", label: "Confirm new password", autoComplete: "new-password", required: "Enter the new password again" },
] as const;
type FieldName = (typeof FIELDS)[number]["name"];

// First login (0005: every new, reset or imported account must change its password) and the user menu.
export default function ChangePasswordPage() {
  const { session, changePassword } = useSession();
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (session.status === "anonymous") router.replace("/login");
  }, [session, router]);

  function focusField(name: FieldName) {
    (form.current?.elements.namedItem(name) as HTMLInputElement | null)?.focus();
  }

  // The submit button is disabled while pending, which drops keyboard focus. The API's refusals (wrong
  // current password, policy) are form-level, so return to the start of the form.
  useEffect(() => {
    if (error) focusField("current");
  }, [error]);

  if (session.status === "loading") return <p role="status" className="text-muted-foreground">Checking your session…</p>;
  if (session.status !== "authenticated") return null;
  const me = session.me;
  const forced = me.mustChangePassword;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const values = Object.fromEntries(FIELDS.map(({ name }) => [name, String(data.get(name) ?? "")])) as Record<FieldName, string>;
    // Only what the API never sees (the confirmation) or refuses outright (empty); the password policy stays on the server.
    const errors: Partial<Record<FieldName, string>> = {};
    for (const { name, required } of FIELDS) if (values[name] === "") errors[name] = required;
    if (!errors.next && !errors.confirm && values.next !== values.confirm) errors.confirm = "The new passwords do not match.";
    setFieldErrors(errors);
    setError(null);
    const firstInvalid = FIELDS.find(({ name }) => errors[name]);
    if (firstInvalid) return focusField(firstInvalid.name);
    setPending(true);
    try {
      await changePassword(values.current, values.next);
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

      <form ref={form} onSubmit={submit} className="mt-10 space-y-6" noValidate>
        {error && (
          <Alert variant="destructive">
            <AlertDescription id="form-error">{error}</AlertDescription>
          </Alert>
        )}
        <FieldGroup className="gap-6">
          {FIELDS.map(({ name, label, autoComplete }) => (
            <Field key={name} data-invalid={!!fieldErrors[name]}>
              <FieldLabel htmlFor={name} className="text-base font-semibold">
                {label}
              </FieldLabel>
              <PasswordInput
                id={name}
                name={name}
                autoComplete={autoComplete}
                required
                {...(fieldErrors[name]
                  ? { "aria-invalid": true, "aria-describedby": `${name}-error` }
                  : error && name === "current" // focus lands here as the form-level refusal appears
                    ? { "aria-describedby": "form-error" }
                    : {})}
              />
              <FieldError id={`${name}-error`}>{fieldErrors[name]}</FieldError>
            </Field>
          ))}
        </FieldGroup>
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
