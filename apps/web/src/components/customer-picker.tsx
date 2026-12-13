"use client";

import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Combobox, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from "@/components/ui/combobox";
import { api } from "@/lib/api";
import { fullName, qs } from "@/lib/format";
import type { Customer } from "@/lib/types";
import { useDebounced } from "@/lib/warehouse";

const emptyResults: Customer[] = [];

export function CustomerPicker({
  id,
  value,
  onChange,
  tenantId,
  placeholder = "Search by name or account number",
  resultDetail = (customer) => customer.accountNumber,
}: {
  id: string;
  value: Customer | null;
  onChange: (customer: Customer | null) => void;
  tenantId?: string;
  placeholder?: string;
  resultDetail?: (customer: Customer) => string | null;
}) {
  const [search, setSearch] = useState("");
  const focusNext = useRef<"search" | "change" | null>(null);
  const term = search.trim();
  const q = useDebounced(term);
  const params = { q, tenantId, limit: 6 };
  const customers = useQuery({
    queryKey: ["customers", "picker", params],
    queryFn: () => api<Customer[]>("GET", `/customers${qs(params)}`),
    enabled: q.length >= 2 && !value,
  });

  if (value) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm">
        <span id={id}>
          {fullName(value)}
          {value.accountNumber && <span className="text-muted-foreground"> · {value.accountNumber}</span>}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          ref={(button) => {
            if (button && focusNext.current === "change") {
              focusNext.current = null;
              button.focus();
            }
          }}
          onClick={() => {
            focusNext.current = "search";
            onChange(null);
          }}
        >
          Change
        </Button>
      </div>
    );
  }

  const loading = term !== q || customers.isPending;
  const results = term.length < 2 || loading ? emptyResults : (customers.data ?? emptyResults);

  return (
    <Combobox<Customer>
      items={results}
      filter={null}
      value={null}
      itemToStringLabel={fullName}
      itemToStringValue={(customer) => customer.id}
      inputValue={search}
      inline
      open
      onInputValueChange={(text, details) => {
        if (details.reason === "input-change") setSearch(text);
      }}
      onValueChange={(customer) => {
        if (!customer) return;
        focusNext.current = "change";
        onChange(customer);
      }}
    >
      <ComboboxInput
        id={id}
        ref={(input) => {
          if (input && focusNext.current === "search") {
            focusNext.current = null;
            input.focus();
          }
        }}
        placeholder={placeholder}
        autoComplete="off"
        showTrigger={false}
      />
      <ComboboxEmpty className="block! p-0!">
        {term.length >= 2 && (loading || !customers.isError) && (
          <p className="px-2 py-1.5">
            {loading ? "Searching customers..." : "No customers match."}
          </p>
        )}
      </ComboboxEmpty>
      {!loading && customers.isError && (
        <Alert variant="destructive"><AlertDescription>{customers.error.message}</AlertDescription></Alert>
      )}
      <ComboboxList className={results.length > 0 ? "max-h-48! rounded-lg border" : undefined}>
        {(customer: Customer) => {
          const detail = resultDetail(customer);
          return (
            <ComboboxItem key={customer.id} value={customer}>
              {fullName(customer)}
              {detail && <span className="text-muted-foreground"> · {detail}</span>}
            </ComboboxItem>
          );
        }}
      </ComboboxList>
    </Combobox>
  );
}
