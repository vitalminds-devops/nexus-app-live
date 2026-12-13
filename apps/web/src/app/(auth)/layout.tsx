import { ClipboardList, Truck, Wallet } from "lucide-react";
import { Credit } from "@/components/credit";
import { PlatformBrand } from "@/components/platform-brand";
import { ThemeMenu } from "@/components/theme-menu";

// Login mockup layout (DESIGN-SYSTEM § 5.2): form left, brand panel right (hidden below 1024 px).
// The tenant is unknown before login, so this is the Nexus brand (QUI-1).
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <main className="flex items-center justify-center bg-background px-4 py-12 sm:px-8">
        <div className="w-full max-w-[584px]">
          <div className="mb-12 flex items-center justify-between gap-4">
            <PlatformBrand className="h-9 w-auto" />
            <ThemeMenu />
          </div>
          {children}
          <Credit className="mt-12 text-center text-muted-foreground" />
        </div>
      </main>
      <aside className="hidden flex-col justify-center gap-6 bg-canvas px-16 lg:flex">
        <h2 className="text-4xl font-bold tracking-tight text-foreground">Every job order, from sale to settlement</h2>
        <p className="max-w-lg text-lg text-muted-foreground">
          Sales, dispatch, warehouse, business center and collections in one place, for every team.
        </p>
        <ul className="mt-6 flex flex-wrap gap-x-8 gap-y-3 text-base text-foreground">
          <li className="flex items-center gap-2">
            <ClipboardList className="size-5" aria-hidden /> Job orders
          </li>
          <li className="flex items-center gap-2">
            <Truck className="size-5" aria-hidden /> Field dispatch
          </li>
          <li className="flex items-center gap-2">
            <Wallet className="size-5" aria-hidden /> Collections
          </li>
        </ul>
      </aside>
    </div>
  );
}
