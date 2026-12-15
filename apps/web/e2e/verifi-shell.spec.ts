import { expect, test, type Page } from "@playwright/test";
import { captureFailures, PASSWORD, resetAndSeedDispatch, signIn, submitLogin, WEB } from "./support";

// VeriFi M12: the area shell, its gate, offline start (0013 Q0013-3, option A) and the service worker (guide 9.6).
test.describe.configure({ mode: "serial" });
captureFailures();

const PHONE = { width: 390, height: 844 };
let phone: Page;

test.beforeAll(async ({ browser }) => {
  // The dispatch seed adds a second crew, whose leader takes over a phone below.
  await resetAndSeedDispatch();
  phone = await signIn(browser, "tech", PHONE);
});

test.afterAll(async () => {
  await phone?.context().close();
});

const hello = (page: Page, name: string) => page.getByRole("heading", { name: `Hello, ${name}` });

/** Until the service worker holds this page and every script it loaded; API answers are never in its cache. */
async function cachedForOffline(page: Page) {
  await page.waitForFunction(async () => (await navigator.serviceWorker.ready).active?.state === "activated");
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const cache = await caches.open("verifi-shell-v1");
        const missing = [];
        for (const src of ["/verifi", ...[...document.scripts].map((s) => s.src).filter(Boolean)]) if (!(await cache.match(src))) missing.push(src);
        return missing;
      }),
    )
    .toEqual([]);
}

/** What VeriFi keeps on this phone, by store. */
const stored = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<Record<string, number>>((done, fail) => {
        const open = indexedDB.open("nexus-verifi");
        open.onerror = () => fail(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction(["profiles", "photos", "jobs"]);
          const counts: Record<string, number> = {};
          for (const name of ["profiles", "photos", "jobs"]) {
            const count = tx.objectStore(name).count();
            count.onsuccess = () => (counts[name] = count.result);
          }
          tx.oncomplete = () => done(counts);
        };
      }),
  );

/** A photo waiting on the phone, as the capture screen (M13) will queue it; `userKey` is whose it is. */
const queueAPhoto = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((done, fail) => {
        const open = indexedDB.open("nexus-verifi");
        open.onsuccess = () => {
          const tx = open.result.transaction(["profiles", "photos"], "readwrite");
          const profiles = tx.objectStore("profiles").getAll();
          profiles.onsuccess = () =>
            tx.objectStore("photos").put({
              clientId: crypto.randomUUID(),
              userKey: profiles.result[0].key,
              userName: profiles.result[0].name,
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
          tx.onerror = () => fail(tx.error);
        };
      }),
  );

test("a technician opens VeriFi from the sidebar into its own phone shell", async () => {
  await phone.getByRole("button", { name: "Open menu" }).click();
  await phone.getByRole("link", { name: "VeriFi" }).click();
  await expect(phone).toHaveURL(/\/verifi$/);
  await expect(hello(phone, "Teo Ramos")).toBeVisible();
  await expect(phone.getByText("Connected")).toBeVisible();
  const nav = phone.getByRole("navigation", { name: "Main navigation" });
  for (const name of ["Home", "Jobs", "Validation", "Profile"]) await expect(nav.getByRole("link", { name })).toBeVisible();
  // No Nexus sidebar in the area.
  await expect(phone.getByRole("button", { name: "Open menu" })).toHaveCount(0);
  await nav.getByRole("link", { name: "Jobs" }).click();
  await expect(phone.getByRole("heading", { name: "Jobs" })).toBeVisible();
});

test("the service worker controls VeriFi pages and no Nexus page", async () => {
  await phone.goto("/verifi");
  await phone.waitForFunction(async () => (await navigator.serviceWorker.ready).active?.state === "activated");
  await phone.reload();
  expect(await phone.evaluate(() => navigator.serviceWorker.controller?.scriptURL)).toBe(`${WEB}/verifi-sw.js`);
  expect(await phone.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map((r) => r.scope))).toEqual([`${WEB}/verifi`]);
  await phone.goto("/today");
  await expect(phone.getByRole("button", { name: "Open menu" })).toBeVisible();
  expect(await phone.evaluate(() => navigator.serviceWorker.controller)).toBeNull();
});

test("after one visit, /verifi opens without signal from the phone's saved profile", async () => {
  await phone.goto("/verifi");
  await expect(hello(phone, "Teo Ramos")).toBeVisible();
  await cachedForOffline(phone);
  expect(await phone.evaluate(async () => (await (await caches.open("verifi-shell-v1")).keys()).filter((r) => !r.url.startsWith(location.origin)))).toEqual([]);

  await phone.context().setOffline(true);
  await phone.reload();
  await expect(phone.getByText("Offline · showing what's saved on this phone")).toBeVisible();
  await expect(hello(phone, "Teo Ramos")).toBeVisible();
  await expect(phone.getByRole("button", { name: "Sign out" })).toBeDisabled();

  // Signal returns: the refresh cookie restores the session.
  await phone.context().setOffline(false);
  await expect(phone.getByText("Connected")).toBeVisible();
  await expect(phone.getByText("Offline · showing what's saved on this phone")).toBeHidden();
});

test("only the server refusing the session signs out, and the saved profile goes with it", async ({ browser }) => {
  // Service workers blocked so the routed refresh is the page's own request.
  const context = await browser.newContext({ baseURL: WEB, viewport: PHONE, serviceWorkers: "block" });
  const page = await context.newPage();
  try {
    await page.goto("/login");
    await submitLogin(page, "tech-member", PASSWORD);
    await page.getByRole("button", { name: "Open menu" }).waitFor();
    await page.goto("/verifi");
    await expect(hello(page, "Lia Cruz")).toBeVisible();
    await queueAPhoto(page);

    // A server error is not a refusal: the area opens offline from the saved profile.
    await page.route("**/auth/refresh", (route) => route.fulfill({ status: 503, body: "{}" }));
    await page.reload();
    await expect(page.getByText("Offline · showing what's saved on this phone")).toBeVisible();

    await page.route("**/auth/refresh", (route) => route.fulfill({ status: 401, body: "{}" }));
    await page.reload();
    await expect(page).toHaveURL(/\/login$/);
    // The profile and cached jobs are gone; the unsent photo waits for its owner (or a warned new user).
    expect(await stored(page)).toEqual({ profiles: 0, photos: 1, jobs: 0 });
  } finally {
    await context.close();
  }
});

test("a user without a VeriFi permission is sent back to Nexus", async ({ browser }) => {
  const sales = await signIn(browser, "sales", PHONE);
  try {
    await sales.getByRole("button", { name: "Open menu" }).click();
    await expect(sales.getByRole("link", { name: "VeriFi" })).toHaveCount(0);
    await sales.keyboard.press("Escape");
    await sales.goto("/verifi");
    await expect(sales).toHaveURL(/\/sales$/);
  } finally {
    await sales.context().close();
  }
});

test("another user signing in on the phone is warned before the previous user's unsent photos are deleted", async ({ browser }) => {
  const page = await signIn(browser, "tech-member");
  try {
    await page.goto("/verifi");
    await expect(hello(page, "Lia Cruz")).toBeVisible();
    await cachedForOffline(page);
    await queueAPhoto(page);
    // Signed out from a Nexus page, which can't reach VeriFi's storage: the photo stays.
    await page.goto("/today");
    await page.getByRole("button", { name: /Lia Cruz/ }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login$/);
    // After that sign-out the saved profile no longer opens the area offline.
    await page.context().setOffline(true);
    await page.goto("/verifi").catch(() => undefined);
    await expect(page.getByText("This phone has no saved VeriFi sign-in.", { exact: false })).toBeVisible();
    await page.context().setOffline(false);

    await page.goto("/login");
    await submitLogin(page, "tech-next", PASSWORD);
    await page.getByRole("button", { name: "Collapse or expand the sidebar" }).waitFor();
    await page.goto("/verifi");
    const warning = page.getByRole("alertdialog");
    await expect(warning).toContainText("1 unsent photo from Lia Cruz will be deleted from this phone.");
    await warning.getByRole("button", { name: "Delete and continue" }).click();
    await expect(hello(page, "Nico Reyes")).toBeVisible();
    expect(await stored(page)).toEqual({ profiles: 1, photos: 0, jobs: 0 });
  } finally {
    await page.context().close();
  }
});

test("signing out of VeriFi warns about unsent photos, then clears the phone", async () => {
  await phone.goto("/verifi");
  await expect(hello(phone, "Teo Ramos")).toBeVisible();
  await queueAPhoto(phone);
  await phone.getByRole("button", { name: "Sign out" }).click();
  const warning = phone.getByRole("alertdialog");
  await expect(warning).toContainText("1 photo hasn't been sent yet. Signing out deletes it from this phone.");
  await warning.getByRole("button", { name: "Sign out" }).click();
  await expect(phone).toHaveURL(/\/login$/);
  expect(await stored(phone)).toEqual({ profiles: 0, photos: 0, jobs: 0 });
});
