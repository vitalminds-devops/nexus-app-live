import { FRAME_MARKER } from "@nexus/verifi-shared";

// Appendix A20, copied. The details drawn into every evidence photo at the shutter, like a GPS-camera app: job order,
// technician, position, time and place name, in a dark box over the bottom-right corner.
export interface StampInput {
  joNumber: string;
  technician: string;
  location?: { latitude: number; longitude: number; accuracy: number };
  capturedAt: Date;
  place?: string;
}

const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Manila",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});
const titleCase = (s: string) =>
  s.toLowerCase().replace(/(^|\s)(\S)/g, (_, space: string, c: string) => space + c.toUpperCase());

export function stampLines({ joNumber, technician, location, capturedAt, place }: StampInput) {
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    clock.formatToParts(capturedAt).find((p) => p.type === type)?.value ?? "";
  return [
    `JO ${joNumber} · ${titleCase(technician)}`,
    location
      ? `${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)} ±${Math.round(location.accuracy)} m`
      : "No GPS position",
    `${part("day")} ${part("month")} ${part("year")} ${part("hour")}:${part("minute")}:${part("second")} (UTC+08:00)`,
    place || "Place name unavailable",
  ];
}

/** Sized from the frame's shorter side, so a landscape photo does not get a tall stamp. */
export function stampMetrics(width: number, height: number) {
  const font = Math.max(14, Math.round(Math.min(width, height) / 40));
  return {
    font,
    lineHeight: font * 1.35,
    padding: font * 0.6,
    strip: Math.round(font * (4 * 1.35 + 1.2)),
  };
}

/** The text, or its longest start that fits with "…". */
export function fitText(text: string, maxWidth: number, measure: (s: string) => number) {
  if (measure(text) <= maxWidth) return text;
  let end = text.length;
  while (end > 0 && measure(`${text.slice(0, end).trimEnd()}…`) > maxWidth) end--;
  return `${text.slice(0, end).trimEnd()}…`;
}

/**
 * Where the stamp box goes: in the bottom-right corner, one padding in from the edges, as wide as
 * its longest line but never more than three quarters of the frame.
 */
export function stampBox(width: number, height: number, lineWidths: number[]) {
  const { padding, strip } = stampMetrics(width, height);
  const margin = Math.round(padding);
  const boxWidth = Math.min(
    Math.round(Math.max(0, ...lineWidths) + 2 * padding),
    Math.round(width * 0.75),
  );
  return {
    x: width - margin - boxWidth,
    y: height - margin - strip,
    width: boxWidth,
    height: strip,
  };
}

/**
 * The camera frame with the stamp drawn over its bottom-right corner, and the row where the stamp
 * starts (the server judges blur and darkness above it).
 */
export function drawStamp(
  source: CanvasImageSource,
  width: number,
  height: number,
  lines: string[],
) {
  const { font, lineHeight, padding } = stampMetrics(width, height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d")!;
  context.drawImage(source, 0, 0, width, height);
  context.font = `${font}px sans-serif`;
  const measure = (s: string) => context.measureText(s).width;
  const box = stampBox(width, height, lines.map(measure));
  const fitted = lines.map((line) => fitText(line, box.width - 2 * padding, measure));
  context.fillStyle = "rgb(0 0 0 / 60%)";
  context.beginPath();
  context.roundRect(box.x, box.y, box.width, box.height, padding / 2);
  context.fill();
  context.fillStyle = "#fff";
  context.textAlign = "right";
  context.textBaseline = "top";
  fitted.forEach((line, i) =>
    context.fillText(line, box.x + box.width - padding, box.y + padding + i * lineHeight),
  );
  return { canvas, top: box.y };
}

/** The JPEG with a comment giving the row where the stamp starts, written right after its start. */
export function withFrameMarker(jpeg: Uint8Array, frameHeight: number) {
  const text = new TextEncoder().encode(`${FRAME_MARKER}${frameHeight}`);
  const length = text.length + 2;
  const segment = new Uint8Array([0xff, 0xfe, length >> 8, length & 0xff, ...text]);
  const out = new Uint8Array(jpeg.length + segment.length);
  out.set(jpeg.subarray(0, 2)); // the start-of-image marker
  out.set(segment, 2);
  out.set(jpeg.subarray(2), 2 + segment.length);
  return out;
}
