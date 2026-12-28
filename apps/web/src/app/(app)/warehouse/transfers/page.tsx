"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { CursorPager, PAGE_SIZE, useCursor } from "@/components/cursor-pager";
import { DatePicker } from "@/components/date-picker";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { LoadError } from "@/components/warehouse/list-parts";
import { TransferSheet } from "@/components/warehouse/transfer-sheet";
import { useRowOpener } from "@/lib/focus";
import { dateTime, fullName } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";
import { useRefs, useWarehouseQuery, type Transfer } from "@/lib/warehouse";

export default function TransfersPage() {
  // useSearchParams needs a Suspense boundary for static rendering.
  return (
    <Suspense>
      <Transfers />
    </Suspense>
  );
}

function Transfers() {
  const me = useMe();
  const refs = useRefs();
  const tz = me.tenant?.timezone;
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  // The open transfer lives in the URL so Movements and the new-transfer page can link straight to it.
  const openId = params.get("open");
  const [fromLocationId, setFromLocationId] = useState("");
  const [toLocationId, setToLocationId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const cursor = useCursor();
  // A sheet opened from a link has no row opener: fall back to its row, then the first filter.
  const lastOpen = useRef<string | null>(null);
  useEffect(() => {
    if (openId) lastOpen.current = openId;
  }, [openId]);
  const opener = useRowOpener(() => document.getElementById(`transfer-${lastOpen.current}`) ?? document.getElementById("transfers-from"));
  const list = useWarehouseQuery<Transfer[]>("/transfers", {
    fromLocationId: fromLocationId || undefined,
    toLocationId: toLocationId || undefined,
    from: from || undefined,
    to: to || undefined,
    after: cursor.after,
    limit: PAGE_SIZE,
  });
  const filtered = !!(fromLocationId || toLocationId || from || to);

  const open = (id: string | null) => router.replace(id ? `${pathname}?open=${id}` : pathname, { scroll: false });
  const locationFilter = (id: string, label: string, all: string, value: string, set: (v: string) => void) => (
    <NativeSelect
      id={id}
      aria-label={label}
      value={value}
      onChange={(e) => {
        set(e.target.value);
        cursor.reset();
      }}
      className="max-w-56"
    >
      <NativeSelectOption value="">{all}</NativeSelectOption>
      {refs.locationList.map((l) => (
        <NativeSelectOption key={l.id} value={l.id}>
          {l.name}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );

  return (
    <div>
      <PageHeader
        title="Transfers"
        description="Stock moved between locations."
        actions={
          can(me, "WAREHOUSE", "C") && (
            <Button asChild>
              <Link href="/warehouse/transfers/new">
                <Plus /> New transfer
              </Link>
            </Button>
          )
        }
      />
      <div className="mb-4 flex flex-wrap gap-3">
        {locationFilter("transfers-from", "From location", "All source locations", fromLocationId, setFromLocationId)}
        {locationFilter("transfers-to", "To location", "All destinations", toLocationId, setToLocationId)}
        <DatePicker
          label="From date"
          value={from}
          max={to || undefined}
          clearable
          onChange={(d) => {
            setFrom(d);
            cursor.reset();
          }}
        />
        <DatePicker
          label="To date"
          value={to}
          min={from || undefined}
          clearable
          onChange={(d) => {
            setTo(d);
            cursor.reset();
          }}
        />
      </div>
      {list.isError ? (
        <LoadError error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <>
          <Card className="overflow-hidden p-0">
            <Table className="min-w-[720px]">
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Date</TableHead>
                  <TableHead>From</TableHead>
                  <TableHead>To</TableHead>
                  <TableHead>Remarks</TableHead>
                  <TableHead className="pr-4">Created by</TableHead>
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
                {list.data?.map((t) => (
                  <TableRow
                    key={t.id}
                    data-state={openId === t.id ? "selected" : undefined}
                    aria-current={openId === t.id ? "true" : undefined}
                    className="cursor-pointer"
                    onClick={(e) => {
                      opener.remember(e.currentTarget);
                      open(t.id);
                    }}
                  >
                    <TableCell className="pl-4 whitespace-nowrap">
                      <button type="button" id={`transfer-${t.id}`} aria-pressed={openId === t.id} onClick={() => open(t.id)} className="rounded-sm text-left font-medium focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none">
                        {dateTime(t.createdAt, tz)}
                      </button>
                    </TableCell>
                    <TableCell>{t.fromLocation.name}</TableCell>
                    <TableCell>{t.toLocation.name}</TableCell>
                    <TableCell className="max-w-64 truncate">{t.remarks || "—"}</TableCell>
                    <TableCell className="pr-4">{fullName(t.createdBy)}</TableCell>
                  </TableRow>
                ))}
                {list.data?.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={5} className="py-12 text-center text-muted-foreground">
                      {filtered ? "No transfer matches these filters." : "No transfers yet."}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </Card>
          <CursorPager cursor={cursor} rows={list.data} />
        </>
      )}
      <TransferSheet id={openId} onClose={() => open(null)} returnFocus={opener.restore} />
    </div>
  );
}
