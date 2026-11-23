"use client";

import { SERIAL_STATUSES, SERIAL_STATUS_LABEL, SERIAL_STATUS_TONE } from "@nexus/shared";
import { Search } from "lucide-react";
import { useDeferredValue, useState } from "react";
import { selectClass } from "@/components/customer-form";
import { CursorPager, PAGE_SIZE, useCursor } from "@/components/cursor-pager";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LoadError, MaterialLocationFilters } from "@/components/warehouse/list-parts";
import { useRefs, useWarehouseQuery, type Reel, type Serial } from "@/lib/warehouse";

export default function SerialsPage() {
  return (
    <div>
      <PageHeader title="Serials & reels" description="Every serialized unit and cable reel, and where it is." />
      <Tabs defaultValue="serials">
        <TabsList>
          <TabsTrigger value="serials">Serials</TabsTrigger>
          <TabsTrigger value="reels">Reels</TabsTrigger>
        </TabsList>
        <TabsContent value="serials">
          <Serials />
        </TabsContent>
        <TabsContent value="reels">
          <Reels />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Loading({ cols }: { cols: number }) {
  return Array.from({ length: 5 }, (_, i) => (
    <TableRow key={i}>
      <TableCell colSpan={cols} className="pl-4">
        <Skeleton className="h-8 w-full" />
      </TableCell>
    </TableRow>
  ));
}

function Serials() {
  const refs = useRefs();
  const cursor = useCursor();
  const [search, setSearch] = useState("");
  const serialNo = useDeferredValue(search.trim());
  const [status, setStatus] = useState("");
  const [materialId, setMaterialId] = useState("");
  const [locationId, setLocationId] = useState("");
  const list = useWarehouseQuery<Serial[]>("/serials", {
    serialNo: serialNo || undefined,
    status: status || undefined,
    materialId: materialId || undefined,
    locationId: locationId || undefined,
    after: cursor.after,
    limit: PAGE_SIZE,
  });
  // Every filter change goes back to page 1.
  const set = (fn: (v: string) => void) => (v: string) => {
    fn(v);
    cursor.reset();
  };
  const filtered = !!(serialNo || status || materialId || locationId);

  return (
    <>
      <div className="mb-4 flex flex-wrap gap-3">
        <div className="relative min-w-60 flex-1 sm:max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={search} onChange={(e) => set(setSearch)(e.target.value)} placeholder="Search by serial number" className="h-10 bg-background pl-9" aria-label="Search serial numbers" />
        </div>
        <select aria-label="Status" value={status} onChange={(e) => set(setStatus)(e.target.value)} className={`${selectClass} h-10 w-auto rounded-full`}>
          <option value="">All statuses</option>
          {SERIAL_STATUSES.map((s) => (
            <option key={s} value={s}>
              {SERIAL_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <MaterialLocationFilters materialId={materialId} locationId={locationId} onMaterial={set(setMaterialId)} onLocation={set(setLocationId)} />
      </div>
      {list.isError ? (
        <LoadError error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <>
          <Card className="overflow-hidden p-0">
            <Table className="min-w-[640px]">
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Serial no.</TableHead>
                  <TableHead>Material</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="pr-4">Location</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.isPending && <Loading cols={4} />}
                {list.data?.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="pl-4 font-medium">{s.serialNo}</TableCell>
                    <TableCell>{refs.materials.get(s.materialId)?.code ?? "—"}</TableCell>
                    <TableCell>
                      <StatusBadge tone={SERIAL_STATUS_TONE[s.status]}>{SERIAL_STATUS_LABEL[s.status]}</StatusBadge>
                    </TableCell>
                    <TableCell className="pr-4">{s.locationId ? (refs.locations.get(s.locationId)?.name ?? "—") : "Installed"}</TableCell>
                  </TableRow>
                ))}
                {list.data?.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} className="py-12 text-center text-muted-foreground">
                      {filtered ? "No serial matches these filters." : "No serials yet."}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </Card>
          <CursorPager cursor={cursor} rows={list.data} />
        </>
      )}
    </>
  );
}

function Reels() {
  const refs = useRefs();
  const [materialId, setMaterialId] = useState("");
  const [locationId, setLocationId] = useState("");
  const [page, setPage] = useState(0);
  const list = useWarehouseQuery<Reel[]>("/reels", { materialId: materialId || undefined, locationId: locationId || undefined });
  const rows = list.data ?? [];
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const shown = rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const set = (fn: (v: string) => void) => (v: string) => {
    fn(v);
    setPage(0);
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap gap-3">
        <MaterialLocationFilters materialId={materialId} locationId={locationId} onMaterial={set(setMaterialId)} onLocation={set(setLocationId)} />
      </div>
      {list.isError ? (
        <LoadError error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <>
          <Card className="overflow-hidden p-0">
            <Table className="min-w-[640px]">
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Reel no.</TableHead>
                  <TableHead>Material</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead className="pr-4 text-right">Remaining</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.isPending && <Loading cols={4} />}
                {shown.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="pl-4 font-medium">{r.reelNo}</TableCell>
                    <TableCell>{refs.materials.get(r.materialId)?.code ?? "—"}</TableCell>
                    <TableCell>{refs.locations.get(r.locationId)?.name ?? "—"}</TableCell>
                    <TableCell className="pr-4 text-right tabular-nums">
                      {r.remainingMeters} m <span className="text-muted-foreground">of {r.totalMeters} m</span>
                    </TableCell>
                  </TableRow>
                ))}
                {list.data?.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} className="py-12 text-center text-muted-foreground">
                      {materialId || locationId ? "No reel matches these filters." : "No reels yet."}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </Card>
          {pages > 1 && (
            <div className="flex items-center justify-between gap-3 pt-4 text-sm text-muted-foreground">
              <span>
                Page {page + 1} of {pages}
              </span>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>
                  Previous
                </Button>
                <Button variant="outline" size="sm" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>
                  Next
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}
