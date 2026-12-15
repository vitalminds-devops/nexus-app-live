"use client";

import { CircleAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useRefs } from "@/lib/warehouse";

/** Material and location pickers for the ledger-style lists. Inactive rows stay pickable so old data can be filtered. */
export function MaterialLocationFilters({ materialId, locationId, onMaterial, onLocation }: { materialId: string; locationId: string; onMaterial: (id: string) => void; onLocation: (id: string) => void }) {
  const refs = useRefs();
  return (
    <>
      <NativeSelect aria-label="Material" value={materialId} onChange={(e) => onMaterial(e.target.value)} className="max-w-56">
        <NativeSelectOption value="">All materials</NativeSelectOption>
        {refs.materialList.map((m) => (
          <NativeSelectOption key={m.id} value={m.id}>
            {m.code}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <NativeSelect aria-label="Location" value={locationId} onChange={(e) => onLocation(e.target.value)} className="max-w-56">
        <NativeSelectOption value="">All locations</NativeSelectOption>
        {refs.locationList.map((l) => (
          <NativeSelectOption key={l.id} value={l.id}>
            {l.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </>
  );
}

/** A quantity with its unit muted after it; zero is muted. `signed`: +30 / −5 (U+2212), positive in success (direction § 5). */
export function Qty({ n, unit, signed }: { n: number; unit: string; signed?: boolean }) {
  const text = `${signed && n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toLocaleString("en-US")}`;
  return (
    <span className={n === 0 ? "text-muted-foreground" : signed && n > 0 ? "text-success" : undefined}>
      {text}
      {unit && <span className="text-muted-foreground"> {unit}</span>}
    </span>
  );
}

/** `focusAfter`: a stable control or region that takes focus before Retry disappears (DESIGN-SYSTEM § 6 Read failure). */
export function LoadError({ error, onRetry, focusAfter }: { error: unknown; onRetry: () => void; focusAfter?: () => HTMLElement | null | undefined }) {
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-3 py-16 text-center" role="alert">
        <CircleAlert className="size-8 text-muted-foreground" aria-hidden />
        <p className="max-w-md text-muted-foreground">{error instanceof Error ? error.message : "Could not load this list."}</p>
        <Button
          variant="outline"
          onClick={() => {
            focusAfter?.()?.focus();
            onRetry();
          }}
        >
          Retry
        </Button>
      </CardContent>
    </Card>
  );
}

/**
 * A failed reference read: the pickers would be empty and names "—", so say so and offer Retry.
 * `focusAfter`: a stable control that takes focus before Retry disappears (DESIGN-SYSTEM § 6 Read failure).
 */
export function RefsError({ refs, focusAfter, className }: { refs: ReturnType<typeof useRefs>; focusAfter: () => HTMLElement | null | undefined; className?: string }) {
  if (!refs.error) return null;
  return (
    <Alert variant="destructive" className={className}>
      <CircleAlert />
      <AlertTitle>Could not load warehouse lists</AlertTitle>
      <AlertDescription>
        <p>{refs.error.message}</p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            focusAfter()?.focus();
            refs.refetch();
          }}
        >
          Retry
        </Button>
      </AlertDescription>
    </Alert>
  );
}

/** A failed read inside a form or panel, with Retry next to its message. `focusAfter` as on RefsError. */
export function InlineError({ error, message, onRetry, focusAfter }: { error: unknown; message?: string; onRetry: () => void; focusAfter?: () => HTMLElement | null | undefined }) {
  return (
    <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
      {message ?? (error instanceof Error ? error.message : "Could not load this.")}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          focusAfter?.()?.focus();
          onRetry();
        }}
      >
        Retry
      </Button>
    </p>
  );
}
