import { expect, test, type Page } from "@playwright/test";
import { captureFailures, resetAndSeed, signIn } from "./support";

test.describe.configure({ mode: "serial" });
captureFailures();

let tech: Page;

test.beforeAll(async ({ browser }) => {
  await resetAndSeed();
  // Technician screens are phone first (QUI-3).
  tech = await signIn(browser, "tech", { width: 375, height: 800 });
});

test.afterAll(async () => {
  await tech?.context().close();
});

const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489", "hex");

test("a technician lands on Today: the open visit first, the closed ones under Done", async () => {
  await expect(tech).toHaveURL(/\/today$/);
  // Seed: Teo leads Crew Alpha, which went out today on three repairs and a pull-out (resolved) and a visit (still open).
  const todo = tech.getByRole("list", { name: "To do" });
  await expect(todo.getByRole("listitem")).toHaveCount(1);
  const visit = todo.getByRole("listitem");
  await expect(visit).toContainText("Visit");
  await expect(visit).toContainText("Jose Rizal");
  await expect(visit.getByText("Dispatched", { exact: true })).toBeVisible();
  await expect(visit.getByRole("link", { name: "Call Jose Rizal" })).toHaveAttribute("href", "tel:09175550102");
  await expect(tech.getByRole("list", { name: "Done" }).getByRole("listitem")).toHaveCount(4);
  // No horizontal scroll at phone width.
  expect(await tech.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test("the job sheet shows what the crew needs, without staff actions, and takes field photos", async () => {
  await tech.getByRole("list", { name: "To do" }).getByRole("button", { name: /Jose Rizal/ }).click();
  const sheet = tech.getByRole("dialog").filter({ hasText: "Visit · Jose Rizal" });
  await expect(sheet.getByText("Slow connection in the evenings")).toBeVisible();
  // Technicians make no status changes (0002) and have no call log.
  await expect(sheet.locator("button").filter({ hasText: /^(Pending|Resolved|Rescheduled)/ })).toHaveCount(0);
  await expect(sheet.getByRole("tab", { name: "Calls" })).toHaveCount(0);

  await sheet.getByRole("tab", { name: "Files" }).click();
  await sheet.getByLabel("Attachment file").setInputFiles({ name: "nap-box.png", mimeType: "image/png", buffer: PNG });
  await expect(sheet.getByRole("listitem").filter({ hasText: "nap-box.png" })).toBeVisible();
  // Uploading is allowed; removing stays with dispatch (0003).
  await expect(sheet.getByRole("button", { name: "Remove nap-box.png" })).toHaveCount(0);
  await tech.keyboard.press("Escape");
});

test("declare tools with a photo, then withdraw the declaration", async () => {
  await tech.goto("/tools");
  await expect(tech.getByText("No declarations yet.", { exact: true })).toBeVisible();
  await tech.getByRole("button", { name: "Declare tools" }).click();

  const dialog = tech.getByRole("dialog", { name: "Declare tools" });
  const save = dialog.getByRole("button", { name: "Declare", exact: true });
  await expect(dialog.getByText("Choose a category.", { exact: true })).toBeVisible();
  await expect(save).toBeDisabled();
  await dialog.getByLabel("Category").selectOption({ label: "OSP" });
  await dialog.getByLabel("Add tool").selectOption({ label: "Fiber cleaver" });
  const cleaver = dialog.getByRole("group", { name: "Fiber cleaver" });
  await cleaver.getByLabel("Good").fill("1");
  await cleaver.getByLabel("Defective").fill("x");
  await expect(dialog.getByText("Counts are whole numbers.", { exact: true })).toBeVisible();
  await cleaver.getByLabel("Defective").fill("");
  await expect(dialog.getByText("Add at least one photo or PDF.", { exact: true })).toBeVisible();
  await dialog.getByLabel("Evidence files").setInputFiles({ name: "cleaver.png", mimeType: "image/png", buffer: PNG });
  await expect(dialog.getByText("cleaver.png")).toBeVisible();
  await save.click();
  await expect(dialog).toBeHidden();

  const card = tech.getByRole("listitem").filter({ has: tech.getByRole("button", { name: "Withdraw" }) });
  await expect(card).toContainText("OSP");
  await expect(card).toContainText("Good 1 · Defective 0 · Missing 0 · Returned 0");
  await card.getByRole("button", { name: "Show files" }).click();
  await expect(card.getByRole("button", { name: "Download cleaver.png" })).toBeVisible();

  await card.getByRole("button", { name: "Withdraw" }).click();
  await tech.getByRole("alertdialog").getByRole("button", { name: "Withdraw" }).click();
  await expect(tech.getByText("No declarations yet.", { exact: true })).toBeVisible();
});
