"use client";

import type { SerialStatus } from "@nexus/shared";
import { useRef, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Combobox, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from "@/components/ui/combobox";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useDebounced, useRefs, useWarehouseQuery, type Reel, type Serial } from "@/lib/warehouse";

const none: Serial[] = [];

/** Finds one serial by number (two characters or more). Soft-deleted serials never come back from the API. */
export function SerialPicker({ id, value, onChange, status }: { id: string; value: Serial | null; onChange: (s: Serial | null) => void; status?: SerialStatus }) {
  const refs = useRefs();
  const [search, setSearch] = useState("");
  const focusNext = useRef<"search" | "change" | null>(null);
  const term = search.trim();
  const q = useDebounced(term);
  const list = useWarehouseQuery<Serial[]>("/serials", { serialNo: q, status, limit: 8 }, q.length >= 2 && !value);

  if (value) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm">
        <span id={id}>
          <span className="font-mono text-[13px]">{value.serialNo}</span>
          <span className="text-muted-foreground"> · {refs.materials.get(value.materialId)?.code}</span>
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

  const loading = term !== q || list.isPending;
  const results = term.length < 2 || loading ? none : (list.data ?? none);

  return (
    <Combobox<Serial>
      items={results}
      filter={null}
      value={null}
      itemToStringLabel={(s) => s.serialNo}
      itemToStringValue={(s) => s.id}
      inputValue={search}
      inline
      open
      onInputValueChange={(text, details) => {
        if (details.reason === "input-change") setSearch(text);
      }}
      onValueChange={(s) => {
        if (!s) return;
        focusNext.current = "change";
        onChange(s);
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
        placeholder="Search by serial number"
        autoComplete="off"
        showTrigger={false}
      />
      <ComboboxEmpty className="block! p-0!">
        {term.length >= 2 && (loading || !list.isError) && <p className="px-2 py-1.5">{loading ? "Searching serials..." : "No serial matches."}</p>}
      </ComboboxEmpty>
      {!loading && list.isError && (
        <Alert variant="destructive">
          <AlertDescription>{list.error.message}</AlertDescription>
        </Alert>
      )}
      <ComboboxList className={results.length > 0 ? "max-h-48! rounded-lg border" : undefined}>
        {(s: Serial) => (
          <ComboboxItem key={s.id} value={s}>
            <span className="font-mono text-[13px]">{s.serialNo}</span>
            <span className="text-muted-foreground"> · {refs.materials.get(s.materialId)?.code}</span>
          </ComboboxItem>
        )}
      </ComboboxList>
    </Combobox>
  );
}

/** Picks one reel from the tenant's whole reel list (direction § 5: reels are few and unpaged). */
export function ReelPicker({ id, value, onChange, materialId }: { id: string; value: Reel | null; onChange: (r: Reel | null) => void; materialId?: string }) {
  const refs = useRefs();
  const list = useWarehouseQuery<Reel[]>("/reels", { materialId });
  return (
    <NativeSelect id={id} value={value?.id ?? ""} onChange={(e) => onChange(list.data?.find((r) => r.id === e.target.value) ?? null)} className="w-full!">
      <NativeSelectOption value="">{list.isError ? "Could not load reels" : "Select a reel"}</NativeSelectOption>
      {list.data?.map((r) => (
        <NativeSelectOption key={r.id} value={r.id}>
          {r.reelNo} · {refs.materials.get(r.materialId)?.code} · {refs.locations.get(r.locationId)?.name} · {r.remainingMeters} of {r.totalMeters} m
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}
