"use client";

import { CalendarDays } from "lucide-react";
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
          selected={selected}
          defaultMonth={selected}
          autoFocus
          disabled={disabled}
          {...(years ? { captionLayout: "dropdown" as const, startMonth: new Date(years[0], 0), endMonth: new Date(years[1], 11), components: { Dropdown: CaptionSelect } } : {})}
          onSelect={(d) => d && set(format(d))}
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
