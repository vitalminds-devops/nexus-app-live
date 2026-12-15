import { expect, test, type Locator, type Page, type Route } from "@playwright/test";
import { API, PASSWORD, captureFailures, resetAndSeed, signIn, WEB } from "./support";

// UI/UX 04D: technician field screens and the SAR form (docs/superpowers/plans/2026-12-14-uiux-phase-04d-field-sar.md).
// Tests are self-contained: after a failure Playwright restarts the worker, which reseeds.
captureFailures();

let tech: Page;

test.beforeAll(async ({ browser }) => {
  await resetAndSeed();
  tech = await signIn(browser, "tech", { width: 390, height: 844 });
});

test.afterAll(async () => {
  await tech?.context().close();
});

const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489", "hex");
const CORS = { "Access-Control-Allow-Origin": WEB, "Access-Control-Allow-Credentials": "true" };
const unavailable = (route: Route) => route.fulfill({ status: 503, headers: CORS, json: { message: "Controlled read failure" } });
const onlyGet = (handler: (route: Route) => unknown) => (route: Route) => (route.request().method() === "GET" ? handler(route) : route.fallback());

/** Field actions are 44 px tall (DESIGN-SYSTEM § 5.3). */
async function expectFieldTarget(control: Locator) {
  // Polled: dialogs zoom in, so an early measurement is scaled down.
  await expect.poll(async () => (await control.boundingBox())!.height, { message: await control.evaluate((el) => el.outerHTML.slice(0, 80)) }).toBeGreaterThanOrEqual(44);
}

async function techHeaders(page: Page) {
  const login = await page.request.post(`${API}/auth/login`, { data: { login: "tech", password: PASSWORD } });
  return { Authorization: `Bearer ${(await login.json()).accessToken}` };
}

async function apiGet(page: Page, path: string) {
  const response = await page.request.get(`${API}${path}`, { headers: await techHeaders(page) });
  expect(response.ok()).toBe(true);
  return response.json();
}

const declarations = async () => ((await apiGet(tech, "/tool-declarations?limit=50")) as unknown[]).length;

/** Setup through the API, so a test does not depend on an earlier one. */
async function declareViaApi() {
  const tools = (await apiGet(tech, "/tools")) as { id: string; name: string }[];
  const cleaver = tools.find((tool) => tool.name === "Fiber cleaver")!;
  const response = await tech.request.post(`${API}/tool-declarations`, {
    headers: await techHeaders(tech),
    multipart: {
      category: "OSP",
      items: JSON.stringify([{ toolId: cleaver.id, good: 1, defective: 0, missing: 0, returned: 0 }]),
      files: { name: "cleaver.png", mimeType: "image/png", buffer: PNG },
    },
  });
  expect(response.ok()).toBe(true);
  await tech.reload();
}

async function sign(pad: Locator) {
  await pad.scrollIntoViewIfNeeded();
  const { x, y, width, height } = (await pad.boundingBox())!;
  const session = await pad.page().context().newCDPSession(pad.page());
  for (const [i, [dx, dy]] of [[0.15, 0.6], [0.3, 0.3], [0.45, 0.65], [0.7, 0.4]].entries())
    await session.send("Input.dispatchTouchEvent", { type: i ? "touchMove" : "touchStart", touchPoints: [{ x: x + dx * width, y: y + dy * height }] });
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await session.detach();
}

async function openDeclare() {
  await tech.getByRole("button", { name: "Declare tools" }).click();
  return tech.getByRole("dialog", { name: "Declare tools" });
}

test.describe("Tools", () => {
  test.beforeEach(async () => {
    await tech.goto("/tools");
    await expect(tech.getByRole("heading", { name: "Tools", level: 1 })).toBeVisible();
  });

  test("a failed tools read says so with Retry instead of 'Every tool is on the list'", async () => {
    await tech.route((url) => url.pathname === "/tools", onlyGet(unavailable));
    const dialog = await openDeclare();
    await expect(dialog.getByRole("alert")).toContainText("Controlled read failure");
    await expect(dialog.getByText("Every tool is on the list")).toHaveCount(0);
    await expect(dialog.getByLabel("Add tool")).toBeDisabled();
    await tech.unrouteAll({ behavior: "ignoreErrors" });
    await expect(dialog.getByRole("button", { name: "Retry" })).toBeVisible();
    await dialog.getByRole("button", { name: "Retry" }).click();
    await expect(dialog.getByLabel("Add tool").locator("option", { hasText: "Fiber cleaver" })).toHaveCount(1);
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
  });

  test("three quick submits declare once, and focus returns to Declare tools", async () => {
    const before = await declarations();
    const dialog = await openDeclare();
    await dialog.getByLabel("Category").selectOption({ label: "OSP" });
    await dialog.getByLabel("Add tool").selectOption({ label: "Fiber cleaver" });
    await dialog.getByRole("group", { name: "Fiber cleaver" }).getByLabel("Good").fill("1");
    await dialog.getByLabel("Evidence files").setInputFiles({ name: "cleaver.png", mimeType: "image/png", buffer: PNG });
    let posts = 0;
    const count = (request: { method(): string; url(): string }) => { if (request.method() === "POST" && request.url().endsWith("/tool-declarations")) posts++; };
    tech.on("request", count);
    await dialog.locator("form").evaluate((form: HTMLFormElement) => { form.requestSubmit(); form.requestSubmit(); form.requestSubmit(); });
    await expect(dialog).toBeHidden();
    tech.off("request", count);
    expect(posts).toBe(1);
    expect(await declarations()).toBe(before + 1);
    await expect(tech.getByRole("button", { name: "Declare tools" })).toBeFocused();
  });

  test("Tools controls are field-sized", async () => {
    await declareViaApi();
    const card = tech.getByRole("listitem").filter({ hasText: "OSP" }).first();
    for (const control of [tech.getByRole("button", { name: "Declare tools" }), card.getByRole("button", { name: "Show files" }), card.getByRole("button", { name: "Withdraw" })])
      await expectFieldTarget(control);
    const dialog = await openDeclare();
    await dialog.getByLabel("Add tool").selectOption({ label: "Fiber cleaver" });
    await dialog.getByLabel("Evidence files").setInputFiles({ name: "cleaver.png", mimeType: "image/png", buffer: PNG });
    for (const control of [
      dialog.getByLabel("Category"), dialog.getByLabel("Add tool"), dialog.getByRole("button", { name: "Remove Fiber cleaver" }),
      dialog.getByRole("button", { name: "Remove cleaver.png" }), dialog.getByRole("button", { name: "Declare", exact: true }),
      dialog.getByRole("button", { name: "Cancel" }),
    ]) await expectFieldTarget(control);
    await dialog.getByRole("button", { name: "Cancel" }).click();
  });

  test("a failed files read offers Retry", async () => {
    await declareViaApi();
    const card = tech.getByRole("listitem").filter({ hasText: "OSP" }).first();
    await tech.route((url) => /\/tool-declarations\/[0-9a-f-]+$/.test(url.pathname), onlyGet(unavailable));
    await card.getByRole("button", { name: "Show files" }).click();
    await expect(card.getByText("Could not load the files.")).toBeVisible();
    await tech.unrouteAll({ behavior: "ignoreErrors" });
    await expect(card.getByRole("button", { name: "Retry" })).toBeVisible();
    await card.getByRole("button", { name: "Retry" }).click();
    await expect(card.getByRole("button", { name: "Download cleaver.png" })).toBeVisible();
  });

  test("Withdraw asks first: Cancel keeps it, confirming removes it", async () => {
    await declareViaApi();
    const before = await declarations();
    const card = tech.getByRole("listitem").filter({ hasText: "OSP" }).first();
    await card.getByRole("button", { name: "Withdraw" }).click();
    const confirm = tech.getByRole("alertdialog");
    await expect(confirm).toContainText("Withdraw");
    await confirm.getByRole("button", { name: "Cancel" }).click();
    await expect(card.getByRole("button", { name: "Withdraw" })).toBeFocused();
    expect(await declarations()).toBe(before);

    await card.getByRole("button", { name: "Withdraw" }).click();
    await confirm.getByRole("button", { name: "Withdraw" }).click();
    await expect(confirm).toBeHidden();
    await expect(tech.getByRole("button", { name: "Declare tools" })).toBeFocused();
    expect(await declarations()).toBe(before - 1);
  });
});

test.describe("SAR", () => {
  const sheet = () => tech.getByRole("dialog");

  test.beforeEach(async () => {
    await tech.goto("/today");
    // The list is read through the phone's offline store, so it exists once the list shows.
    await tech.getByRole("list", { name: "To do" }).waitFor();
    // Self-contained: a form left open by an earlier test keeps its draft on the phone (M12A), so start without one.
    await tech.evaluate(() => new Promise<void>((done) => {
      const open = indexedDB.open("nexus-offline");
      open.onsuccess = () => {
        const tx = open.result.transaction(["sarDrafts", "sarSaves"], "readwrite");
        tx.objectStore("sarDrafts").clear();
        tx.objectStore("sarSaves").clear();
        tx.oncomplete = () => done();
      };
    }));
    await tech.getByRole("list", { name: "To do" }).getByRole("button", { name: /Jose Rizal/ }).click();
    await sheet().getByRole("tab", { name: "SAR" }).click();
    await expect(sheet().getByRole("button", { name: /^(Create|Correct) SAR$/ })).toBeVisible();
  });

  test("the job sheet uses the full phone width", async () => {
    expect((await sheet().boundingBox())!.width).toBeCloseTo(390, 0);
  });

  test("a failed SAR read offers Retry", async () => {
    await sheet().getByRole("tab", { name: "Files" }).click();
    await tech.route((url) => url.pathname.endsWith("/sar"), onlyGet(unavailable));
    await sheet().getByRole("tab", { name: "SAR" }).click();
    await expect(sheet().getByRole("alert")).toContainText("The SAR could not be loaded.");
    await tech.unrouteAll({ behavior: "ignoreErrors" });
    await expect(sheet().getByRole("button", { name: "Retry" })).toBeVisible();
    await sheet().getByRole("button", { name: "Retry" }).click();
    await expect(sheet().getByRole("button", { name: "Create SAR" })).toBeVisible();
  });

  test("opening and cancelling the form moves focus to its heading and back to Create SAR", async () => {
    await sheet().getByRole("button", { name: "Create SAR" }).click();
    await expect(sheet().getByRole("heading", { name: "Service Acceptance Report" })).toBeFocused();
    await sheet().getByRole("button", { name: "Cancel" }).click();
    await expect(sheet().getByRole("button", { name: "Create SAR" })).toBeFocused();
  });

  test("the signature canvas is reachable by keyboard and says how to sign", async () => {
    await sheet().getByRole("button", { name: "Create SAR" }).click();
    const pad = sheet().getByLabel("Engineer signature", { exact: true });
    await pad.focus();
    await expect(pad).toBeFocused();
    await expect(pad).toHaveAccessibleDescription(/finger, stylus or mouse.*Keyboard signing is not available/);
  });

  test("SAR form controls are field-sized", async () => {
    await sheet().getByRole("button", { name: "Create SAR" }).click();
    await sheet().getByRole("button", { name: "Add material" }).click();
    for (const control of [
      sheet().getByLabel("Service type", { exact: true }), sheet().getByLabel("Location area", { exact: true }),
      sheet().getByRole("button", { name: "Clear engineer signature" }), sheet().getByRole("button", { name: "Add material" }),
      sheet().getByRole("button", { name: "Remove material" }), sheet().getByLabel("Material", { exact: true }),
      sheet().getByRole("button", { name: "Submit signed SAR" }), sheet().getByRole("button", { name: "Cancel" }),
    ]) await expectFieldTarget(control);
  });

  test("a failed material search offers Retry, and the found material can be changed", async () => {
    await sheet().getByRole("button", { name: "Create SAR" }).click();
    await sheet().getByRole("button", { name: "Add material" }).click();
    await tech.route((url) => url.pathname.endsWith("/sar/materials"), unavailable);
    await sheet().getByLabel("Material", { exact: true }).fill("FDC");
    await expect(sheet().getByText("Could not load the material catalog.")).toBeVisible();
    await tech.unrouteAll({ behavior: "ignoreErrors" });
    await expect(sheet().getByRole("button", { name: "Retry" })).toBeVisible();
    await sheet().getByRole("button", { name: "Retry" }).click();
    await sheet().getByText(/^FDC-1C · /).click();
    await expectFieldTarget(sheet().getByRole("button", { name: "Change material" }));
    await sheet().getByRole("button", { name: "Remove material" }).click();
  });

  test("three quick submits send one PUT and save revision 1", async () => {
    await sheet().getByRole("button", { name: "Create SAR" }).click();
    await sheet().getByLabel("Other description", { exact: true }).fill("Service visit");
    await sheet().getByLabel("Service or site A address", { exact: true }).fill("Calapan test address");
    await sheet().getByLabel("Service type", { exact: true }).selectOption("Fiber X");
    await sheet().getByLabel("Service activity status", { exact: true }).selectOption("Completed");
    await sheet().getByLabel("Service provider type", { exact: true }).selectOption("MSP");
    await sheet().getByLabel("Location area", { exact: true }).fill("Oriental Mindoro");
    await sign(sheet().getByLabel("Engineer signature", { exact: true }));
    await sign(sheet().getByLabel("Customer signature", { exact: true }));
    // A changed choice still clears both signatures.
    await sheet().getByLabel("Service type", { exact: true }).selectOption("SME");
    await expect(sheet().getByRole("button", { name: "Clear engineer signature" })).toBeDisabled();
    await expect(sheet().getByRole("button", { name: "Clear customer signature" })).toBeDisabled();
    await sheet().getByLabel("Service type", { exact: true }).selectOption("Fiber X");
    await sign(sheet().getByLabel("Engineer signature", { exact: true }));
    await sign(sheet().getByLabel("Customer signature", { exact: true }));

    let puts = 0;
    const count = (request: { method(): string; url(): string }) => { if (request.method() === "PUT" && request.url().endsWith("/sar")) puts++; };
    tech.on("request", count);
    await sheet().locator("form").evaluate((form: HTMLFormElement) => { form.requestSubmit(); form.requestSubmit(); form.requestSubmit(); });
    await expect(sheet().getByText("Revision 1", { exact: true })).toBeVisible();
    tech.off("request", count);
    expect(puts).toBe(1);
    await expect(sheet().getByRole("button", { name: "Correct SAR" })).toBeFocused();
  });
});
