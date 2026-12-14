"use client";

import { DECLARATION_CATEGORY_LABEL } from "@nexus/shared";
import { X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { CursorPager, PAGE_SIZE, useCursor } from "@/components/cursor-pager";
import { PageHeader } from "@/components/page-header";
import { DeclarationFiles, DeclarationItems } from "@/components/tool-declaration";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { InlineError, LoadError } from "@/components/warehouse/list-parts";
import { plural } from "@/components/warehouse/undo-usage";
import { useIsLarge } from "@/hooks/use-mobile";
import { useRowOpener } from "@/lib/focus";
import { date, dateTime, fullName } from "@/lib/format";
import { useMe } from "@/lib/session";
import type { Person, ToolDeclaration } from "@/lib/types";
import { useWarehouseQuery } from "@/lib/warehouse";

const panelLabel = "text-[13px] font-semibold uppercase tracking-[0.04em] text-muted-foreground";

/** Defective and missing counts across the declaration's tools: what staff follow up on. */
function flags(d: ToolDeclaration) {
  const defective = d.items.reduce((s, i) => s + i.defective, 0);
  const missing = d.items.reduce((s, i) => s + i.missing, 0);
  return [defective && `${defective} defective`, missing && `${missing} missing`].filter(Boolean).join(" · ");
}

export default function ToolDeclarationsPage() {
  // useSearchParams needs a Suspense boundary for static rendering.
  return (
    <Suspense>
      <DeclarationList />
    </Suspense>
  );
}

/** Staff view of technician tool declarations (Inventory W11, I-F15): who declared what, with the evidence. Read-only. */
function DeclarationList() {
  const me = useMe();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const technicianId = params.get("technicianId") ?? "";
  const cursor = useCursor();
  const [selected, setSelected] = useState<ToolDeclaration | null>(null);
  const large = useIsLarge();
  const opener = useRowOpener(() => document.getElementById("declaration-technician"));
  const close = () => {
    setSelected(null);
    if (large) opener.restore();
  };
  const tz = me.tenant?.timezone;
  const technicians = useWarehouseQuery<Person[]>("/tool-declarations/technicians");
  const list = useWarehouseQuery<ToolDeclaration[]>("/tool-declarations", { technicianId: technicianId || undefined, after: cursor.after, limit: PAGE_SIZE });

  const setTechnician = (value: string) => {
    const next = new URLSearchParams(params.toString());
    if (value) next.set("technicianId", value);
    else next.delete("technicianId");
    cursor.reset();
    setSelected(null);
    router.replace(`${pathname}${next.size ? `?${next}` : ""}`);
  };

  const panel = selected && <DeclarationPanel declaration={selected} onClose={close} />;

  return (
    <div className="flex gap-6">
      <div className="min-w-0 flex-1">
        <PageHeader title="Tool declarations" description="The tools each technician says they hold, with photo or PDF evidence." />
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <NativeSelect id="declaration-technician" aria-label="Technician" value={technicianId} onChange={(e) => setTechnician(e.target.value)} className="max-w-64">
            <NativeSelectOption value="">All technicians</NativeSelectOption>
            {technicians.data?.map((t) => (
              <NativeSelectOption key={t.id} value={t.id}>
                {fullName(t)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          {technicians.isError && <InlineError error={technicians.error} onRetry={() => void technicians.refetch()} focusAfter={() => document.getElementById("declaration-technician")} />}
        </div>
        {list.isError ? (
          <LoadError error={list.error} onRetry={() => void list.refetch()} />
        ) : (
          <>
            <Card className="overflow-hidden p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-4">Declared</TableHead>
                    <TableHead>Technician</TableHead>
                    <TableHead className="hidden md:table-cell">Category</TableHead>
                    <TableHead>Tools</TableHead>
                    <TableHead className="hidden pr-4 md:table-cell">Issue date</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {list.isPending &&
                    Array.from({ length: 5 }, (_, i) => (
                      <TableRow key={i}>
                        <TableCell colSpan={5} className="pl-4">
                          <Skeleton className="h-8 w-full" />
                        </TableCell>
                      </TableRow>
                    ))}
                  {list.data?.map((d) => {
                    const on = selected?.id === d.id;
                    const flagged = flags(d);
                    return (
                      <TableRow key={d.id} data-state={on ? "selected" : undefined} aria-current={on ? "true" : undefined} className="cursor-pointer" onClick={(e) => {
                        opener.remember(e.currentTarget);
                        setSelected(d);
                      }}>
                        <TableCell className="pl-4 whitespace-nowrap">
                          <button type="button" onClick={() => setSelected(d)} className="rounded-sm text-left focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none">
                            {dateTime(d.createdAt, tz)}
                          </button>
                        </TableCell>
                        <TableCell className="font-medium">{fullName(d.technician)}</TableCell>
                        <TableCell className="hidden md:table-cell">{DECLARATION_CATEGORY_LABEL[d.category]}</TableCell>
                        <TableCell className="whitespace-nowrap">
                          {plural(d.items.length, "tool")}
                          {flagged && <div className="text-xs text-muted-foreground">{flagged}</div>}
                        </TableCell>
                        {/* issueDate is a calendar day: formatted in UTC so it doesn't shift. */}
                        <TableCell className="hidden pr-4 md:table-cell">{d.issueDate ? date(d.issueDate, "UTC") : "—"}</TableCell>
                      </TableRow>
                    );
                  })}
                  {list.data?.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={5} className="py-12 text-center text-muted-foreground">
                        {technicianId ? "This technician has no declarations." : "No tool declarations yet."}
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </Card>
            <CursorPager cursor={cursor} rows={list.data} />
          </>
        )}
      </div>

      {large ? (
        panel && <aside className="w-90 shrink-0">{panel}</aside>
      ) : (
        <Sheet open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
          <SheetContent
            showCloseButton={false}
            className="overflow-y-auto p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md"
            onCloseAutoFocus={(e) => {
              if (opener.restore()) e.preventDefault();
            }}
          >
            <SheetTitle className="sr-only">Tool declaration</SheetTitle>
            {panel}
          </SheetContent>
        </Sheet>
      )}
    </div>
  );
}

function DeclarationPanel({ declaration: d, onClose }: { declaration: ToolDeclaration; onClose: () => void }) {
  const me = useMe();
  const tz = me.tenant?.timezone;
  const heading = useRef<HTMLHeadingElement>(null);
  const large = useIsLarge();
  // The aside keeps its place on large screens: move focus into it when a declaration is picked.
  useEffect(() => {
    if (large) heading.current?.focus();
  }, [large, d.id]);
  return (
    <Card className="gap-0 p-0 lg:sticky lg:top-8">
      <div className="flex items-start gap-3 p-5">
        <div className="min-w-0 flex-1">
          <h2 ref={heading} tabIndex={-1} className="truncate text-lg font-semibold outline-none">
            {fullName(d.technician)}
          </h2>
          <div className="truncate text-sm text-muted-foreground">{DECLARATION_CATEGORY_LABEL[d.category]}</div>
        </div>
        <Button variant="ghost" size="icon" aria-label="Close" onClick={onClose}>
          <X />
        </Button>
      </div>
      <Section title="Tools">
        <DeclarationItems declaration={d} />
      </Section>
      <Section title="Details">
        <dl className="space-y-2.5 text-sm">
          <Row label="Declared">{dateTime(d.createdAt, tz)}</Row>
          <Row label="Issue date">{d.issueDate ? date(d.issueDate, "UTC") : "—"}</Row>
          <Row label="Remarks">{d.remarks || "—"}</Row>
        </dl>
      </Section>
      <Section title="Files">
        <DeclarationFiles key={d.id} id={d.id} />
      </Section>
    </Card>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t px-5 py-4">
      <h2 className={`${panelLabel} mb-3`}>{title}</h2>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right break-words">{children}</dd>
    </div>
  );
}
