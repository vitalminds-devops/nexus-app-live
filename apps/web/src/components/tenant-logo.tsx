"use client";

import { useQuery } from "@tanstack/react-query";
import { fetchFile } from "@/lib/api";
import { useMe } from "@/lib/session";

/**
 * One object URL per logo blob, never revoked: a logo is a few KB and changes rarely, and revoking on unmount would break
 * the same image shown elsewhere (sidebar and settings preview) or remounted by Strict Mode.
 */
const urls = new WeakMap<Blob, string>();
const urlOf = (blob: Blob) => {
  if (!urls.has(blob)) urls.set(blob, URL.createObjectURL(blob));
  return urls.get(blob)!;
};

/**
 * Object URL of a tenant's logo (null when there is none, or it failed) and whether it is still loading. The logo is a
 * private file (0006), so an <img src> can't point at the API; the blob is cached per logo file, so a new upload fetches again.
 */
export function useTenantLogo(tenantId: string | undefined, logoFileId: string | null | undefined) {
  const blob = useQuery({
    queryKey: ["tenant-logo", logoFileId],
    queryFn: () => fetchFile(`/tenants/${tenantId}/logo`),
    enabled: !!tenantId && !!logoFileId,
    staleTime: Infinity,
  });
  const url = logoFileId && blob.data ? urlOf(blob.data) : null;
  return { url, loading: !!logoFileId && !url && !blob.isError };
}

/**
 * The tenant's logo where the Nexus one would be (DESIGN-SYSTEM § 10), or the Nexus logo when the tenant has none.
 * `dark`: on the dark sidebar a tenant logo sits on a white chip, since an uploaded logo may be dark artwork and is
 * never recoloured; the Nexus logo swaps to its light file instead.
 */
export function TenantBrand({ dark, className }: { dark?: boolean; className: string }) {
  const me = useMe();
  const { url, loading } = useTenantLogo(me.tenant?.id, me.tenant?.logoFileId);
  // Keeps the logo's place instead of flashing the Nexus one first.
  if (loading) return <span aria-hidden className={`inline-block ${className}`} />;
  if (!url) {
    // eslint-disable-next-line @next/next/no-img-element -- static SVG
    return <img src={dark ? "/brand/nexus-one-line-light.svg" : "/brand/nexus-one-line-dark.svg"} alt="Nexus" className={className} />;
  }
  return (
    <span className={dark ? `inline-flex rounded-md bg-white px-2 py-1 ${className}` : `inline-flex ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- blob URL of a private file */}
      <img src={url} alt={me.tenant!.name} className="h-full max-w-40 object-contain" />
    </span>
  );
}
