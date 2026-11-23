"use client";

import { parseSerialLines } from "@nexus/shared";
import { CircleAlert, ClipboardPaste, ScanBarcode, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export interface SerialRow {
  serialNo: string;
  macAddress?: string;
  problem?: string;
  /** Badge tone for `problem`: danger by default; warning for units that exist but are elsewhere or not good. */
  tone?: "danger" | "warning";
  serialId?: string;
}

/**
 * Scan or paste serial numbers into one list, newest first. Numbers are compared case-insensitively (serial_no is
 * citext); a number already in the list is named once as "Scanned twice" and not added again. The caller fills
 * `problem` and `serialId` from its own lookups.
 */
export function SerialEntry({ rows, onChange, withMac, label }: { rows: SerialRow[]; onChange: (rows: SerialRow[]) => void; withMac?: boolean; label: string }) {
  const id = useId();
  const [scan, setScan] = useState("");
  const [pasting, setPasting] = useState(false);
  const [paste, setPaste] = useState("");
  const [twice, setTwice] = useState<string[]>([]);
  const [onlyProblems, setOnlyProblems] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const confirmText = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (confirmClear) confirmText.current?.focus();
  }, [confirmClear]);

  const add = (text: string) => {
    const seen = new Set(rows.map((r) => r.serialNo.toLowerCase()));
    const added: SerialRow[] = [];
    const dupes = new Map<string, string>();
    for (const { serialNo, macAddress } of parseSerialLines(text)) {
      const k = serialNo.toLowerCase();
      if (seen.has(k)) dupes.set(k, serialNo);
      else {
        seen.add(k);
        added.push(withMac && macAddress ? { serialNo, macAddress } : { serialNo });
      }
    }
    setTwice([...dupes.values()]);
    if (added.length) onChange([...added.reverse(), ...rows]);
  };
  const problems = rows.filter((r) => r.problem).length;
  const shown = rows.map((r, i) => ({ r, n: rows.length - i })).filter(({ r }) => !(onlyProblems && problems > 0) || r.problem);
  const clear = () => {
    setConfirmClear(false);
    onChange([]);
  };

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-scan`}>{label}</Label>
        <div className="relative">
          <ScanBarcode className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            id={`${id}-scan`}
            autoFocus
            autoComplete="off"
            value={scan}
            onChange={(e) => setScan(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault(); // never submit the form from a scan
              add(scan);
              setScan("");
            }}
            placeholder="Scan or type a serial, then press Enter"
            className="h-10 pl-9 font-mono"
          />
        </div>
      </div>

      {pasting ? (
        <div className="space-y-2">
          <Textarea aria-label={`Paste ${label}`} rows={5} value={paste} onChange={(e) => setPaste(e.target.value)} className="font-mono text-[13px]" />
          <p className="text-xs text-muted-foreground">One serial per line. {withMac ? "Add the MAC after a tab, comma or space." : ""}</p>
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              disabled={!paste.trim()}
              onClick={() => {
                add(paste);
                setPaste("");
              }}
            >
              Add
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setPasting(false)}>
              Close
            </Button>
          </div>
        </div>
      ) : (
        <Button type="button" variant="ghost" size="sm" onClick={() => setPasting(true)}>
          <ClipboardPaste /> Paste a list
        </Button>
      )}

      {twice.length > 0 && (
        <ul role="status" className="space-y-1 text-sm text-destructive">
          {twice.map((s) => (
            <li key={s} className="flex items-center gap-2">
              <CircleAlert className="size-4 shrink-0" aria-hidden />
              <span className="font-mono text-[13px]">{s}</span> Scanned twice
            </li>
          ))}
        </ul>
      )}

      {rows.length > 0 && (
        <div className="rounded-lg border">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b bg-muted/50 px-3 py-2 text-sm">
            <span className="font-medium tabular-nums">
              {rows.length.toLocaleString("en-US")} {rows.length === 1 ? "serial" : "serials"}
            </span>
            {problems > 0 && (
              <span className="flex items-center gap-1.5 text-destructive">
                <CircleAlert className="size-4" aria-hidden /> {problems} need attention
              </span>
            )}
            {problems > 0 && (
              <label className="flex items-center gap-2">
                <Checkbox checked={onlyProblems} onCheckedChange={(on) => setOnlyProblems(on === true)} /> Show problems only
              </label>
            )}
            <div className="ml-auto flex items-center gap-2">
              {confirmClear ? (
                <>
                  <span ref={confirmText} tabIndex={-1} className="outline-none">
                    Remove all {rows.length} serials?
                  </span>
                  <Button key="confirm-clear" type="button" variant="destructive" size="sm" onClick={clear}>
                    Clear list
                  </Button>
                  <Button key="keep" type="button" variant="ghost" size="sm" onClick={() => setConfirmClear(false)}>
                    Keep
                  </Button>
                </>
              ) : (
                <Button key="clear" type="button" variant="ghost" size="sm" onClick={() => (rows.length > 20 ? setConfirmClear(true) : clear())}>
                  Clear
                </Button>
              )}
            </div>
          </div>
          <ul className="max-h-96 divide-y overflow-y-auto">
            {shown.map(({ r, n }) => (
              <li key={r.serialNo.toLowerCase()} data-problem={r.problem ? "" : undefined} className="flex min-h-10 items-center gap-3 px-3 py-1 text-sm">
                <span className="w-8 shrink-0 text-right text-xs text-muted-foreground tabular-nums">{n}</span>
                {/* Wraps the badge under the number on phones instead of squeezing the number out. */}
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="min-w-0 flex-1 truncate font-mono text-[13px]">{r.serialNo}</span>
                  {r.macAddress && <span className="hidden font-mono text-[13px] text-muted-foreground sm:block">{r.macAddress}</span>}
                  {r.problem && <StatusBadge tone={r.tone ?? "danger"}>{r.problem}</StatusBadge>}
                </div>
                <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0" aria-label={`Remove ${r.serialNo}`} onClick={() => onChange(rows.filter((x) => x !== r))}>
                  <X />
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
