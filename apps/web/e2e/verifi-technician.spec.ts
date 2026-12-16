import { expect, test, type Browser, type Page } from "@playwright/test";
import { captureFailures, PASSWORD, resetAndSeed, sql, submitLogin, WEB } from "./support";

// VeriFi M13 at 390×844: dispatch → start → site conditions → photos (offline too) → verdict and fix tip.
test.describe.configure({ mode: "serial" });
// A fake camera, so getUserMedia works headless.
test.use({ launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] } });
captureFailures();

const PHONE = { width: 390, height: 844 };
const CALAPAN = { latitude: 13.4115, longitude: 121.1803, accuracy: 8 };
let tech: Page;
let jobUrl: string;

async function phone(browser: Browser, permissions: string[]) {
  const context = await browser.newContext({ baseURL: WEB, viewport: PHONE, permissions, geolocation: CALAPAN });
  const page = await context.newPage();
  await page.goto("/login");
  await submitLogin(page, "tech", PASSWORD);
  await page.getByRole("button", { name: "Open menu" }).waitFor();
  return page;
}

test.beforeAll(async ({ browser }) => {
  await resetAndSeed();
  tech = await phone(browser, ["camera", "geolocation"]);
});

test.afterAll(async () => {
  await tech?.context().close();
});

const step = (title: string) => tech.getByRole("article", { name: title, exact: true });

async function takePhoto(title: string) {
  await step(title).getByRole("link", { name: `Take photo: ${title}` }).click();
  await expect(tech.getByRole("heading", { name: title })).toBeVisible();
  const shutter = tech.getByRole("button", { name: "Take photo", exact: true });
  await expect(shutter).toBeEnabled({ timeout: 15_000 });
  await shutter.click();
  await expect(tech).toHaveURL(new RegExp(`${jobUrl}$`));
}

test("a technician starts a repair from Home, sees the dispatch status read-only and records site conditions", async () => {
  await tech.goto("/verifi");
  // Today at a glance: one compact card, four columns side by side.
  const glance = tech.getByRole("region", { name: "Today at a glance" });
  await expect(glance.getByRole("term")).toHaveText(["Today's jobs", "SARs to sign", "Retakes", "To upload"]);
  await expect(glance.getByRole("definition").first()).toHaveText(/^\d+$/);
  const tops = await glance.getByRole("term").evaluateAll((terms) => terms.map((term) => Math.round(term.getBoundingClientRect().top)));
  expect(new Set(tops).size).toBe(1);
  const card = tech.getByRole("article").filter({ hasText: "Maria Dela Cruz" });
  await card.getByRole("button", { name: /^Start: / }).click();
  await expect(tech).toHaveURL(/\/verifi\/jobs\/[0-9a-f-]+$/);
  jobUrl = new URL(tech.url()).pathname;
  await tech.getByRole("button", { name: "Start", exact: true }).click();
  await expect(tech.getByText("In progress", { exact: true })).toBeVisible();
  // Dispatch keeps the outcome in Nexus (0013 § 15): shown, never set here.
  await expect(tech.getByRole("region", { name: "Dispatch status" })).toContainText("Job order: Resolved");

  const overSpan = tech.getByRole("checkbox", { name: /Over-span installation/ });
  await overSpan.click();
  await expect(overSpan).toBeChecked();
  await tech.reload();
  await expect(tech.getByRole("checkbox", { name: /Over-span installation/ })).toBeChecked();
});

test("a photo from the camera is stamped with its position, saved on the phone, uploaded and shown as being checked", async () => {
  await tech.goto(jobUrl);
  await takePhoto("Power meter at NIU");
  await expect(step("Power meter at NIU").getByText("Checking")).toBeVisible({ timeout: 15_000 });
  const [photo] = await sql<{ latitude: number; sha256: string; width: number }>(
    "SELECT latitude, sha256, width FROM verifi_photos WHERE category = 'POWER_NIU'",
  );
  expect(photo.latitude).toBeCloseTo(CALAPAN.latitude, 3);
  expect(photo.sha256).toMatch(/^[0-9a-f]{64}$/);
});

test("without signal a photo waits on the phone, and is sent when signal returns", async () => {
  await tech.goto(jobUrl);
  await step("Speed test").getByRole("link", { name: "Take photo: Speed test" }).click();
  const shutter = tech.getByRole("button", { name: "Take photo", exact: true });
  await expect(shutter).toBeEnabled({ timeout: 15_000 });
  await tech.context().setOffline(true);
  await shutter.click();
  await expect(tech).toHaveURL(new RegExp(`${jobUrl}$`));
  await expect(step("Speed test").getByRole("status")).toContainText("1 photo saved on device");

  await tech.context().setOffline(false);
  await expect(step("Speed test").getByText("Checking")).toBeVisible({ timeout: 20_000 });
  await expect(step("Speed test").getByRole("status")).toBeHidden();
});

test("a job opened once opens again without signal", async () => {
  await tech.goto(jobUrl);
  await expect(step("Power meter at NIU")).toBeVisible();
  await tech.waitForFunction(async () => (await navigator.serviceWorker.ready).active?.state === "activated");
  // A full load of this page puts it in the worker's cache.
  await tech.reload();
  await expect(step("Power meter at NIU")).toBeVisible();
  await tech.context().setOffline(true);
  await tech.reload();
  await expect(tech.getByText("Offline · showing what's saved on this phone")).toBeVisible();
  await expect(tech.getByRole("heading", { name: "Maria Dela Cruz" })).toBeVisible();
  await expect(step("Power meter at NIU").getByText("Checking")).toBeVisible();
  await tech.context().setOffline(false);
});

test("a photo's verdict and fix tip show on the job page, with Retake", async () => {
  // AI is off in tests: the verdict the worker would write.
  await sql(
    `WITH p AS (UPDATE verifi_photos SET status = 'RETAKE_REQUIRED', updated_at = now() WHERE category = 'POWER_NIU' RETURNING id)
     INSERT INTO verifi_verification_runs (id, photo_id, provider, model, rule_version, prompt_version, status, summary, suggestion, findings, expected)
     SELECT gen_random_uuid(), p.id, 'anthropic', 'claude-haiku-5-5', 1, 'evidence-v35', 'RETAKE_REQUIRED', 'The power reading cannot be read.',
            'Hold the meter steady and fill the frame with its screen.',
            '[{"key":"powerReading","result":"FAIL","explanation":"The dBm value is not legible."}]'::jsonb, '{}'::jsonb FROM p`,
  );
  await tech.goto(jobUrl);
  const niu = step("Power meter at NIU");
  await expect(niu.getByText("Retake required")).toBeVisible();
  await expect(niu).toContainText("The dBm value is not legible.");
  await expect(niu).toContainText("How to fix: Hold the meter steady and fill the frame with its screen.");
  await expect(niu.getByRole("link", { name: "Retake" })).toHaveAttribute("href", /replaces=/);
});

test("an Activation asks for its installation details, checks their format and saves them", async () => {
  // The seed has only repairs; Lena Bautista's job order becomes an Activation before its VeriFi job is opened.
  await sql("UPDATE job_orders SET type = 'ACTIVATION' WHERE customer_id IN (SELECT id FROM customers WHERE first_name = 'Lena')");
  await tech.goto("/verifi");
  await tech.getByRole("article").filter({ hasText: "Lena Bautista" }).getByRole("button", { name: /^Start: / }).click();
  await tech.getByRole("button", { name: "Start", exact: true }).click();
  const details = tech.getByRole("form", { name: "Installation details" });
  await details.getByLabel("NAP code").fill("NAP-CLP-012");
  await details.getByRole("button", { name: "Save details" }).click();
  await expect(details).toContainText("Enter the port number.");
  await details.getByLabel("Port number").fill("7");
  await details.getByLabel("Modem serial", { exact: true }).fill("HWTC5A3C1002");
  await details.getByLabel("Bundle box serial", { exact: true }).fill("BB-0042");
  await details.getByRole("button", { name: "Save details" }).click();
  await expect(details.getByLabel("Port number")).toHaveValue("7");
  await tech.reload();
  await expect(tech.getByRole("form", { name: "Installation details" }).getByLabel("NAP code")).toHaveValue("NAP-CLP-012");
});

test("without location permission the shutter stays off and says how to allow it", async ({ browser }) => {
  const noLocation = await phone(browser, ["camera"]);
  try {
    await noLocation.goto(`${jobUrl}/capture/POWER_NIU`);
    await expect(noLocation.getByText("Location is off for VeriFi.", { exact: false })).toBeVisible();
    await expect(noLocation.getByRole("button", { name: "Take photo", exact: true })).toBeDisabled();
  } finally {
    await noLocation.context().close();
  }
});
