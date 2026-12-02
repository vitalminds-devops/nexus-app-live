"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { fullName, qs } from "@/lib/format";
import type { Customer } from "@/lib/types";
import { useDebounced } from "@/lib/warehouse";

/** Search a customer by name or account number, then show the pick with Change. `id` labels the search box. */
export function CustomerPicker({ id, value, onChange }: { id: string; value: Customer | null; onChange: (c: Customer | null) => void }) {
  const [search, setSearch] = useState("");
  const q = useDebounced(search.trim());
  // /customers takes no tenantId (it rejects one) and scopes by the caller.
  const customers = useQuery({
    queryKey: ["/customers", q],
    queryFn: () => api<Customer[]>("GET", `/customers${qs({ q, limit: 6 })}`),
    enabled: q.length >= 2 && !value,
  });

  if (value)
    return (
      <div className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm">
        <span>
          {fullName(value)}
          {value.accountNumber && <span className="text-muted-foreground"> · {value.accountNumber}</span>}
        </span>
        <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)}>
          Change
        </Button>
      </div>
    );
  return (
    <>
      <Input id={id} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name or account number" autoComplete="off" />
      {customers.isError && <p className="text-xs text-destructive">{customers.error.message}</p>}
      {customers.data?.length === 0 && <p className="text-xs text-muted-foreground">No customers match.</p>}
      {!!customers.data?.length && (
        <ul className="divide-y rounded-lg border">
          {customers.data.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => onChange(c)} className="w-full px-3 py-2 text-left text-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-none">
                {fullName(c)}
                {c.accountNumber && <span className="text-muted-foreground"> · {c.accountNumber}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
