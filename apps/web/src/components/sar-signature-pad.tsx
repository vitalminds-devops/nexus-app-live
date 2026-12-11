"use client";

import { useEffect, useId, useRef, type PointerEvent } from "react";
import { Button } from "@/components/ui/button";

export function SarSignaturePad({ label, value, onChange, disabled, error }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  error?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const active = useRef<number | null>(null);
  const errorId = useId();

  useEffect(() => {
    const element = canvas.current;
    if (!value && element) element.getContext("2d")?.clearRect(0, 0, element.width, element.height);
  }, [value]);

  function point(event: PointerEvent<HTMLCanvasElement>) {
    const element = event.currentTarget;
    const rect = element.getBoundingClientRect();
    return [(event.clientX - rect.left) * element.width / rect.width, (event.clientY - rect.top) * element.height / rect.height] as const;
  }

  function begin(event: PointerEvent<HTMLCanvasElement>) {
    if (disabled || active.current !== null || event.button !== 0) return;
    const context = event.currentTarget.getContext("2d");
    if (!context) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    active.current = event.pointerId;
    context.lineWidth = 4;
    context.strokeStyle = "#161616";
    context.lineCap = "round";
    context.lineJoin = "round";
    context.beginPath();
    context.moveTo(...point(event));
  }

  function draw(event: PointerEvent<HTMLCanvasElement>) {
    if (active.current !== event.pointerId) return;
    const context = event.currentTarget.getContext("2d");
    if (!context) return;
    context.lineTo(...point(event));
    context.stroke();
    context.beginPath();
    context.moveTo(...point(event));
  }

  function end(event: PointerEvent<HTMLCanvasElement>) {
    if (active.current !== event.pointerId) return;
    active.current = null;
    onChange(event.currentTarget.toDataURL("image/png"));
  }

  return (
    <div className="min-w-0 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium">{label}</p>
        <Button type="button" variant="outline" size="sm" disabled={disabled || !value} onClick={() => onChange("")} aria-label={`Clear ${label.toLowerCase()}`}>
          Clear
        </Button>
      </div>
      <canvas
        ref={canvas} width={600} height={200} aria-label={label} aria-describedby={error ? errorId : undefined} aria-invalid={!!error}
        className="block aspect-[3/1] w-full touch-none rounded-md border border-input bg-white aria-invalid:border-destructive"
        onPointerDown={begin} onPointerMove={draw} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
      />
      {error && <p id={errorId} className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
