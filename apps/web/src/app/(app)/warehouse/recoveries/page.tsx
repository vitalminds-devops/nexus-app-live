"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { CursorPager, PAGE_SIZE, useCursor } from "@/components/cursor-pager";
import { PageHeader } from "@/components/page-header";
import { RecordRecoveryDialog } from "@/components/recoveries/record-recovery-dialog";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ScrollableTable } from "@/components/scrollable-table";
import { LoadError } from "@/components/warehouse/list-parts";
import { date, fullName } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";
import { RECOVERIES_PATH, useRefs, useWarehouseQuery, type Recovery } from "@/lib/warehouse";

export default function RecoveriesPage() {
  const me = useMe();
  const refs = useRefs();
  const [locationId, setLocationId] = useState("");
  const [recording, setRecording] = useState(false);
  const cursor = useCursor();
  const list = useWarehouseQuery<Recovery[]>(RECOVERIES_PATH, { locationId: locationId || undefined, after: cursor.after, limit: PAGE_SIZE });
  const tz = me.tenant?.timezone;

  return (
    <div>
      <PageHeader
        title="Recoveries"
        description="Equipment pulled out of terminated subscribers and returned to the warehouse."
        actions={
          can(me, "TERMINATED_SUBSCRIBERS", "C") && (
            <Button onClick={() => setRecording(true)}>
              <Plus /> Record recovery
            </Button>
          )
        }
      />
      <div className="mb-4 flex flex-wrap gap-3">
        <NativeSelect
          aria-label="Location"
          value={locationId}
          onChange={(e) => {
            cursor.reset();
            setLocationId(e.target.value);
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
            <ScrollableTable label="Warehouse recoveries table" className="min-w-[860px]">
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Customer</TableHead>
                  <TableHead>Serial</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead>Pulled out</TableHead>
                  <TableHead>Crew</TableHead>
                  <TableHead>NAP</TableHead>
                  <TableHead className="pr-4">Recorded by</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.isPending &&
                  Array.from({ length: 5 }, (_, i) => (
                    <TableRow key={i}>
                      <TableCell colSpan={7} className="pl-4">
                        <Skeleton className="h-8 w-full" />
                      </TableCell>
                    </TableRow>
                  ))}
                {list.data?.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="pl-4">
                      <div className="font-medium">{fullName(r.customer)}</div>
                      {r.customer.accountNumber && <div className="text-xs text-muted-foreground">{r.customer.accountNumber}</div>}
                    </TableCell>
                    <TableCell>{r.serial.serialNo}</TableCell>
                    <TableCell>{refs.locations.get(r.locationId)?.name ?? "—"}</TableCell>
                    <TableCell className="whitespace-nowrap">{date(r.pulledOutAt, tz)}</TableCell>
                    <TableCell>{r.crewName ?? "—"}</TableCell>
                    <TableCell>{r.napCode ?? "—"}</TableCell>
                    <TableCell className="pr-4">{`${r.createdBy.firstName} ${r.createdBy.lastName}`}</TableCell>
                  </TableRow>
                ))}
                {list.data?.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={7} className="py-12 text-center text-muted-foreground">
                      {locationId ? "No recoveries at this location." : "No recoveries yet."}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </ScrollableTable>
          </Card>
          <CursorPager cursor={cursor} rows={list.data} />
        </>
      )}
      <RecordRecoveryDialog open={recording} onOpenChange={setRecording} source="warehouse" />
    </div>
  );
}
