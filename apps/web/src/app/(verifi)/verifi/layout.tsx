import type { Metadata, Viewport } from "next";
import { VerifiShell } from "./_shared/ui/verifi-shell";
import "./verifi.css";

export const metadata: Metadata = {
  title: "VeriFi",
  manifest: "/verifi/manifest.webmanifest",
  icons: { icon: "/verifi/icon-192.png", apple: "/verifi/apple-touch-icon.png" },
};

export const viewport: Viewport = { themeColor: "#010736" };

// The session lives in the browser (and offline, on the phone), so the server only renders the shell's skeleton.
export const instant = false;

/** The VeriFi area (guide 9.1): gate and phone shell only; each page renders one client feature. */
export default function VerifiLayout({ children }: LayoutProps<"/verifi">) {
  return <VerifiShell>{children}</VerifiShell>;
}
