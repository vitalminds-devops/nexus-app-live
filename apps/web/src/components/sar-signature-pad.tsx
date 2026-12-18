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
  const paintedValue = useRef("");
  const errorId = useId();
  const hintId = useId();

  useEffect(() => {
    if (value === paintedValue.current) return;

    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context) return;

    context.clearRect(0, 0, element.width, element.height);
    paintedValue.current = "";
    if (!value) return;

    const image = new Image();
    image.onload = () => {
      context.drawImage(image, 0, 0);
      paintedValue.current = value;
    };
    image.src = value;
    return () => { image.onload = null; };
  }, [value]);

  function point(event: PointerEvent<HTMLCanvasElement>) {
    const element = event.currentTarget;
    const rect = element.getBoundingClientRect();
    return [(event.clientX - rect.left) * element.width / rect.width, (event.clientY - rect.top) * element.height / rect.height] as const;
  }

  function begin(event: PointerEvent<HTMLCanvasElement>) {
    if (disabled || value !== paintedValue.current || active.current !== null || event.button !== 0) return;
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
    const signature = event.currentTarget.toDataURL("image/png");
    paintedValue.current = signature;
    onChange(signature);
  }

  return (
    <div className="min-w-0 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium">{label}</p>
        <Button type="button" variant="outline" className="h-11" disabled={disabled || !value} onClick={() => onChange("")} aria-label={`Clear ${label.toLowerCase()}`}>
          Clear
        </Button>
      </div>
      {/* Handwritten only (owner decision 01): the canvas takes focus so keyboard users learn that, but it draws nothing from keys. */}
      <canvas
        ref={canvas} width={600} height={200} role="img" tabIndex={0} aria-label={label}
        aria-describedby={error ? `${hintId} ${errorId}` : hintId} data-invalid={!!error || undefined}
        className="block aspect-[3/1] w-full touch-none rounded-md border border-input bg-white outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 data-invalid:border-destructive"
        onPointerDown={begin} onPointerMove={draw} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
      />
      <p id={hintId} className="text-sm text-muted-foreground">Sign with a finger, stylus or mouse. Keyboard signing is not available.</p>
      {error && <p id={errorId} className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
