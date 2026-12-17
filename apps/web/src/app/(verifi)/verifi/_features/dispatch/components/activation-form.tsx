"use client";

import { activationDetailsSchema, type ActivationDetails } from "@nexus/verifi-shared";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useT } from "../../../_shared/ui/verifi-context";

type Field = "napCode" | "portNumber" | "modemSerial" | "bundleBoxSerial";
const FIELDS: { name: Field; label: string; numeric?: boolean }[] = [
  { name: "napCode", label: "NAP code" },
  { name: "portNumber", label: "Port number", numeric: true },
  { name: "modemSerial", label: "Modem serial" },
  { name: "bundleBoxSerial", label: "Bundle box serial" },
];

/**
 * Activation's installation details (section 6.5), checked for format only (decision 0013 § 3: no NAP data in Nexus).
 * Starts from what the technician saved, else the job order's values. Saving re-checks the serial and stencil photos.
 */
export function ActivationForm({
  initial,
  disabled,
  saving,
  error,
  onSave,
}: {
  initial: Partial<Record<Field, string | number | null>>;
  disabled: boolean;
  saving: boolean;
  error: string | null;
  onSave: (details: ActivationDetails) => void;
}) {
  const t = useT();
  const [values, setValues] = useState<Record<Field, string>>(() => ({
    napCode: String(initial.napCode ?? ""),
    portNumber: initial.portNumber ? String(initial.portNumber) : "",
    modemSerial: String(initial.modemSerial ?? ""),
    bundleBoxSerial: String(initial.bundleBoxSerial ?? ""),
  }));
  const [issues, setIssues] = useState<Partial<Record<Field, string>>>({});

  function submit(event: FormEvent) {
    event.preventDefault();
    // A blank or non-numeric port is 0, so the schema answers "Enter the port number." rather than a type error.
    const parsed = activationDetailsSchema.safeParse({ ...values, portNumber: Number(values.portNumber) || 0 });
    if (!parsed.success) {
      setIssues(Object.fromEntries(parsed.error.issues.map((i) => [i.path[0], i.message])));
      return;
    }
    setIssues({});
    onSave(parsed.data);
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-3 rounded-xl border p-4" aria-label={t("activation.title")}>
      <h2 className="text-base font-semibold">{t("activation.title")}</h2>
      <p className="text-sm text-muted-foreground">{t("activation.hint")}</p>
      <fieldset disabled={disabled || saving} className="flex flex-col gap-3">
        {FIELDS.map(({ name, label, numeric }) => (
          <div key={name} className="flex flex-col gap-1">
            <label htmlFor={`activation-${name}`} className="text-sm font-medium">
              {label}
            </label>
            <Input
              id={`activation-${name}`}
              className="h-11"
              inputMode={numeric ? "numeric" : undefined}
              value={values[name]}
              aria-invalid={!!issues[name]}
              aria-describedby={issues[name] ? `activation-${name}-error` : undefined}
              onChange={(e) => setValues((v) => ({ ...v, [name]: e.target.value }))}
            />
            {issues[name] && (
              <p id={`activation-${name}-error`} className="text-sm text-destructive">
                {issues[name]}
              </p>
            )}
          </div>
        ))}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" className="h-11">
          {t("activation.save")}
        </Button>
      </fieldset>
    </form>
  );
}
