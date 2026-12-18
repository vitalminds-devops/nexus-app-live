import { expect, test, type Locator, type Page } from "@playwright/test";
import { captureFailures, resetAndSeed, signIn, WEB } from "./support";

// M12A (decision 0013 § 20): the Nexus SAR on the Today page without signal, for every technician.
test.describe.configure({ mode: "serial" });
captureFailures();

let tech: Page;
const CORS = { "Access-Control-Allow-Origin": WEB, "Access-Control-Allow-Credentials": "true" };
const sheet = () => tech.getByRole("dialog");
const OFFLINE = "Offline. Showing what this phone saved; signed SARs are sent when you have signal.";

test.beforeAll(async ({ browser }) => {
  await resetAndSeed();
  tech = await signIn(browser, "tech", { width: 390, height: 844 });
});

test.afterAll(async () => {
  await tech?.context().close();
});

async function openSar() {
  await tech.getByRole("list", { name: "To do" }).getByRole("button", { name: /Jose Rizal/ }).click();
  await sheet().getByRole("tab", { name: "SAR" }).click();
}

async function sign(pad: Locator, invertStroke = false) {
  await pad.scrollIntoViewIfNeeded();
  const { x, y, width, height } = (await pad.boundingBox())!;
  const session = await pad.page().context().newCDPSession(pad.page());
  for (const [i, [dx, dy]] of [[0.15, 0.6], [0.3, 0.3], [0.45, 0.65], [0.7, 0.4]].entries())
    await session.send("Input.dispatchTouchEvent", { type: i ? "touchMove" : "touchStart", touchPoints: [{ x: x + dx * width, y: y + (invertStroke ? 1 - dy : dy) * height }] });
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await session.detach();
}

/** Every required field, then both signatures (an edit clears them, Q0013-2). */
async function completeAndSign(description: string) {
  await sheet().getByLabel("Other description", { exact: true }).fill(description);
  await sheet().getByLabel("Service or site A address", { exact: true }).fill("Calapan test address");
  await sheet().getByLabel("Service type", { exact: true }).selectOption("Fiber X");
  await sheet().getByLabel("Service activity status", { exact: true }).selectOption("Completed");
  await sheet().getByLabel("Service provider type", { exact: true }).selectOption("MSP");
  await sheet().getByLabel("Location area", { exact: true }).fill("Oriental Mindoro");
  await sign(sheet().getByLabel("Engineer signature", { exact: true }));
  await sign(sheet().getByLabel("Customer signature", { exact: true }));
}

/** Nexus's own Sign out, from the phone's navigation drawer (still open after a cancelled prompt). */
async function signOutFromMenu() {
  await expect(tech.getByRole("alertdialog")).toBeHidden();
  const account = tech.getByRole("button", { name: /Teo Ramos/ });
  if (!(await account.isVisible())) await tech.getByRole("button", { name: "Open menu" }).click();
  await account.click();
  await tech.getByRole("menuitem", { name: "Sign out" }).click();
}

/** What the phone keeps for the SAR, by store. */
const stored = () =>
  tech.evaluate(
    () =>
      new Promise<Record<string, number>>((done) => {
        const open = indexedDB.open("nexus-offline");
        open.onsuccess = () => {
          const tx = open.result.transaction(["sarDrafts", "sarSaves"]);
          const counts: Record<string, number> = {};
          for (const name of ["sarDrafts", "sarSaves"]) {
            const count = tx.objectStore(name).count();
            count.onsuccess = () => (counts[name] = count.result);
          }
          tx.oncomplete = () => done(counts);
        };
      }),
  );

test("after one visit, Today and the SAR opened there open without signal", async () => {
  await tech.goto("/today");
  await openSar();
  await expect(sheet().getByRole("button", { name: "Create SAR" })).toBeVisible();
  await tech.keyboard.press("Escape");
  await tech.waitForFunction(async () => (await navigator.serviceWorker.ready).active?.state === "activated");
  await expect
    .poll(() =>
      tech.evaluate(async () => {
        const cache = await caches.open("shell-today-v1");
        const missing = [];
        for (const src of ["/today", ...[...document.scripts].map((s) => s.src).filter(Boolean)]) if (!(await cache.match(src))) missing.push(src);
        return missing;
      }),
    )
    .toEqual([]);

  // VeriFi's worker starting up afterwards leaves Today's cache alone (and Today's leaves VeriFi's).
  await tech.goto("/verifi");
  await tech.waitForFunction(async () => (await navigator.serviceWorker.ready).active?.state === "activated");
  await expect.poll(() => tech.evaluate(async () => (await caches.keys()).sort())).toEqual(["shell-today-v1", "shell-verifi-v1"]);
  await tech.goto("/today");
  // Today's list means its session refresh has finished: cutting signal mid-refresh would lose the new token.
  await expect(tech.getByRole("list", { name: "To do" })).toBeVisible();

  await tech.context().setOffline(true);
  await tech.reload();
  await expect(tech.getByText(OFFLINE)).toBeVisible();
  await openSar();
  await expect(sheet().getByRole("button", { name: "Create SAR" })).toBeVisible();
  // Signal returns: the refresh cookie restores the session.
  await tech.context().setOffline(false);
  await expect(tech.getByText(OFFLINE)).toBeHidden();
  await tech.keyboard.press("Escape");
});

test("a SAR draft restores its details and both visible signatures after reloading", async () => {
  await tech.goto("/today");
  await openSar();
  await sheet().getByRole("button", { name: "Create SAR" }).click();
  await sheet().getByLabel("Other description", { exact: true }).fill("Kept on the phone");
  const engineer = sheet().getByRole("img", { name: "Engineer signature" });
  const customer = sheet().getByRole("img", { name: "Customer signature" });
  const png = (pad: Locator) => pad.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL("image/png"));
  const blank = await png(engineer);
  await sign(engineer);
  await sign(customer, true);
  const engineerInk = await png(engineer);
  const customerInk = await png(customer);
  expect(engineerInk).not.toBe(blank);
  expect(customerInk).not.toBe(blank);
  expect(customerInk).not.toBe(engineerInk);
  await tech.keyboard.press("Escape");
  await expect.poll(async () => (await stored()).sarDrafts).toBe(1);
  await tech.reload();
  await openSar();
  await sheet().getByRole("button", { name: "Create SAR" }).click();
  await expect(sheet().getByLabel("Other description", { exact: true })).toHaveValue("Kept on the phone");
  await expect.poll(async () => (await png(engineer)) === engineerInk).toBe(true);
  await expect.poll(async () => (await png(customer)) === customerInk).toBe(true);
  await sheet().getByRole("button", { name: "Clear engineer signature" }).click();
  await expect.poll(async () => (await png(engineer)) === blank).toBe(true);
  await expect.poll(async () => (await png(customer)) === customerInk).toBe(true);
  await sheet().getByRole("button", { name: "Cancel" }).click();
});

test("a SAR signed without signal waits on the phone and is sent when signal returns", async () => {
  await tech.goto("/today");
  await openSar();
  await sheet().getByRole("button", { name: "Create SAR" }).click();
  await completeAndSign("Signed offline");
  await tech.context().setOffline(true);
  await sheet().getByRole("button", { name: "Submit signed SAR" }).click();
  await expect(sheet().getByRole("status").filter({ hasText: "saved on this phone and will be sent when you have signal" })).toBeVisible();
  expect(await stored()).toEqual({ sarDrafts: 1, sarSaves: 1 });

  await tech.context().setOffline(false);
  await expect(sheet().getByText("Revision 1", { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(sheet().getByText("saved on this phone", { exact: false })).toBeHidden();
  expect(await stored()).toEqual({ sarDrafts: 0, sarSaves: 0 });
  await tech.keyboard.press("Escape");
});

test("a queued SAR refused for being after the dispatch day keeps its draft and says to contact Dispatch", async () => {
  await tech.goto("/today");
  await openSar();
  await sheet().getByRole("button", { name: "Correct SAR" }).click();
  await completeAndSign("Signed late");
  await tech.context().setOffline(true);
  await sheet().getByRole("button", { name: "Submit signed SAR" }).click();
  await expect(sheet().getByRole("status").filter({ hasText: "will be sent when you have signal" })).toBeVisible();

  // By the time signal returns the dispatch day is over: Nexus answers a technician's late SAR with 404.
  await tech.route(
    (url) => url.pathname.endsWith("/sar"),
    (route) => (route.request().method() === "PUT" ? route.fulfill({ status: 404, headers: CORS, json: { message: "Not Found", statusCode: 404 } }) : route.fallback()),
  );
  await tech.context().setOffline(false);
  const notice = sheet().getByRole("alert").filter({ hasText: "Contact Dispatch." });
  await expect(notice).toContainText("the dispatch day has passed or the job order was reassigned. Your draft is kept on this phone.");
  await tech.unrouteAll({ behavior: "ignoreErrors" });
  // Nothing is lost: the notice, the save and its draft survive a reload, until the technician deletes them.
  await tech.reload();
  await openSar();
  await expect(sheet().getByRole("alert").filter({ hasText: "Contact Dispatch." })).toBeVisible();
  expect(await stored()).toEqual({ sarDrafts: 1, sarSaves: 1 });
  await sheet().getByRole("button", { name: "Delete draft from this phone" }).click();
  await expect(sheet().getByRole("alert").filter({ hasText: "Contact Dispatch." })).toBeHidden();
  expect(await stored()).toEqual({ sarDrafts: 0, sarSaves: 0 });
  await tech.keyboard.press("Escape");
});

test("signing out with a signed SAR not sent yet offers Sync now; deleting it is a separate choice", async () => {
  await tech.goto("/today");
  await openSar();
  await sheet().getByRole("button", { name: "Correct SAR" }).click();
  await completeAndSign("Waiting at sign-out");
  // Signal comes back only after the sign-out prompt opens, and the sync is held back so the save is still waiting.
  await tech.route(
    (url) => url.pathname.endsWith("/sar"),
    (route) => (route.request().method() === "PUT" ? route.abort("internetdisconnected") : route.fallback()),
  );
  await sheet().getByRole("button", { name: "Submit signed SAR" }).click();
  await expect(sheet().getByRole("status").filter({ hasText: "will be sent when you have signal" })).toBeVisible();
  await tech.keyboard.press("Escape");

  await signOutFromMenu();
  const prompt = tech.getByRole("alertdialog");
  await expect(prompt).toContainText("1 signed SAR saved on this phone hasn't been sent yet. Sync it before signing out.");
  await expect(prompt.getByRole("button", { name: "Sync now" })).toBeFocused();
  await prompt.getByRole("button", { name: "Sync now" }).click();
  await expect(prompt).toContainText("Some SARs could not be sent.");
  await expect(prompt.getByRole("button", { name: "Delete 1 unsent SAR and sign out" })).toBeVisible();
  await prompt.getByRole("button", { name: "Cancel" }).click();
  expect((await stored()).sarSaves).toBe(1);

  await signOutFromMenu();
  await prompt.getByRole("button", { name: "Delete 1 unsent SAR and sign out" }).click();
  await expect(tech).toHaveURL(/\/login$/);
  expect(await stored()).toEqual({ sarDrafts: 0, sarSaves: 0 });
  await tech.unrouteAll({ behavior: "ignoreErrors" });
});
