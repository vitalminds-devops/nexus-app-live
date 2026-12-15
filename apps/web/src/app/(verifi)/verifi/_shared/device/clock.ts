// Appendix A18, copied. The phone's clock can be wrong or changed by hand, and a photo taken offline only has that clock
// to go by. Every server response carries the server's time (the Date header), so the gap between
// the two clocks is measured while online and applied to capture times taken later, offline.
// shortcut: a clock changed after the last online request is not caught here; the server flags
// capture times that fall after the upload or before the job existed.
const KEY = "verifi-clock-offset";
let offset = read();
function read() {
  try {
    return Number(localStorage.getItem(KEY)) || 0;
  } catch {
    return 0; // storage blocked: fall back to the phone's own clock
  }
}
/** Records the server's clock from a response's Date header (whole seconds). */
export function noteServerTime(header: string | null) {
  const server = header ? Date.parse(header) : NaN;
  if (Number.isNaN(server)) return;
  offset = server - Date.now();
  try {
    localStorage.setItem(KEY, String(offset));
  } catch {
    /* kept in memory for this session */
  }
}
/** The current time on the server's clock, as best this device knows it. */
export const serverNow = () => new Date(Date.now() + offset);
