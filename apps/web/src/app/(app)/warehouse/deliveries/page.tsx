"use client";

import { Boxes, Plus, Undo2, Warehouse, FileText } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useRef, useState } from "react";
import { CursorPager, PAGE_SIZE, useCursor } from "@/components/cursor-pager";
import { FacetFilter } from "@/components/facet-filter";
import { KpiStrip } from "@/components/kpi-strip";
import { ListToolbar } from "@/components/list-toolbar";
import { PageHeader } from "@/components/page-header";
import { RowActions } from "@/components/row-actions";
import { StatusGlyph } from "@/components/status-glyph";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";
import { DELIVERY_ACCEPT, useDeliveryUpload } from "@/components/warehouse/delivery-upload";
import { ListTable, OpenLink } from "@/components/warehouse/list-table";
import { LoadError } from "@/components/warehouse/list-parts";
import { ReverseDeliveryDialog } from "@/components/warehouse/reverse-delivery";
import { date, fullName, qs } from "@/lib/format";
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
  const params = useSearchParams();
  const locationId = params.get("locationId") ?? undefined;
  const cursor = useCursor();
  const list = useWarehouseQuery<Delivery[]>("/deliveries", { locationId, after: cursor.after, limit: PAGE_SIZE });
  const upload = useDeliveryUpload();
  const picker = useRef<HTMLInputElement>(null);
  const uploadFor = useRef<string | null>(null);
  // Kept after it closes so the dialog can return focus.
  const [reverse, setReverse] = useState<{ delivery: Delivery; open: boolean } | null>(null);
  // After a reversal the row has no actions left: focus goes to the table region.
  const after = useRef<HTMLDivElement>(null);
  const canCreate = can(me, "WAREHOUSE", "C");
  const canReverse = can(me, "WAREHOUSE", "U");
  const rows = list.data;
  const listQuery = qs({ locationId });
  const actions = canCreate || canReverse;

  const count = rows?.length;
  const reversedN = rows?.filter((d) => d.reversal).length ?? 0;
  // KPIs read the loaded page; tenant-wide numbers come with the summary endpoints.
  const kpis = [
    { icon: Boxes, label: "Deliveries", value: count ?? 0, note: "On this page" },
    { icon: Undo2, label: "Reversed", value: reversedN, note: "On this page" },
    { icon: Warehouse, label: "Locations", value: new Set(rows?.map((d) => d.locationId)).size, note: "On this page" },
    { icon: FileText, label: "With MRF no.", value: rows?.filter((d) => d.mrfNumber).length ?? 0, note: "On this page" },
  ];

  return (
    <div>
      <PageHeader
        title="Deliveries"
        count={count === undefined ? undefined : `${count} deliveries on this page`}
        description="Stock received into a warehouse, with its documents."
        actions={
          canCreate && (
            <Button asChild className="rounded-full">
              <Link href="/warehouse/deliveries/new">
                <Plus /> New delivery
              </Link>
            </Button>
          )
        }
      />
      <KpiStrip items={kpis} loading={list.isPending} />
      <ListToolbar
        facets={
          <FacetFilter
            label="Location"
            value={locationId}
            onChange={(v) => {
              cursor.reset();
              router.replace(`/warehouse/deliveries${qs({ locationId: v })}`, { scroll: false });
            }}
            options={refs.locationList.map((l) => ({ value: l.id, label: l.name }))}
          />
        }
      />
      <input
        ref={picker}
        type="file"
        accept={DELIVERY_ACCEPT}
        className="hidden"
        aria-hidden
        tabIndex={-1}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file && uploadFor.current) upload.mutate({ id: uploadFor.current, file });
          e.target.value = "";
        }}
      />
      {list.isError ? (
        <LoadError error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <>
          <div ref={after} tabIndex={-1} className="outline-none">
            <ListTable label="Deliveries table" columns={["Date", "Location", "MRF no.", "Shipping no.", "Created by"]} actions={actions} min={760} pending={list.isPending} empty={rows?.length === 0 ? (locationId ? "No delivery matches this location." : "No deliveries yet.") : undefined}>
              {rows?.map((d) => {
                const href = `/warehouse/deliveries/${d.id}${listQuery ? `?list=${encodeURIComponent(listQuery.slice(1))}` : ""}`;
                const name = `delivery ${date(d.deliveryDate, "UTC")}`;
                return (
                  <TableRow key={d.id} className="cursor-pointer" onClick={() => router.push(href)}>
                    <TableCell className="pl-4 whitespace-nowrap">
                      {/* a calendar day, stored at UTC midnight */}
                      <OpenLink href={href}>{date(d.deliveryDate, "UTC")}</OpenLink>
                      {d.reversal && (
                        <span className="ml-3 align-middle">
                          <StatusGlyph shape="return" tone="danger">Reversed</StatusGlyph>
                        </span>
                      )}
                    </TableCell>
                    <TableCell>{refs.locations.get(d.locationId)?.name ?? "—"}</TableCell>
                    <TableCell>{d.mrfNumber ?? "—"}</TableCell>
                    <TableCell>{d.shippingNumber ?? "—"}</TableCell>
                    <TableCell className={actions ? undefined : "pr-4"}>{fullName(d.createdBy)}</TableCell>
                    {actions && (
                      <TableCell className="pr-3 text-right">
                        {!d.reversal && (
                          <RowActions
                            name={name}
                            primary={canCreate ? { label: "Upload", onSelect: () => { uploadFor.current = d.id; picker.current?.click(); } } : undefined}
                            menu={canReverse ? [{ label: "Reverse delivery", destructive: true, onSelect: () => setReverse({ delivery: d, open: true }) }] : []}
                          />
                        )}
                      </TableCell>
                    )}
                  </TableRow>
                );
              })}
            </ListTable>
          </div>
          <CursorPager cursor={cursor} rows={rows} />
        </>
      )}
      {reverse && <ReverseDeliveryDialog delivery={reverse.delivery} focusAfterSuccess={after} open={reverse.open} onOpenChange={(open) => setReverse((r) => r && { ...r, open })} />}
    </div>
  );
}
