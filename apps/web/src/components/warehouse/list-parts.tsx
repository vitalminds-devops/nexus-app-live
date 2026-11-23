"use client";

import { CircleAlert } from "lucide-react";
import { pillSelectClass } from "@/components/customer-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useRefs } from "@/lib/warehouse";

const pill = `${pillSelectClass} max-w-56`;

/** Material and location pickers for the ledger-style lists. Inactive rows stay pickable so old data can be filtered. */
export function MaterialLocationFilters({ materialId, locationId, onMaterial, onLocation }: { materialId: string; locationId: string; onMaterial: (id: string) => void; onLocation: (id: string) => void }) {
  const refs = useRefs();
  return (
    <>
      <select aria-label="Material" value={materialId} onChange={(e) => onMaterial(e.target.value)} className={pill}>
        <option value="">All materials</option>
        {refs.materialList.map((m) => (
          <option key={m.id} value={m.id}>
            {m.code}
          </option>
        ))}
      </select>
      <select aria-label="Location" value={locationId} onChange={(e) => onLocation(e.target.value)} className={pill}>
        <option value="">All locations</option>
        {refs.locationList.map((l) => (
          <option key={l.id} value={l.id}>
            {l.name}
          </option>
        ))}
      </select>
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

export function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-3 py-16 text-center" role="alert">
        <CircleAlert className="size-8 text-muted-foreground" aria-hidden />
        <p className="max-w-md text-muted-foreground">{error instanceof Error ? error.message : "Could not load this list."}</p>
        <Button variant="outline" onClick={onRetry}>
          Retry
        </Button>
      </CardContent>
    </Card>
  );
}
