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
        const cache = await caches.open("shell-verifi-v1");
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

/** Each queued photo's owner and how often sending it was tried. */
const photoTries = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ userKey: string; attempts: number }[]>((done, fail) => {
        const open = indexedDB.open("nexus-verifi");
        open.onsuccess = () => {
          const all = open.result.transaction("photos").objectStore("photos").getAll();
          all.onsuccess = () => done(all.result.map((p: { userKey: string; attempts: number }) => ({ userKey: p.userKey, attempts: p.attempts })));
          all.onerror = () => fail(all.error);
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

test("the service worker controls VeriFi pages and, apart from Today (M12A), no Nexus page", async () => {
  await phone.goto("/verifi");
  await phone.waitForFunction(async () => (await navigator.serviceWorker.ready).active?.state === "activated");
  await phone.reload();
  expect(await phone.evaluate(() => navigator.serviceWorker.controller?.scriptURL)).toBe(`${WEB}/offline-sw.js`);
  const scopes = await phone.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map((r) => r.scope));
  expect(scopes).toContain(`${WEB}/verifi`);
  expect(scopes.every((scope) => [`${WEB}/verifi`, `${WEB}/today`].includes(scope))).toBe(true);
  await phone.goto("/tools");
  await expect(phone.getByRole("button", { name: "Open menu" })).toBeVisible();
  expect(await phone.evaluate(() => navigator.serviceWorker.controller)).toBeNull();
});

test("after one visit, /verifi opens without signal from the phone's saved profile", async () => {
  await phone.goto("/verifi");
  await expect(hello(phone, "Teo Ramos")).toBeVisible();
  await cachedForOffline(phone);
  expect(await phone.evaluate(async () => (await (await caches.open("shell-verifi-v1")).keys()).filter((r) => !r.url.startsWith(location.origin)))).toEqual([]);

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

test("another user's unsent photos stay on the phone, hidden and unsent, until that user signs in again", async ({ browser }) => {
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

    // Someone else signs in: no prompt, and Lia's photo is neither shown to them nor sent with their session.
    await page.goto("/login");
    await submitLogin(page, "tech-next", PASSWORD);
    await page.getByRole("button", { name: "Collapse or expand the sidebar" }).waitFor();
    await page.goto("/verifi");
    await expect(hello(page, "Nico Reyes")).toBeVisible();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await page.waitForTimeout(1500);
    const [lias] = await photoTries(page);
    expect(lias.attempts).toBe(0);
    // Nico has nothing unsent, so his sign-out is the plain one.
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.getByRole("alertdialog")).toContainText("Saved jobs are removed from this phone.");
    await page.getByRole("alertdialog").getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login$/);

    // Lia is back: her photo is hers to send again (its made-up job is refused, so it stays, tried once more).
    await submitLogin(page, "tech-member", PASSWORD);
    await page.getByRole("button", { name: "Collapse or expand the sidebar" }).waitFor();
    await page.goto("/verifi");
    await expect(hello(page, "Lia Cruz")).toBeVisible();
    await expect.poll(async () => (await photoTries(page)).map((p) => [p.userKey === lias.userKey, p.attempts > 0])).toEqual([[true, true]]);
  } finally {
    await page.context().close();
  }
});

test("signing out with unsent photos offers Sync now; deleting them is a separate, explicit choice", async () => {
  await phone.goto("/verifi");
  await expect(hello(phone, "Teo Ramos")).toBeVisible();
  await queueAPhoto(phone);
  await phone.getByRole("button", { name: "Sign out" }).click();
  const dialog = phone.getByRole("alertdialog");
  await expect(dialog).toContainText("1 photo hasn't been sent yet. Sync it before signing out.");
  await expect(dialog.getByRole("button", { name: "Sync now" })).toBeFocused();
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeVisible();

  // Its made-up job is refused, so the photo stays and the dialog says so.
  await dialog.getByRole("button", { name: "Sync now" }).click();
  await expect(dialog).toContainText("Some photos still need attention.");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  // Still signed in: the profile and the photo stay (Home's saved dispatches too, M13).
  expect(await stored(phone)).toMatchObject({ profiles: 1, photos: 1 });

  await phone.getByRole("button", { name: "Sign out" }).click();
  await dialog.getByRole("button", { name: "Delete 1 unsent photo and sign out" }).click();
  await expect(phone).toHaveURL(/\/login$/);
  expect(await stored(phone)).toEqual({ profiles: 0, photos: 0, jobs: 0 });
});
