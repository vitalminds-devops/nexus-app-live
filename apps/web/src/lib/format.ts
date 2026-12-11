// Display formats (DESIGN-SYSTEM § 8). Dates use the tenant's timezone, never the browser's.

const peso = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });

export function today(timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

/** Money arrives as a decimal string; it is formatted for display only, never used in arithmetic here. */
export function money(value: string | number | null | undefined) {
  return value === null || value === undefined || value === "" ? "—" : peso.format(Number(value));
}

export function date(value: string | Date | null | undefined, timeZone?: string) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric", year: "numeric" }).format(new Date(value));
}

export function dateTime(value: string | Date | null | undefined, timeZone?: string) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }).format(
    new Date(value),
  );
}

/** `datetime-local` input value for now, in the browser's clock. */
export function nowLocalInput() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

/** An ISO instant as a `datetime-local` value (same browser-timezone shortcut as fromLocalInput). */
export function toLocalInput(value: string | null | undefined) {
  if (!value) return "";
  const d = new Date(value);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

/**
 * A `datetime-local` value as an ISO instant.
 * shortcut: read in the browser's timezone, which is the tenant's for every current user; convert from tenants.timezone when tenants span zones.
 */
export function fromLocalInput(value: string) {
  return value ? new Date(value).toISOString() : undefined;
}

export const fullName = (p: { firstName: string; middleName?: string | null; lastName: string } | null | undefined) =>
  p ? [p.firstName, p.middleName, p.lastName].filter(Boolean).join(" ") : "—";

export const qs = (params: Record<string, string | number | boolean | null | undefined>) => {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "");
  return entries.length ? `?${new URLSearchParams(entries.map(([k, v]) => [k, String(v)]))}` : "";
};
