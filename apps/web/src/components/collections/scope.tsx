"use client";

import { createContext, useContext } from "react";
import { Field } from "@/components/customer-form";
import { Input } from "@/components/ui/input";

export const CollectionsScope = createContext<{ tenantId?: string; timezone: string } | null>(null);

export function useCollectionsScope() {
  const scope = useContext(CollectionsScope);
  if (!scope) throw new Error("Collections scope is required");
  return scope;
}

export function today(timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export function CollectionDate({ day, onChange }: { day: string; onChange: (day: string) => void }) {
  return (
    <div className="mb-4 max-w-48">
      <Field label="Collection day" htmlFor="collection-day">
        <Input id="collection-day" type="date" value={day} onChange={(event) => onChange(event.target.value)} />
      </Field>
    </div>
  );
}
