export function PlatformBrand({ className, dark }: { className: string; dark?: boolean }) {
  if (dark) {
    // eslint-disable-next-line @next/next/no-img-element -- static SVG
    return <img src="/brand/nexus-one-line-light.svg" alt="Nexus" className={className} />;
  }

  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- static SVG */}
      <img src="/brand/nexus-one-line-dark.svg" alt="Nexus" className={`${className} dark:hidden`} />
      {/* eslint-disable-next-line @next/next/no-img-element -- static SVG */}
      <img src="/brand/nexus-one-line-light.svg" alt="Nexus" className={`hidden dark:block ${className}`} />
    </>
  );
}
