"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { CursorPager, PAGE_SIZE, useCursor } from "@/components/cursor-pager";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DeliverySheet } from "@/components/warehouse/delivery-sheet";
import { LoadError } from "@/components/warehouse/list-parts";
import { useRowOpener } from "@/lib/focus";
import { date, fullName } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";
import { useRefs, useWarehouseQuery, type Delivery } from "@/lib/warehouse";

export default function DeliveriesPage() {
  // useSearchParams needs a Suspense boundary for static rendering.
  return (
    <Suspense>
      <Deliveries />
    </Suspense>
  );
}

function Deliveries() {
  const me = useMe();
  const refs = useRefs();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  // The open delivery lives in the URL so Movements and the new-delivery page can link straight to it.
  const openId = params.get("open");
  const [locationId, setLocationId] = useState("");
  const cursor = useCursor();
  // A sheet opened from a link (New delivery, Movements) has no row opener: fall back to its row, then the filter.
  const lastOpen = useRef<string | null>(null);
  useEffect(() => {
    if (openId) lastOpen.current = openId;
  }, [openId]);
  const opener = useRowOpener(() => document.getElementById(`delivery-${lastOpen.current}`) ?? document.getElementById("deliveries-location"));
  const list = useWarehouseQuery<Delivery[]>("/deliveries", { locationId: locationId || undefined, after: cursor.after, limit: PAGE_SIZE });

  const open = (id: string | null) => router.replace(id ? `${pathname}?open=${id}` : pathname, { scroll: false });

  return (
    <div>
      <PageHeader
        title="Deliveries"
        description="Stock received into a warehouse, with its documents."
        actions={
          can(me, "WAREHOUSE", "C") && (
            <Button asChild>
              <Link href="/warehouse/deliveries/new">
                <Plus /> New delivery
              </Link>
            </Button>
          )
        }
      />
      <div className="mb-4 flex flex-wrap gap-3">
        <NativeSelect
          id="deliveries-location"
          aria-label="Location"
          value={locationId}
          onChange={(e) => {
            setLocationId(e.target.value);
            cursor.reset();
          }}
          className="max-w-56"
        >
          <NativeSelectOption value="">All locations</NativeSelectOption>
          {refs.locationList.map((l) => (
            <NativeSelectOption key={l.id} value={l.id}>
              {l.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      {list.isError ? (
        <LoadError error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <>
          <Card className="overflow-hidden p-0">
            <Table className="min-w-[640px]">
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Date</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead>MRF no.</TableHead>
                  <TableHead>Shipping no.</TableHead>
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
                {list.data?.map((d) => (
                  <TableRow key={d.id} data-state={openId === d.id ? "selected" : undefined} aria-current={openId === d.id ? "true" : undefined} className="cursor-pointer" onClick={(e) => {
                    opener.remember(e.currentTarget);
                    open(d.id);
                  }}>
                    <TableCell className="pl-4 whitespace-nowrap">
                      <button type="button" id={`delivery-${d.id}`} aria-pressed={openId === d.id} onClick={() => open(d.id)} className="rounded-sm text-left font-medium focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none">
                        {/* a calendar day, stored at UTC midnight */}
                        {date(d.deliveryDate, "UTC")}
                      </button>
                      {d.reversal && (
                        <span className="ml-2 align-middle">
                          <StatusBadge tone="danger">Reversed</StatusBadge>
                        </span>
                      )}
                    </TableCell>
                    <TableCell>{refs.locations.get(d.locationId)?.name ?? "—"}</TableCell>
                    <TableCell>{d.mrfNumber ?? "—"}</TableCell>
                    <TableCell>{d.shippingNumber ?? "—"}</TableCell>
                    <TableCell className="pr-4">{fullName(d.createdBy)}</TableCell>
                  </TableRow>
                ))}
                {list.data?.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={5} className="py-12 text-center text-muted-foreground">
                      {locationId ? "No delivery matches this location." : "No deliveries yet."}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </Card>
          <CursorPager cursor={cursor} rows={list.data} />
        </>
      )}
      <DeliverySheet id={openId} onClose={() => open(null)} returnFocus={opener.restore} />
    </div>
  );
}
