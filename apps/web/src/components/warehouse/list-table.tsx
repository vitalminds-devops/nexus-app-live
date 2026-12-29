"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ScrollableTable } from "@/components/scrollable-table";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "cn";

type Column = string | { label: string; right?: boolean };

/** The warehouse list table (spec rule 4): tinted header, loading rows, an empty line. `actions` adds the unlabelled actions column. */
export function ListTable({ label, columns, actions, min = 760, pending, empty, children }: { label: string; columns: Column[]; actions?: boolean; min?: number; pending: boolean; empty?: string; children: ReactNode }) {
  const cols = columns.length + (actions ? 1 : 0);
  return (
    <Card className="overflow-hidden p-0">
      <ScrollableTable label={label} style={{ minWidth: min }}>
        <TableHeader className="bg-muted/40">
          <TableRow>
            {columns.map((c, i) => {
              const { label: text, right } = typeof c === "string" ? { label: c, right: false } : c;
              return (
                <TableHead key={text} className={cn(i === 0 && "h-10 pl-4", i === columns.length - 1 && !actions && "pr-4", right && "text-right")}>
                  {text}
                </TableHead>
              );
            })}
            {actions && (
              <TableHead className="w-12 pr-4">
                <span className="sr-only">Actions</span>
              </TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {pending &&
            Array.from({ length: 5 }, (_, i) => (
              <TableRow key={i}>
                <TableCell colSpan={cols} className="pl-4">
                  <Skeleton className="h-8 w-full" />
                </TableCell>
              </TableRow>
            ))}
          {children}
          {empty && (
            <TableRow>
              <TableCell colSpan={cols} className="py-12 text-center text-muted-foreground">
                {empty}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </ScrollableTable>
    </Card>
  );
}

const OPEN = "rounded-sm font-medium underline-offset-4 hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none";

/** The main column of a row: a focusable link to the detail page (Enter opens it; the row click does the same). */
export function OpenLink({ href, children, mono }: { href: string; children: ReactNode; mono?: boolean }) {
  return (
    <Link href={href} data-open-row className={cn(OPEN, mono && "font-mono text-[13px]")} onClick={(e) => e.stopPropagation()}>
      {children}
    </Link>
  );
}
