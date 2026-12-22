"use client";

import { CalendarDays, X } from "lucide-react";
import { useState, type ChangeEvent } from "react";
import type { DropdownProps, Matcher } from "react-day-picker";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { date as formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

/** `YYYY-MM-DD` as a local calendar date (never through UTC, so the day cannot shift). */
function parse(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function format(d: Date) {
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
}

/** The Calendar's month and year choosers as shadcn Selects (its own are native). */
function CaptionSelect({ options, value, onChange, "aria-label": label }: DropdownProps) {
  return (
    <Select value={String(value)} onValueChange={(v) => onChange?.({ target: { value: v } } as ChangeEvent<HTMLSelectElement>)}>
      <SelectTrigger size="sm" aria-label={label} className="relative z-10 w-auto gap-1">
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="max-h-60">
        {options?.map((o) => (
          <SelectItem key={o.value} value={String(o.value)} disabled={o.disabled}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

interface DatePickerProps {
  /** Controlled value (`YYYY-MM-DD`, "" for none). Leave out and use `defaultValue` inside a form. */
  value?: string;
  defaultValue?: string;
  onChange?: (day: string) => void;
  /** Accessible name when there is no visible `<Label htmlFor={id}>`. */
  label?: string;
  id?: string;
  /** Submits the day with the form (a hidden input), as the native date input did. */
  name?: string;
  min?: string;
  max?: string;
  /** Adds a Clear action, for an optional day. */
  clearable?: boolean;
  /** Year range for fields far from today (a birthday): shows the Calendar's month and year dropdowns. */
  years?: [number, number];
  /** Shown while no day is chosen. */
  placeholder?: string;
  className?: string;
}

/** A calendar day (`YYYY-MM-DD`) chosen from a popover calendar: the shadcn Popover + Calendar pattern. */
export function DatePicker({ value, defaultValue = "", onChange, label, id, name, min, max, clearable, years, placeholder = "Pick a day", className }: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const [inner, setInner] = useState(defaultValue);
  const current = value ?? inner;
  const selected = current ? parse(current) : undefined;
  const shown = current ? formatDate(current, "UTC") : "";
  const set = (day: string) => {
    setInner(day);
    onChange?.(day);
    setOpen(false);
  };
  const disabled: Matcher[] = [];
  if (min) disabled.push({ before: parse(min) });
  if (max) disabled.push({ after: parse(max) });
  return (
    <Popover open={open} onOpenChange={setOpen}>
      {name && <input type="hidden" name={name} value={current} />}
      <PopoverTrigger asChild>
        {/* A Button inside a form submits it unless it says otherwise. */}
        <Button
          type="button"
          id={id}
          variant="outline"
          aria-label={label ? (shown ? `${label}, ${shown}` : label) : undefined}
          className={cn("justify-start gap-2 font-normal tabular-nums", !shown && "text-muted-foreground", className)}
        >
          <CalendarDays aria-hidden className="text-muted-foreground" />
          {shown || placeholder}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          required
          selected={selected}
          defaultMonth={selected}
          autoFocus
          disabled={disabled}
          {...(years ? { captionLayout: "dropdown" as const, startMonth: new Date(years[0], 0), endMonth: new Date(years[1], 11), components: { Dropdown: CaptionSelect } } : {})}
          onSelect={(d) => set(format(d))}
        />
        {clearable && current && (
          <div className="border-t p-2">
            <Button type="button" variant="ghost" size="sm" className="w-full" onClick={() => set("")}>
              Clear
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

const HOURS = Array.from({ length: 12 }, (_, i) => String(i + 1));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, "0"));

/** `HH:mm` (24 h) as the 12 h parts the Selects show. */
function parts(time: string) {
  if (!time) return { h: "", m: "", p: "" };
  const [h, m] = time.split(":").map(Number);
  return { h: String(h % 12 || 12), m: String(m).padStart(2, "0"), p: h >= 12 ? "PM" : "AM" };
}

function join(h: string, m: string, p: string) {
  return `${String((Number(h) % 12) + (p === "PM" ? 12 : 0)).padStart(2, "0")}:${m}`;
}

interface TimePickerProps {
  /** Controlled `HH:mm` (24 h), "" for none. Leave out and use `defaultValue` inside a form. */
  value?: string;
  defaultValue?: string;
  onChange?: (time: string) => void;
  /** Submits the time with the form (a hidden input). */
  name?: string;
  /** Goes on the hour Select, so a `<Label htmlFor>` names the field. */
  id?: string;
  clearable?: boolean;
  disabled?: boolean;
  className?: string;
}

/** A time of day as shadcn Selects (hour, minute, AM/PM), submitted as `HH:mm`. Choosing one part fills the rest with 9:00 AM. */
export function TimePicker({ value, defaultValue = "", onChange, name, id, clearable, disabled, className }: TimePickerProps) {
  const [inner, setInner] = useState(defaultValue);
  const current = value ?? inner;
  const t = parts(current);
  const set = (time: string) => {
    setInner(time);
    onChange?.(time);
  };
  const change = (patch: Partial<typeof t>) => set(join(patch.h ?? (t.h || "9"), patch.m ?? (t.m || "00"), patch.p ?? (t.p || "AM")));
  const select = (key: "h" | "m" | "p", items: string[], label: string, triggerId?: string) => (
    <Select value={t[key]} onValueChange={(v) => change({ [key]: v })} disabled={disabled}>
      <SelectTrigger id={triggerId} aria-label={triggerId ? undefined : label} className="w-auto gap-1 tabular-nums">
        <SelectValue placeholder="--" />
      </SelectTrigger>
      <SelectContent className="max-h-60">
        {items.map((item) => (
          <SelectItem key={item} value={item}>
            {item}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
  return (
    <div className={cn("flex items-center gap-1", className)}>
      {name && <input type="hidden" name={name} value={current} />}
      {select("h", HOURS, "Hour", id)}
      <span aria-hidden className="text-muted-foreground">:</span>
      {select("m", MINUTES, "Minute")}
      {select("p", ["AM", "PM"], "AM or PM")}
      {clearable && current && (
        <Button type="button" variant="ghost" size="icon" aria-label="Clear time" onClick={() => set("")}>
          <X />
        </Button>
      )}
    </div>
  );
}

interface DateTimePickerProps {
  /** Controlled `YYYY-MM-DDTHH:mm` (what a datetime-local input held), "" for none. */
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  name?: string;
  /** Goes on the day button, so a `<Label htmlFor>` names the field. */
  id?: string;
  /** Earliest day (`YYYY-MM-DD` or a full value); the time is not limited. */
  min?: string;
  clearable?: boolean;
  className?: string;
}

/** A day and a time of day: DatePicker plus TimePicker, in the `YYYY-MM-DDTHH:mm` form the datetime-local input used. */
export function DateTimePicker({ value, defaultValue = "", onChange, name, id, min, clearable, className }: DateTimePickerProps) {
  const [inner, setInner] = useState(defaultValue);
  const current = value ?? inner;
  const [day = "", time = ""] = current.split("T");
  const set = (d: string, t: string) => {
    const next = d ? `${d}T${t || "09:00"}` : "";
    setInner(next);
    onChange?.(next);
  };
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      {name && <input type="hidden" name={name} value={current} />}
      <DatePicker id={id} value={day} onChange={(d) => set(d, time)} min={min?.slice(0, 10)} clearable={clearable} className="min-w-40 flex-1" />
      <TimePicker value={time} onChange={(t) => set(day, t)} disabled={!day} />
    </div>
  );
}
