import { expect, test, type Page } from "@playwright/test";
import { captureFailures, PASSWORD, resetAndSeed, sql, submitLogin, WEB } from "./support";

// Serial scan (M15, owner): the scanner opens from the installation details and loads its reader from Nexus, never a
// CDN; typing stays available and is normalised like a scan. (The fake camera shows no barcode to read.)
test.describe.configure({ mode: "serial" });
test.use({ launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] } });
captureFailures();

let tech: Page;

test.beforeAll(async ({ browser }) => {
  await resetAndSeed();
  await sql("UPDATE job_orders SET type = 'ACTIVATION' WHERE customer_id IN (SELECT id FROM customers WHERE first_name = 'Lena')");
  const context = await browser.newContext({ baseURL: WEB, viewport: { width: 390, height: 844 }, permissions: ["camera"] });
  tech = await context.newPage();
  await tech.goto("/login");
  await submitLogin(tech, "tech", PASSWORD);
  await tech.getByRole("button", { name: "Open menu" }).waitFor();
});

test.afterAll(async () => {
  await tech?.context().close();
});

test("the scanner opens from a serial field and loads its reader from Nexus; a typed serial is saved normalised", async () => {
  await tech.goto("/verifi");
  await tech.getByRole("article").filter({ hasText: "Lena Bautista" }).getByRole("button", { name: /^Start: / }).click();
  await tech.getByRole("button", { name: "Start", exact: true }).click();
  const details = tech.getByRole("form", { name: "Installation details" });

  // Chromium on desktop has no BarcodeDetector, so the WASM reader is what loads.
  const reader = tech.waitForRequest((r) => r.url().endsWith(".wasm"));
  await details.getByRole("button", { name: "Scan modem serial" }).click();
  const scanner = tech.getByRole("dialog");
  await expect(scanner.getByRole("heading", { name: "Scan modem serial" })).toBeVisible();
  expect((await reader).url()).toBe(`${WEB}/verifi/zxing/zxing_reader.wasm`);
  await scanner.getByRole("button", { name: "Cancel" }).click();
  await expect(scanner).toBeHidden();

  await details.getByLabel("NAP code").fill("NAP-CLP-012");
  await details.getByLabel("Port number").fill("7");
  await details.getByLabel("Modem serial", { exact: true }).fill("hwtc-5a3c 1002");
  await details.getByLabel("Bundle box serial", { exact: true }).fill("bb/0042");
  await details.getByRole("button", { name: "Save details" }).click();
  await expect(details.getByLabel("Modem serial", { exact: true })).toHaveValue("HWTC5A3C1002");
  await expect(details.getByLabel("Bundle box serial", { exact: true })).toHaveValue("BB0042");
});
