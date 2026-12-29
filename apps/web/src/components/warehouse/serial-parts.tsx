"use client";

import { SERIAL_STATUS_LABEL, type SerialStatus } from "@nexus/shared";
import { useState } from "react";
import { StatusGlyph } from "@/components/status-glyph";
import { AdjustDialog } from "@/components/warehouse/adjust-dialog";
import { FixSerialDialog } from "@/components/warehouse/fix-serial-dialog";
import type { Reel, Serial } from "@/lib/warehouse";

const GLYPH = {
  GOOD: ["check", "success"],
  INSTALLED: ["circle", "neutral"],
  DEFECTIVE: ["triangle", "danger"],
  PULLED_OUT: ["return", "warning"],
  TERMINATED: ["x", "neutral"],
} as const satisfies Record<SerialStatus, readonly [string, string]>;

/** A serial's status: its own shape plus the name (spec rule 6). */
export function SerialStatusGlyph({ status }: { status: SerialStatus }) {
  const [shape, tone] = GLYPH[status];
  return <StatusGlyph shape={shape} tone={tone}>{SERIAL_STATUS_LABEL[status]}</StatusGlyph>;
}

/** A reel under 10% left is nearly empty. */
export const reelPercent = (r: Reel) => (r.totalMeters > 0 ? Math.round((r.remainingMeters / r.totalMeters) * 100) : 0);
export const reelNearlyEmpty = (r: Reel) => reelPercent(r) < 10;

export function ReelStatusGlyph({ reel }: { reel: Reel }) {
  return reelNearlyEmpty(reel) ? <StatusGlyph shape="triangle" tone="danger">Nearly empty</StatusGlyph> : <StatusGlyph shape="circle" tone="neutral">In use</StatusGlyph>;
}

/** Remaining meters as a bar plus the figures; the bar is decoration, the text carries the meaning. */
export function ReelBar({ reel }: { reel: Reel }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
      <div className={reelNearlyEmpty(reel) ? "h-full bg-destructive" : "h-full bg-primary"} style={{ width: `${reelPercent(reel)}%` }} />
    </div>
  );
}

/** The dialogs behind a serial's row or page actions. `fix` and `correct` open them; `dialogs` goes anywhere in the page. */
export function useSerialActions() {
  const [state, setState] = useState<{ kind: "fix" | "correct" | "reel"; serial?: Serial; reel?: Reel } | null>(null);
  const close = () => setState(null);
  return {
    fix: (serial: Serial) => setState({ kind: "fix", serial }),
    correct: (serial: Serial) => setState({ kind: "correct", serial }),
    setRemaining: (reel: Reel) => setState({ kind: "reel", reel }),
    /** The menu behind `Fix serial`: Write off only for Good (red), Restore only for Defective. */
    menu: (s: Serial) => [
      ...(s.status === "GOOD" ? [{ label: "Write off", destructive: true, onSelect: () => setState({ kind: "correct", serial: s }) }] : []),
      ...(s.status === "DEFECTIVE" ? [{ label: "Restore to stock", onSelect: () => setState({ kind: "correct", serial: s }) }] : []),
    ],
    dialogs:
      state?.kind === "fix" && state.serial ? <FixSerialDialog serial={state.serial} open onOpenChange={(o) => !o && close()} />
      : state?.kind === "correct" && state.serial ? <AdjustDialog open onOpenChange={(o) => !o && close()} serial={state.serial} />
      : state?.kind === "reel" && state.reel ? <AdjustDialog open onOpenChange={(o) => !o && close()} kind="REEL_SET" reel={state.reel} />
      : null,
  };
}
