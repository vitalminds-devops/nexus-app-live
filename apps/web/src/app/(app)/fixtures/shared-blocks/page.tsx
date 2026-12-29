"use client";

import { ClipboardCheck, Layers, Truck, Warehouse } from "lucide-react";
import { notFound } from "next/navigation";
import { useState } from "react";
import { DetailHeader } from "@/components/detail-header";
import { KpiStrip } from "@/components/kpi-strip";
import { ListToolbar } from "@/components/list-toolbar";
import { RowActions } from "@/components/row-actions";
import { StatusGlyph } from "@/components/status-glyph";

/** Playwright-only host for the shared blocks. 404 unless the web build sets NEXT_PUBLIC_E2E_FIXTURES. */
export default function SharedBlocksFixture() {
  if (!process.env.NEXT_PUBLIC_E2E_FIXTURES) notFound();
  const [log, setLog] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const push = (s: string) => setLog((l) => [...l, s]);
  const rows = [
    { id: "a", name: "Row A", menu: [{ label: "Archive", onSelect: () => push("archive"), destructive: true }, { label: "Rename", onSelect: () => push("rename") }] },
    { id: "b", name: "Row B (empty menu)", menu: [] },
    { id: "c", name: "Row C (invalid)", menu: [], disabled: true },
    { id: "d", name: "Row D (menu only)", menu: [{ label: "Open", onSelect: () => push("open d") }], noPrimary: true },
  ];
  return (
    <>
      <DetailHeader crumbs={[{ label: "Things", href: "/fixtures/shared-blocks?x=1" }, { label: "Thing 1" }]} title="JO-0001" mono status={<StatusGlyph shape="check" tone="success">Done</StatusGlyph>} meta={["Customer Maria", "Created today"]} actions={<button type="button">Page action</button>} />
      <KpiStrip items={[ClipboardCheck, Truck, Warehouse, Layers].map((icon, i) => ({ icon, label: `Cell ${i}`, value: i * 10, unit: i === 3 ? "m" : undefined, note: `note ${i}` }))} />
      <ListToolbar search={{ value: q, onChange: setQ, placeholder: "Search things" }} facets={<span>facets</span>} />
      <StatusGlyph shape="triangle" tone="warning">Needs attention</StatusGlyph>
      <table>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} onClick={() => push(`open ${r.id}`)}>
              <td>{r.name}</td>
              <td><RowActions name={r.name} primary={r.noPrimary ? undefined : { label: "Do it", onSelect: () => push(`primary ${r.id}`), disabled: r.disabled }} menu={r.menu} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <p data-testid="log">{log.join(",")}</p>
    </>
  );
}
