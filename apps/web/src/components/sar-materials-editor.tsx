"use client";

import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import type { SarMaterialInput, SarMaterialOption, SarMaterialSnapshot } from "@nexus/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
            <Input type="number" min="0.01" step="0.01" value={row.quantity} onChange={(event) => update(row.key, { quantity: event.target.value })} />
          </label>}
          {row.material?.kind === "SERIALIZED" && <>
            <label className="grid gap-1 text-sm">New serial
              <Input value={row.newSerial} onChange={(event) => update(row.key, { newSerial: event.target.value })} />
            </label>
            <label className="grid gap-1 text-sm">Equipment type
              <select value={row.modem === undefined ? "" : String(row.modem)} onChange={(event) => update(row.key, { modem: event.target.value === "" ? undefined : event.target.value === "true" })} className="h-9 w-full rounded-lg border border-input bg-background px-2">
                <option value="">Choose equipment type</option><option value="true">Modem</option><option value="false">Other serialized equipment</option>
              </select>
            </label>
            {row.modem && <>
              <MaterialPicker path={path} label="Old modem material" selected={row.oldMaterial} onSelect={(oldMaterial) => update(row.key, { oldMaterial })} />
              <label className="grid gap-1 text-sm">Old modem serial
                <Input value={row.oldSerial} onChange={(event) => update(row.key, { oldSerial: event.target.value })} />
              </label>
            </>}
          </>}
          {row.material?.kind === "REEL" && <>
            <label className="grid gap-1 text-sm">Reel number
              <Input value={row.reelNumber} onChange={(event) => update(row.key, { reelNumber: event.target.value })} />
            </label>
            <div className="grid min-w-0 grid-cols-2 gap-2">
              <label className="grid min-w-0 gap-1 text-sm">Start meter
                <Input type="number" min="0" step="0.01" value={row.startMeter} onChange={(event) => update(row.key, { startMeter: event.target.value })} />
              </label>
              <label className="grid min-w-0 gap-1 text-sm">End meter
                <Input type="number" min="0" step="0.01" value={row.endMeter} onChange={(event) => update(row.key, { endMeter: event.target.value })} />
              </label>
            </div>
          </>}
          <Button type="button" variant="outline" className="justify-self-start" onClick={() => onChange(rows.filter((entry) => entry.key !== row.key))}>Remove material</Button>
        </fieldset>
      ))}
      <Button type="button" variant="outline" className="justify-self-start" disabled={rows.length >= 100}
        onClick={() => onChange([...rows, materialDraft((rows.at(-1)?.key ?? 0) + 1)])}>Add material</Button>
    </div>
  );
}

function MaterialPicker({ path, label, selected, onSelect }: { path: string; label: string; selected?: SarMaterialOption; onSelect: (material?: SarMaterialOption) => void }) {
  const [search, setSearch] = useState("");
  const id = useId();
  const query = search.trim();
  const catalog = useQuery({
    queryKey: [path, "materials", query],
    queryFn: () => api<SarMaterialOption[]>("GET", `${path}/materials?q=${encodeURIComponent(query)}`),
    enabled: !selected && query.length > 0,
  });
  if (selected) return (
    <div className="flex min-w-0 items-center justify-between gap-2">
      <p className="min-w-0 text-sm break-words">{label} · {selected.code} · {selected.name}</p>
      <Button type="button" variant="outline" size="sm" onClick={() => { setSearch(""); onSelect(undefined); }} aria-label={`Change ${label.toLowerCase()}`}>Change</Button>
    </div>
  );
  return (
    <div className="grid min-w-0 gap-1 text-sm">
      <label htmlFor={id}>{label}</label>
      <Input id={id} type="search" maxLength={100} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by code or name" onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} />
      {query && catalog.isFetching && <p role="status">Searching…</p>}
      {query && catalog.isError && <p role="alert" className="text-destructive">Could not load the material catalog.</p>}
      {query && catalog.data?.length === 0 && <p className="text-muted-foreground">No matching materials.</p>}
      {query && !!catalog.data?.length && <ul className="max-h-40 divide-y overflow-auto rounded-md border">
        {catalog.data.map((material) => <li key={material.id}>
          <button className="w-full px-2 py-2 text-left break-words hover:bg-muted" type="button" onClick={() => onSelect(material)}>{material.code} · {material.name}</button>
        </li>)}
      </ul>}
    </div>
  );
}
