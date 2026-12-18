"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { AccessDenied } from "@/components/app-recovery";
import { CustomerCell, LogTable } from "@/components/business-center/common";
import { PAGE_SIZE, useCursor } from "@/components/cursor-pager";
import { PageHeader } from "@/components/page-header";
import { RecordRecoveryDialog } from "@/components/recoveries/record-recovery-dialog";
import { Button } from "@/components/ui/button";
import { dateTime, fullName } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe, useSession } from "@/lib/session";
import { RECOVERIES_PATH, useWarehouseQuery, type Recovery } from "@/lib/warehouse";

export default function BusinessCenterRecoveriesPage() {
  const me = useMe();
  const { tenantId } = useSession();
  if (!can(me, "TERMINATED_SUBSCRIBERS", "R")) return <AccessDenied />;
  if (!tenantId) return <PageHeader title="Recoveries" description="Pick a tenant in the sidebar to see its recoveries." />;
  return <Recoveries key={tenantId} />;
}

function Recoveries() {
  const me = useMe();
  const cursor = useCursor();
  const list = useWarehouseQuery<Recovery[]>(RECOVERIES_PATH, { after: cursor.after, limit: PAGE_SIZE });
  const [recording, setRecording] = useState(false);

  return (
    <>
      <PageHeader
        title="Recoveries"
        actions={can(me, "TERMINATED_SUBSCRIBERS", "C") && (
          <Button onClick={() => setRecording(true)}><Plus /> Record recovery</Button>
        )}
      />
      <LogTable label="Business center recoveries table"
        list={list}
        cursor={cursor}
        headings={["Customer", "Serial", "Receiving location", "Pulled out", "Crew", "NAP", "Recorded by"]}
        empty="No recoveries yet."
        cells={(row) => [
          <CustomerCell key="customer" customer={row.customer} />,
          <span key="serial" className="font-mono">{row.serial.serialNo}</span>,
          row.location.name,
          dateTime(row.pulledOutAt, me.tenant?.timezone),
          row.crewName ?? "—",
          row.napCode ?? "—",
          fullName(row.createdBy),
        ]}
      />
      <RecordRecoveryDialog open={recording} onOpenChange={setRecording} source="business-center" />
    </>
  );
}
