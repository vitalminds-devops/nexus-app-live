import { expect, test, type Page } from "@playwright/test";
import { captureFailures, resetAndSeed, signIn } from "./support";

test.describe.configure({ mode: "serial" });
captureFailures();

let admin: Page, dispatch: Page;

test.beforeAll(async ({ browser }) => {
  await resetAndSeed();
  admin = await signIn(browser, "admin");
  dispatch = await signIn(browser, "dispatch");
});

test.afterAll(async () => {
  for (const page of [admin, dispatch]) await page?.context().close();
});

const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489", "hex");
const sidebarLogo = (p: Page, alt: string) => p.locator('[data-sidebar="header"]').getByRole("img", { name: alt });

test("an admin uploads the tenant logo; everyone in the tenant sees it in the sidebar", async () => {
  await admin.goto("/settings");
  await admin.getByRole("tab", { name: "Tenant" }).click();
  await expect(admin.getByText("No logo: Nexus shows")).toBeVisible();
  await expect(sidebarLogo(admin, "Nexus")).toBeVisible();

  // The server checks the type from the bytes (0006); a PDF is refused.
  await admin.getByLabel("Logo file").setInputFiles({ name: "logo.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF\n") });
  await expect(admin.getByText("Only PNG or JPEG images are accepted")).toBeVisible();

  await admin.getByLabel("Logo file").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: PNG });
  await expect(admin.getByText("Logo uploaded")).toBeVisible();
  await expect(admin.getByRole("img", { name: "Demo MSP logo" })).toBeVisible();
  await expect(sidebarLogo(admin, "Demo MSP")).toBeVisible();

  await dispatch.goto("/dispatch");
  await expect(sidebarLogo(dispatch, "Demo MSP")).toBeVisible();
});

test("removing it brings the Nexus logo back", async () => {
  await admin.getByRole("button", { name: "Remove" }).click();
  await admin.getByRole("alertdialog").getByRole("button", { name: "Remove logo" }).click();
  await expect(admin.getByText("No logo: Nexus shows")).toBeVisible();
  await expect(sidebarLogo(admin, "Nexus")).toBeVisible();
  await dispatch.goto("/dispatch");
  await expect(sidebarLogo(dispatch, "Nexus")).toBeVisible();
});
