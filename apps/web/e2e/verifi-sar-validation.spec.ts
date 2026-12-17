import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { API, captureFailures, PASSWORD, resetAndSeed, sql, submitLogin, WEB } from "./support";

// VeriFi M14 at 390×844: the SAR inside VeriFi, submit, Validation and History, and the profile's photo queue.
test.describe.configure({ mode: "serial" });
test.use({ launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] } });
captureFailures();

const CORS = { "Access-Control-Allow-Origin": WEB, "Access-Control-Allow-Credentials": "true" };
let tech: Page;
let jobUrl: string;

async function phone(browser: Browser) {
  const context = await browser.newContext({
    baseURL: WEB,
    viewport: { width: 390, height: 844 },
    permissions: ["camera", "geolocation"],
    geolocation: { latitude: 13.4115, longitude: 121.1803, accuracy: 8 },
  });
  const page = await context.newPage();
  await page.goto("/login");
  await submitLogin(page, "tech", PASSWORD);
  await page.getByRole("button", { name: "Open menu" }).waitFor();
  return page;
}

test.beforeAll(async ({ browser }) => {
  await resetAndSeed();
  tech = await phone(browser);
});

test.afterAll(async () => {
  await tech?.context().close();
});

async function sign(pad: Locator) {
  await pad.scrollIntoViewIfNeeded();
  const { x, y, width, height } = (await pad.boundingBox())!;
  const session = await pad.page().context().newCDPSession(pad.page());
  for (const [i, [dx, dy]] of [[0.15, 0.6], [0.3, 0.3], [0.45, 0.65], [0.7, 0.4]].entries())
    await session.send("Input.dispatchTouchEvent", { type: i ? "touchMove" : "touchStart", touchPoints: [{ x: x + dx * width, y: y + dy * height }] });
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await session.detach();
}

async function completeAndSign(description: string) {
  await tech.getByLabel("Other description", { exact: true }).fill(description);
  await tech.getByLabel("Service or site A address", { exact: true }).fill("Calapan test address");
  await tech.getByLabel("Service type", { exact: true }).selectOption("Fiber X");
  await tech.getByLabel("Service activity status", { exact: true }).selectOption("Completed");
  await tech.getByLabel("Service provider type", { exact: true }).selectOption("MSP");
  await tech.getByLabel("Location area", { exact: true }).fill("Oriental Mindoro");
  // A repair also needs its work notes.
  await tech.getByLabel("Diagnostic report", { exact: true }).fill("Low signal at the NIU");
  await tech.getByLabel("Details of work done", { exact: true }).fill("Replaced the connector");
  await sign(tech.getByLabel("Engineer signature", { exact: true }));
  await sign(tech.getByLabel("Customer signature", { exact: true }));
}

async function takePhoto(title: string) {
  await tech.getByRole("article", { name: title, exact: true }).getByRole("link", { name: `Take photo: ${title}` }).click();
  const shutter = tech.getByRole("button", { name: "Take photo", exact: true });
  await expect(shutter).toBeEnabled({ timeout: 15_000 });
  await shutter.click();
  await expect(tech).toHaveURL(new RegExp(`${jobUrl}$`));
  await expect(tech.getByRole("article", { name: title, exact: true }).getByText("Checking")).toBeVisible({ timeout: 15_000 });
}

test("the SAR screen states the dispatch-day rule before the form, and a signed SAR shows as completed on the job", async () => {
  await tech.goto("/verifi");
  await tech.getByRole("article").filter({ hasText: "Maria Dela Cruz" }).getByRole("button", { name: /^Start: / }).click();
  await expect(tech).toHaveURL(/\/verifi\/jobs\/[0-9a-f-]+$/);
  jobUrl = new URL(tech.url()).pathname;
  await tech.getByRole("button", { name: "Start", exact: true }).click();
  await tech.getByRole("link", { name: "Open SAR" }).click();

  const rule = tech.getByRole("note");
  await expect(rule).toContainText("Submit the signed SAR on the dispatch day. After that day it can no longer be sent from your account: contact Dispatch.");
  const create = tech.getByRole("button", { name: "Create SAR" });
  expect((await rule.boundingBox())!.y).toBeLessThan((await create.boundingBox())!.y);

  await create.click();
  await completeAndSign("Signed in VeriFi");
  await tech.getByRole("button", { name: "Submit signed SAR" }).click();
  await expect(tech.getByText("Revision 1", { exact: true })).toBeVisible();
  await tech.getByRole("link", { name: "Back" }).click();
  await expect(tech.getByRole("region", { name: "SAR" })).toContainText("is completed and signed.");
});

test("a SAR draft survives a reload, and a save refused as changed meanwhile keeps the draft", async () => {
  await tech.goto(`${jobUrl}/sar`);
  await tech.getByRole("button", { name: "Correct SAR" }).click();
  await tech.getByLabel("Other description", { exact: true }).fill("Corrected draft");
  await tech.waitForTimeout(700);
  await tech.reload();
  await tech.getByRole("button", { name: "Correct SAR" }).click();
  await expect(tech.getByLabel("Other description", { exact: true })).toHaveValue("Corrected draft");

  await completeAndSign("Corrected offline");
  await tech.context().setOffline(true);
  await tech.getByRole("button", { name: "Submit signed SAR" }).click();
  await expect(tech.getByRole("status").filter({ hasText: "will be sent when you have signal" })).toBeVisible();
  await tech.route(
    (url) => url.pathname.endsWith("/sar"),
    (route) => (route.request().method() === "PUT" ? route.fulfill({ status: 409, headers: CORS, json: { message: "The SAR changed.", statusCode: 409 } }) : route.fallback()),
  );
  await tech.context().setOffline(false);
  await expect(tech.getByRole("alert").filter({ hasText: "changed by someone else" })).toContainText("Your draft is kept on this phone");
  await tech.unrouteAll({ behavior: "ignoreErrors" });
  await tech.getByRole("button", { name: "Delete draft from this phone" }).click();
  await expect(tech.getByRole("button", { name: "Correct SAR" })).toBeVisible();
});

test("with every required photo checked and the SAR signed, submit approves the job", async () => {
  await tech.goto(jobUrl);
  await takePhoto("Power meter at NIU");
  await takePhoto("Speed test");
  // AI is off in tests: the checks pass as the worker would record them.
  await sql("UPDATE verifi_photos SET status = 'PASSED', updated_at = now()");
  await tech.reload();
  await tech.getByRole("button", { name: "Submit installation" }).click();
  await expect(tech.getByRole("status").filter({ hasText: "Approved" })).toBeVisible();
});

test("Validation lists started jobs with search and filters; History shows the approved one", async () => {
  await tech.goto("/verifi/validation");
  const list = tech.getByRole("list", { name: "Validation" });
  await expect(list.getByRole("link")).toHaveCount(1);
  // Counts come from the server and ignore only the status tab: switching tabs changes none of them.
  const counts = () => Promise.all(["All", "In progress", "Approved"].map((tab) => tech.getByLabel(`${tab} count`).textContent()));
  await expect(tech.getByLabel("All count")).toHaveText("1");
  expect(await counts()).toEqual(["1", "0", "1"]);
  await tech.getByRole("tab", { name: /^In progress/ }).click();
  expect(await counts()).toEqual(["1", "0", "1"]);
  await expect(tech.getByText("No jobs match your search")).toBeVisible();
  await tech.getByRole("tab", { name: /^All/ }).click();
  await expect(list).toContainText("Maria Dela Cruz");
  await tech.getByRole("searchbox").fill("nobody-matches-this");
  await expect(tech.getByText("No jobs match your search")).toBeVisible();
  await tech.getByRole("searchbox").fill("Maria");
  await expect(list.getByRole("link")).toHaveCount(1);

  await tech.goto("/verifi/history");
  await expect(tech.getByRole("list", { name: "History" })).toContainText("Maria Dela Cruz");
});

test("Validation opens a cached job list saved before tab counts were added", async () => {
  const jobsRequest = (url: URL) => url.origin === API && url.pathname === "/verifi/jobs";
  let jobsUnavailable = false;
  await tech.route(jobsRequest, async (route) => {
    if (jobsUnavailable) return route.abort("internetdisconnected");
    const response = await route.fetch();
    const data = await response.json();
    delete data.counts;
    await route.fulfill({ response, json: data });
  });
  try {
    await tech.goto("/verifi/validation");
    const list = tech.getByRole("list", { name: "Validation" });
    await expect(list).toContainText("Maria Dela Cruz");
    jobsUnavailable = true;
    await tech.reload();
    await expect(list).toContainText("Maria Dela Cruz");
    await expect(tech.getByLabel("All count")).toHaveText("–");
  } finally {
    await tech.unroute(jobsRequest);
  }
});

test("the profile lists unsent photos, retries one and discards it after confirming", async () => {
  await tech.goto("/verifi/profile");
  // A photo for a job the server doesn't know, so it can never be sent.
  await tech.evaluate(
    () =>
      new Promise<void>((done) => {
        const open = indexedDB.open("nexus-verifi");
        open.onsuccess = () => {
          const tx = open.result.transaction(["profiles", "photos"], "readwrite");
          const profiles = tx.objectStore("profiles").getAll();
          profiles.onsuccess = () =>
            tx.objectStore("photos").put({
              clientId: crypto.randomUUID(),
              userKey: profiles.result[0].key,
              jobId: crypto.randomUUID(),
              category: "POWER_NIU",
              photo: new Blob(["jpeg"], { type: "image/jpeg" }),
              capturedAt: new Date().toISOString(),
              sha256: "a".repeat(64),
              queuedAt: Date.now(),
              attempts: 0,
              error: null,
            });
          tx.oncomplete = () => done();
        };
      }),
  );
  await tech.reload();
  const photo = tech.getByRole("listitem", { name: "Power meter at NIU" });
  await expect(photo).toBeVisible();
  await photo.getByRole("button", { name: "Retry now" }).click();
  await expect(photo).toContainText("Job not found.");
  await photo.getByRole("button", { name: "Discard" }).click();
  await tech.getByRole("alertdialog").getByRole("button", { name: "Discard photo" }).click();
  await expect(tech.getByText("All photos are synced.")).toBeVisible();
});
