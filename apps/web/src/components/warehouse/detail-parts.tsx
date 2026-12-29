"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";

const TAB = "flex-none gap-2 px-3 data-active:border-transparent group-data-horizontal/tabs:after:bottom-[-1px]";

/** The page tabs of a detail or new page (spec rules 9 and 10). Controlled when `value` is given. */
export function PageTabs({ label, tabs, value, onValueChange }: { label: string; tabs: { value: string; label: string; content: ReactNode }[]; value?: string; onValueChange?: (v: string) => void }) {
  return (
    <Tabs {...(value === undefined ? { defaultValue: tabs[0]?.value } : { value, onValueChange })} className="gap-0">
      <TabsList variant="line" aria-label={label} className="group-data-horizontal/tabs:h-11 mb-4 w-full justify-start gap-0 overflow-x-auto overflow-y-hidden border-b px-0 py-0 [scrollbar-width:none]">
        {tabs.map((t) => (
          <TabsTrigger key={t.value} value={t.value} className={TAB}>
            {t.label}
          </TabsTrigger>
        ))}
      </TabsList>
      {tabs.map((t) => (
        <TabsContent key={t.value} value={t.value}>
          {t.content}
        </TabsContent>
      ))}
    </Tabs>
  );
}

/** A history timeline: newest first, each with what happened and who/when. */
export function History({ items }: { items: { title: string; meta: string }[] }) {
  return (
    <Card className="p-5">
      <ol className="space-y-4">
        {items.map((h, i) => (
          <li key={`${i}-${h.title}`} className="flex gap-3 text-sm">
            <span aria-hidden className="mt-1.5 size-2 shrink-0 rounded-full bg-foreground/60" />
            <span>
              <span className="font-medium">{h.title}</span>
              <br />
              <span className="text-muted-foreground">{h.meta}</span>
            </span>
          </li>
        ))}
      </ol>
    </Card>
  );
}

/** What ranges the Date facet offers (spec rule 3). */
export const DATE_PRESETS = [
  { value: "today", label: "Today" },
  { value: "week", label: "Last 7 days" },
  { value: "month", label: "This month" },
] as const;
export type DatePreset = (typeof DATE_PRESETS)[number]["value"];

/** Calendar days in the tenant's timezone, inclusive, for the `from`/`to` of the API. `day` is today as `YYYY-MM-DD`. */
export function presetRange(preset: DatePreset | undefined, day: string): { from?: string; to?: string } {
  if (!preset) return {};
  if (preset === "today") return { from: day, to: day };
  if (preset === "month") return { from: `${day.slice(0, 7)}-01`, to: day };
  const start = new Date(Date.parse(day) - 6 * 86_400_000);
  return { from: start.toISOString().slice(0, 10), to: day };
}

/** The foot of a New page (spec rule 10): what is missing, Cancel, and one filled pill that is grey and `aria-disabled` until the step is valid. */
export function NewFooter({ hint, problem, cancelHref, label, disabled, submit, onClick }: { hint: string; problem?: boolean; cancelHref: string; label: string; disabled: boolean; submit?: boolean; onClick?: () => void }) {
  return (
    <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
      <p className={`mr-auto text-sm ${problem ? "text-destructive" : "text-muted-foreground"}`} aria-live="polite">
        {hint}
      </p>
      <Button variant="outline" className="rounded-full" asChild>
        <Link href={cancelHref}>Cancel</Link>
      </Button>
      <Button
        type={submit ? "submit" : "button"}
        className="rounded-full aria-disabled:cursor-not-allowed aria-disabled:bg-muted aria-disabled:text-muted-foreground aria-disabled:hover:bg-muted"
        aria-disabled={disabled || undefined}
        onClick={(e) => {
          // A grey pill ignores Enter and click, including a submit.
          if (disabled) e.preventDefault();
          else onClick?.();
        }}
      >
        {label}
      </Button>
    </div>
  );
}
