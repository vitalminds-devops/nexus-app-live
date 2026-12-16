import { expect, test, type Browser, type Page } from "@playwright/test";
import { captureFailures, PASSWORD, resetAndSeed, submitLogin, WEB, type Username } from "./support";

// VeriFi M15 at 390×844: an admin finds a photo in Review and sends it back; the technician sees the reason.
test.describe.configure({ mode: "serial" });
test.use({ launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] } });
captureFailures();

const REASON = "The meter reading is cut off at the edge.";
let tech: Page;
let admin: Page;
let jobUrl: string;

async function phone(browser: Browser, username: Username) {
  const context = await browser.newContext({
    baseURL: WEB,
    viewport: { width: 390, height: 844 },
    permissions: ["camera", "geolocation"],
    geolocation: { latitude: 13.4115, longitude: 121.1803, accuracy: 8 },
  });
  const page = await context.newPage();
  await page.goto("/login");
  await submitLogin(page, username, PASSWORD);
  await page.getByRole("button", { name: "Open menu" }).waitFor();
  return page;
}

test.beforeAll(async ({ browser }) => {
  await resetAndSeed();
  tech = await phone(browser, "tech");
  // Dispatch is a VeriFi admin role (decision 0013 § 7).
  admin = await phone(browser, "dispatch");
});

test.afterAll(async () => {
  await tech?.context().close();
  await admin?.context().close();
});

test("a technician's photo reaches the admin's Review", async () => {
  await tech.goto("/verifi");
  await tech.getByRole("article").filter({ hasText: "Maria Dela Cruz" }).getByRole("button", { name: /^Start: / }).click();
  await expect(tech).toHaveURL(/\/verifi\/jobs\/[0-9a-f-]+$/);
  jobUrl = new URL(tech.url()).pathname;
  await tech.getByRole("button", { name: "Start", exact: true }).click();
  const niu = tech.getByRole("article", { name: "Power meter at NIU", exact: true });
  await niu.getByRole("link", { name: "Take photo: Power meter at NIU" }).click();
  const shutter = tech.getByRole("button", { name: "Take photo", exact: true });
  await expect(shutter).toBeEnabled({ timeout: 15_000 });
  await shutter.click();
  await expect(niu.getByText("Checking")).toBeVisible({ timeout: 15_000 });

  // Technicians have no Admin tab, and the screen turns them away.
  await expect(tech.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Admin" })).toHaveCount(0);
  await tech.goto("/verifi/admin");
  await expect(tech).toHaveURL(/\/verifi$/);
});

test("the admin sends the photo back from Review with a reason", async () => {
  await admin.goto("/verifi");
  await admin.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Admin" }).click();
  await expect(admin.getByRole("region", { name: "Job progress" })).toBeVisible();
  await admin.getByRole("link", { name: "Review" }).click();
  const photo = admin.getByRole("listitem", { name: "Power meter at NIU · Maria Dela Cruz" });
  await photo.getByRole("button", { name: "Request a retake" }).click();
  const dialog = admin.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Send back to technician" })).toBeDisabled();
  await dialog.getByLabel("Reason").fill(REASON);
  await dialog.getByRole("button", { name: "Send back to technician" }).click();
  await expect(photo).toContainText(`Retake requested by an administrator: ${REASON}`);
});

test("the technician sees the reason on the job page", async () => {
  await tech.goto(jobUrl);
  const niu = tech.getByRole("article", { name: "Power meter at NIU", exact: true });
  await expect(niu).toContainText(`Retake requested by an administrator: ${REASON}`);
  await expect(niu.getByText("Retake required")).toBeVisible();
  await expect(tech.getByText("Retake required", { exact: true }).first()).toBeVisible();
});

test("Reports count the technician's work, with a CSV of the table", async () => {
  await admin.goto("/verifi/admin/reports");
  const teo = admin.getByRole("listitem", { name: "Teo Ramos" });
  await expect(teo).toContainText("1 photo");
  await expect(teo).toContainText("1 sent back");
  const download = admin.waitForEvent("download");
  await admin.getByRole("button", { name: "CSV" }).click();
  expect((await download).suggestedFilename()).toBe("verifi-report-7-days.csv");
});
