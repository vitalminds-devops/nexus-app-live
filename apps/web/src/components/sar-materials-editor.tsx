"use client";

import { useQuery } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import type { SarMaterialInput, SarMaterialOption, SarMaterialSnapshot } from "@nexus/shared";
import { Button } from "@/components/ui/button";
import { Combobox, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { api } from "@/lib/api";

export interface SarMaterialDraft {
  key: number;
  material?: SarMaterialOption;
  oldMaterial?: SarMaterialOption;
  quantity: string;
  newSerial: string;
  modem?: boolean;
  oldSerial: string;
  reelNumber: string;
  startMeter: string;
  endMeter: string;
}

export function materialDraft(key: number, source?: SarMaterialSnapshot): SarMaterialDraft {
  return {
    key, material: source?.material, oldMaterial: source?.oldMaterial,
    quantity: source?.quantity.toString() ?? "", newSerial: source?.newSerial ?? "",
    modem: source?.material.kind === "SERIALIZED" ? source.modem ?? false : undefined,
    oldSerial: source?.oldSerial ?? "", reelNumber: source?.reelNumber ?? "",
    startMeter: source?.startMeter?.toString() ?? "", endMeter: source?.endMeter?.toString() ?? "",
  };
}

export function materialInput(row: SarMaterialDraft): SarMaterialInput | undefined {
  if (!row.material) return;
  const materialId = row.material.id;
  if (row.material.kind === "SERIALIZED") return typeof row.modem !== "boolean" ? undefined : {
    materialId, quantity: 1, modem: row.modem, newSerial: row.newSerial,
    ...(row.modem ? { oldMaterialId: row.oldMaterial?.id, oldSerial: row.oldSerial } : {}),
  };
  if (row.material.kind === "REEL") {
    const startMeter = row.startMeter.trim() ? Number(row.startMeter) : undefined;
    const endMeter = row.endMeter.trim() ? Number(row.endMeter) : undefined;
    const quantity = startMeter === undefined || endMeter === undefined ? 0 : Math.round((startMeter - endMeter) * 100) / 100;
    return { materialId, quantity, reelNumber: row.reelNumber, startMeter, endMeter };
  }
  return { materialId, quantity: Number(row.quantity) };
}

export function SarMaterialsEditor({ path, rows, onChange }: { path: string; rows: SarMaterialDraft[]; onChange: (rows: SarMaterialDraft[]) => void }) {
  function update(key: number, patch: Partial<SarMaterialDraft>) {
    onChange(rows.map((row) => row.key === key ? { ...row, ...patch } : row));
  }

  return (
    <div className="grid min-w-0 gap-3">
      {rows.map((row, index) => (
        <fieldset key={row.key} className="grid min-w-0 gap-3 rounded-md border px-3 pb-3">
          <legend className="px-1 text-sm font-medium">Material {index + 1}</legend>
          <MaterialPicker path={path} label="Material" selected={row.material} onSelect={(material) => update(row.key, { ...materialDraft(row.key), material })} />
          {row.material?.kind === "BULK" && <label className="grid gap-1 text-sm">Quantity ({row.material.unit})
            <Input type="number" className="h-11" min="0.01" step="0.01" value={row.quantity} onChange={(event) => update(row.key, { quantity: event.target.value })} />
          </label>}
          {row.material?.kind === "SERIALIZED" && <>
            <label className="grid gap-1 text-sm">New serial
              <Input className="h-11" value={row.newSerial} onChange={(event) => update(row.key, { newSerial: event.target.value })} />
            </label>
            <label className="grid gap-1 text-sm">Equipment type
              <NativeSelect value={row.modem === undefined ? "" : String(row.modem)} onChange={(event) => update(row.key, { modem: event.target.value === "" ? undefined : event.target.value === "true" })} className="w-full! [&>select]:min-h-11">
                <NativeSelectOption value="">Choose equipment type</NativeSelectOption>
                <NativeSelectOption value="true">Modem</NativeSelectOption>
                <NativeSelectOption value="false">Other serialized equipment</NativeSelectOption>
              </NativeSelect>
            </label>
            {row.modem && <>
              <MaterialPicker path={path} label="Old modem material" selected={row.oldMaterial} onSelect={(oldMaterial) => update(row.key, { oldMaterial })} />
              <label className="grid gap-1 text-sm">Old modem serial
                <Input className="h-11" value={row.oldSerial} onChange={(event) => update(row.key, { oldSerial: event.target.value })} />
              </label>
            </>}
          </>}
          {row.material?.kind === "REEL" && <>
            <label className="grid gap-1 text-sm">Reel number
              <Input className="h-11" value={row.reelNumber} onChange={(event) => update(row.key, { reelNumber: event.target.value })} />
            </label>
            <div className="grid min-w-0 grid-cols-2 gap-2">
              <label className="grid min-w-0 gap-1 text-sm">Start meter
                <Input type="number" className="h-11" min="0" step="0.01" value={row.startMeter} onChange={(event) => update(row.key, { startMeter: event.target.value })} />
              </label>
              <label className="grid min-w-0 gap-1 text-sm">End meter
                <Input type="number" className="h-11" min="0" step="0.01" value={row.endMeter} onChange={(event) => update(row.key, { endMeter: event.target.value })} />
              </label>
            </div>
          </>}
          <Button type="button" variant="outline" className="h-11 justify-self-start" onClick={() => onChange(rows.filter((entry) => entry.key !== row.key))}>Remove material</Button>
        </fieldset>
      ))}
      <Button type="button" variant="outline" className="h-11 justify-self-start" disabled={rows.length >= 100}
        onClick={() => onChange([...rows, materialDraft((rows.at(-1)?.key ?? 0) + 1)])}>Add material</Button>
    </div>
  );
}

const noMaterials: SarMaterialOption[] = [];

/** Catalog search for one material line, as the customer lookup (Combobox with an inline list). */
function MaterialPicker({ path, label, selected, onSelect }: { path: string; label: string; selected?: SarMaterialOption; onSelect: (material?: SarMaterialOption) => void }) {
  const [search, setSearch] = useState("");
  const id = useId();
  // After a pick focus goes to Change; after Change, back to the search.
  const focusNext = useRef<"search" | "change" | null>(null);
  const query = search.trim();
  const catalog = useQuery({
    queryKey: [path, "materials", query],
    queryFn: () => api<SarMaterialOption[]>("GET", `${path}/materials?q=${encodeURIComponent(query)}`),
    enabled: !selected && query.length > 0,
  });
  if (selected) return (
    <div className="flex min-w-0 items-center justify-between gap-2">
      <p className="min-w-0 text-sm break-words">{label} · {selected.code} · {selected.name}</p>
      <Button
        type="button" variant="outline" className="h-11" aria-label={`Change ${label.toLowerCase()}`}
        ref={(button) => {
          if (button && focusNext.current === "change") {
            focusNext.current = null;
            button.focus();
          }
        }}
        onClick={() => { focusNext.current = "search"; setSearch(""); onSelect(undefined); }}
      >Change</Button>
    </div>
  );
  const results = query && catalog.data ? catalog.data : noMaterials;
  return (
    <div className="grid min-w-0 gap-1 text-sm">
      <label htmlFor={id}>{label}</label>
      <Combobox<SarMaterialOption>
        items={results} filter={null} value={null} inputValue={search} inline open
        itemToStringLabel={(material) => `${material.code} · ${material.name}`} itemToStringValue={(material) => material.id}
        onInputValueChange={(text, details) => { if (details.reason === "input-change") setSearch(text); }}
        onValueChange={(material) => { if (!material) return; focusNext.current = "change"; onSelect(material); }}
      >
        <ComboboxInput
          id={id} maxLength={100} placeholder="Search by code or name" autoComplete="off" showTrigger={false} className="h-auto [&_input]:h-11"
          ref={(input) => {
            if (input && focusNext.current === "search") {
              focusNext.current = null;
              input.focus();
            }
          }}
          onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }}
        />
        <ComboboxEmpty className="block! p-0!">
          {query && !catalog.isError && <p className="px-2 py-1.5">{catalog.isFetching ? "Searching…" : "No matching materials."}</p>}
        </ComboboxEmpty>
        {query && catalog.isError && <div role="alert" className="flex flex-wrap items-center gap-2 text-destructive">
          Could not load the material catalog.
          <Button type="button" variant="outline" className="h-11" disabled={catalog.isFetching} onClick={() => void catalog.refetch()}>Retry</Button>
        </div>}
        <ComboboxList className={results.length > 0 ? "max-h-40! rounded-md border" : undefined}>
          {(material: SarMaterialOption) => <ComboboxItem key={material.id} value={material} className="min-h-11 break-words">{material.code} · {material.name}</ComboboxItem>}
        </ComboboxList>
      </Combobox>
    </div>
  );
}
