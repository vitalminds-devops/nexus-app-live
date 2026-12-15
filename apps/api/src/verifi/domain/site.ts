// Copied from docs/verifi/verifi-rebuild.md Appendix A5; only import paths changed.
/** A job order's own coordinates from its Inventory snapshot; undefined when missing or 0,0. */
export function jobSite(snapshot: unknown) {
  const source = (snapshot ?? {}) as { latitude?: unknown; longitude?: unknown };
  // Number(null) is 0, so a missing value must not reach the conversion below.
  if ([source.latitude, source.longitude].some((v) => v === null || v === undefined || v === ''))
    return undefined;
  const lat = Number(source.latitude),
    lng = Number(source.longitude);
  return Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180 &&
    !(lat === 0 && lng === 0)
    ? { lat, lng }
    : undefined;
}

/** Great-circle distance in metres (haversine). */
export function metresBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = Math.PI / 180,
    dLat = (b.lat - a.lat) * rad,
    dLng = (b.lng - a.lng) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

/**
 * How far a photo may be from the site: the radius plus the phone's reported accuracy, which is
 * capped at the radius so a vague fix never stretches the allowance past double.
 */
export const allowedMetres = (radius: number, accuracy: number | null) =>
  radius + Math.min(Math.max(accuracy ?? 0, 0), radius);
