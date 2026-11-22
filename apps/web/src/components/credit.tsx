// Platform credit. The maker of Nexus, not a tenant brand, so it is the same for every tenant.
export function Credit({ className = "" }: { className?: string }) {
  return <p className={`text-xs ${className}`}>Nexus · Made by Vitalminds</p>;
}
