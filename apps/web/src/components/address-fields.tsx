"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Field } from "@/components/customer-form";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { qs } from "@/lib/format";
import type { Customer } from "@/lib/types";

type Address = Pick<Customer, "province" | "city" | "barangay" | "street" | "provinceCode" | "cityCode" | "barangayCode">;

function useLocations(parent: string, enabled = true) {
  return useQuery({
    queryKey: ["locations", parent],
    queryFn: () => api<{ code: string; name: string }[]>("GET", `/locations${qs({ parent })}`),
    enabled,
    staleTime: Infinity,
  });
}

/**
 * Province → city → barangay pickers (PSGC) and street. Posts provinceCode, cityCode, barangayCode and street.
 * Provinces are the tenant's service area; the API checks the chain again.
 */
export type AddressErrors = Partial<Record<"provinceCode" | "cityCode" | "barangayCode" | "street", string>>;

/** `errors`: client-side messages shown under each field (DESIGN-SYSTEM § 11). */
export function AddressFields({ value, className = "", errors = {} }: { value?: Address; className?: string; errors?: AddressErrors }) {
  const invalid = (id: keyof AddressErrors) => (errors[id] ? { "aria-invalid": true, "aria-describedby": `${id}-error` } : {});
  const [province, setProvince] = useState(value?.provinceCode ?? "");
  const [city, setCity] = useState(value?.cityCode ?? "");
  const [barangay, setBarangay] = useState(value?.barangayCode ?? "");
  const provinces = useLocations("");
  const cities = useLocations(province, !!province);
  const barangays = useLocations(city, !!city);
  // Imported addresses are text only until someone picks them from the lists.
  const legacy = value && !value.provinceCode && [value.barangay, value.city, value.province].filter(Boolean).join(", ");

  // `needs` = the parent level's label while it is still empty.
  const picker = (id: keyof AddressErrors, label: string, v: string, set: (v: string) => void, list: ReturnType<typeof useLocations>, needs?: string) => (
    <Field label={label} htmlFor={id} className={className} error={errors[id]}>
      <NativeSelect id={id} name={id} value={v} onChange={(e) => set(e.target.value)} disabled={!!needs} className="w-full!" {...invalid(id)}>
        <NativeSelectOption value="">{needs ? `Pick a ${needs} first` : list.isPending ? "Loading…" : "Select…"}</NativeSelectOption>
        {list.data?.map((l) => (
          <NativeSelectOption key={l.code} value={l.code}>
            {l.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </Field>
  );

  return (
    <>
      {legacy && <p className="text-sm text-muted-foreground sm:col-span-full">Saved address: {legacy}. Pick it from the lists to update it.</p>}
      {picker("provinceCode", "Province", province, (v) => (setProvince(v), setCity(""), setBarangay("")), provinces)}
      {picker("cityCode", "City / municipality", city, (v) => (setCity(v), setBarangay("")), cities, province ? undefined : "province")}
      {picker("barangayCode", "Barangay", barangay, setBarangay, barangays, city ? undefined : "city")}
      <Field label="Street" htmlFor="street" className={className} error={errors.street}>
        <Input id="street" name="street" defaultValue={value?.street ?? ""} placeholder="House no., street, subdivision" {...invalid("street")} />
      </Field>
    </>
  );
}
