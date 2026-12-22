"use client";

import { contrastWithWhite, MIN_BRAND_CONTRAST } from "@nexus/shared";
import { useQuery } from "@tanstack/react-query";
import { useDeferredValue, useState } from "react";
import { Field } from "@/components/customer-form";
import { TimePicker } from "@/components/date-picker";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { InlineError } from "@/components/warehouse/list-parts";
import { api } from "@/lib/api";
import type { Tenant } from "@/lib/types";

const TIMEZONES = Intl.supportedValuesOf("timeZone");
const HEX = /^#[0-9a-fA-F]{6}$/;
const DEFAULT_PRIMARY = "#111827";

/** "1970-01-01T08:00:00.000Z" (a `time` column) → "08:00" for a time input. */
const hhmm = (v: string | null | undefined) => (v ? v.slice(11, 16) : "");

/**
 * Tenant fields (UI-7), shared by the Tenants page and Settings → Tenant. Uncontrolled except the colour and the
 * service area; `body()` reads the form. The API checks everything again, including the colour contrast.
 */
export function useTenantForm(tenant?: Tenant) {
  const [color, setColor] = useState(tenant?.primaryColor ?? "");
  const [area, setArea] = useState<Set<string>>(new Set(tenant?.serviceArea));
  const valid = !color || HEX.test(color);
  const ratio = color && valid ? contrastWithWhite(color) : contrastWithWhite(DEFAULT_PRIMARY);
  const colorError = !valid ? "Enter a colour as #RRGGBB." : ratio < MIN_BRAND_CONTRAST ? `White text on this colour is hard to read (${ratio.toFixed(1)}:1, needs ${MIN_BRAND_CONTRAST}:1). Pick a darker colour.` : null;

  function body(form: FormData) {
    const value = (name: string) => String(form.get(name) ?? "").trim() || null;
    return {
      name: value("name"),
      legalName: value("legalName"),
      primaryColor: color || null,
      timezone: value("timezone"),
      serviceArea: [...area],
      leadWindowStart: value("leadWindowStart"),
      leadWindowEnd: value("leadWindowEnd"),
    };
  }

  const fields = (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" htmlFor="name">
          <Input id="name" name="name" required maxLength={200} defaultValue={tenant?.name} />
        </Field>
        <Field label="Legal name (optional)" htmlFor="legalName">
          <Input id="legalName" name="legalName" maxLength={200} defaultValue={tenant?.legalName ?? ""} />
        </Field>
        <Field label="Timezone" htmlFor="timezone">
          <NativeSelect id="timezone" name="timezone" required defaultValue={tenant?.timezone ?? "Asia/Manila"} className="w-full!">
            {TIMEZONES.map((z) => (
              <NativeSelectOption key={z} value={z}>
                {z}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Leads from (optional)" htmlFor="leadWindowStart">
            <TimePicker id="leadWindowStart" name="leadWindowStart" defaultValue={hhmm(tenant?.leadWindowStart)} clearable />
          </Field>
          <Field label="Leads until (optional)" htmlFor="leadWindowEnd">
            <TimePicker id="leadWindowEnd" name="leadWindowEnd" defaultValue={hhmm(tenant?.leadWindowEnd)} clearable />
          </Field>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">The lead window is when agents may create leads, in the tenant&apos;s timezone. Leave both empty for any time.</p>

      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">Brand colour</legend>
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="color"
            aria-label="Pick the brand colour"
            value={valid && color ? color : DEFAULT_PRIMARY}
            onChange={(e) => setColor(e.target.value)}
            className="h-9 w-12 cursor-pointer rounded-lg border border-input bg-background p-1"
          />
          <Input
            aria-label="Brand colour hex"
            aria-invalid={colorError ? true : undefined}
            aria-describedby="brand-colour-message"
            value={color}
            onChange={(e) => setColor(e.target.value.trim())}
            placeholder="Default (#111827)"
            maxLength={7}
            className="w-36 font-mono"
          />
          <span
            className="inline-flex h-9 items-center rounded-lg px-4 text-sm font-medium text-white"
            style={{ backgroundColor: valid && color ? color : DEFAULT_PRIMARY }}
            aria-hidden
          >
            Preview
          </span>
          {color && (
            <Button type="button" variant="link" size="sm" onClick={() => setColor("")} className="px-0 text-muted-foreground">
              Use default
            </Button>
          )}
        </div>
        <p id="brand-colour-message" className={`text-xs ${colorError ? "text-destructive" : "text-muted-foreground"}`} role={colorError ? "alert" : undefined}>
          {colorError ?? `Used for primary buttons. Contrast with white text: ${ratio.toFixed(1)}:1.`}
        </p>
      </fieldset>

      <ServiceArea value={area} onChange={setArea} />
    </>
  );

  return { fields, body, invalid: !!colorError };
}

/** Provinces the tenant serves (PSGC). Address pickers offer only these; none = every province. */
function ServiceArea({ value, onChange }: { value: Set<string>; onChange: (v: Set<string>) => void }) {
  const [search, setSearch] = useState("");
  const term = useDeferredValue(search.trim().toLowerCase());
  const provinces = useQuery({
    queryKey: ["locations", "all-provinces"],
    queryFn: () => api<{ code: string; name: string }[]>("GET", "/locations?all=true"),
    staleTime: Infinity,
  });
  const rows = (provinces.data ?? []).filter((p) => !term || p.name.toLowerCase().includes(term));
  const toggle = (code: string, on: boolean) => {
    const next = new Set(value);
    if (on) next.add(code);
    else next.delete(code);
    onChange(next);
  };

  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-medium">Service area</legend>
      <div className="flex flex-wrap items-center gap-3">
        <Input id="province-search" type="search" aria-label="Search provinces" placeholder="Search provinces" value={search} onChange={(e) => setSearch(e.target.value)} className="w-full sm:w-64" />
        <span className="text-sm text-muted-foreground">{value.size ? `${value.size} selected` : "Every province"}</span>
        {value.size > 0 && (
          <Button type="button" variant="link" size="sm" onClick={() => onChange(new Set())} className="px-0 text-muted-foreground">
            Clear
          </Button>
        )}
      </div>
      {provinces.isPending && <Skeleton className="h-24 w-full" />}
      {/* Never an empty grid for a failed read: the saved provinces stay selected while it is retried. */}
      {provinces.isError && <InlineError error={provinces.error} onRetry={() => void provinces.refetch()} focusAfter={() => document.getElementById("province-search")} />}
      <div className="grid max-h-56 gap-2 overflow-y-auto rounded-lg border p-3 sm:grid-cols-2">
        {rows.map((p) => (
          <Label key={p.code} className="flex items-center gap-2 text-sm font-normal">
            <Checkbox checked={value.has(p.code)} onCheckedChange={(v) => toggle(p.code, v === true)} />
            {p.name}
          </Label>
        ))}
        {provinces.data && rows.length === 0 && <p className="text-sm text-muted-foreground">No province matches.</p>}
      </div>
      <p className="text-xs text-muted-foreground">Customer and service addresses can only be in these provinces. Leave empty to allow every province.</p>
    </fieldset>
  );
}
