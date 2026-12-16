// Placeholder for the VeriFi area (docs/verifi/verifi-rebuild.md § 9). M12 adds its layout, gate and mobile shell.
import { requirements } from "@nexus/verifi-shared";

export const metadata = { title: "VeriFi" };

export default function VerifiPage() {
  return (
    <main className="p-6">
      <h1 className="text-xl font-semibold">VeriFi</h1>
      <p className="text-sm text-muted-foreground">Installation photo verification is being built: {requirements.length} evidence steps per job.</p>
    </main>
  );
}
