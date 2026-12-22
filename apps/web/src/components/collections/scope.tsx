"use client";

import { createContext, useContext } from "react";
import { Field } from "@/components/customer-form";
import { DatePicker } from "@/components/date-picker";

export const CollectionsScope = createContext<{ tenantId?: string; timezone: string } | null>(null);

export function useCollectionsScope() {
  const scope = useContext(CollectionsScope);
  if (!scope) throw new Error("Collections scope is required");
  return scope;
}

export function CollectionDate({ day, onChange }: { day: string; onChange: (day: string) => void }) {
  return (
    <div className="mb-4 max-w-48">
      <Field label="Collection day" htmlFor="collection-day">
        <DatePicker id="collection-day" value={day} onChange={onChange} className="w-full" />
      </Field>
    </div>
  );
}
