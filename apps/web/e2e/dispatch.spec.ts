import { expect, test, type Page } from "@playwright/test";
import { API, PASSWORD, WEB, captureFailures, pickDay, resetAndSeed, resetAndSeedDispatch, signIn, moveCard } from "./support";

captureFailures();
test.use({ actionTimeout: 10_000 });
test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

async function dispatchApi(page: Page) {
  const login = await page.request.post(`${API}/auth/login`, { data: { login: "dispatch", password: PASSWORD } });
  expect(login.ok()).toBe(true);
  const { accessToken } = await login.json();
  return async (pathname: string, data?: object) => {
    const response = await page.request.fetch(`${API}${pathname}`, {
      method: data ? "POST" : "GET", data, headers: { Authorization: `Bearer ${accessToken}` },
    });
    expect(response.ok(), `${pathname} returned ${response.status()}`).toBe(true);
    return response.json();
  };
}

async function openBoardOrder(page: Page, number: string) {
  await page.getByRole("button", { name: new RegExp(`\\b${number}\\b`) }).filter({ hasText: number }).click();
  return page.getByRole("dialog", { name: number, exact: true });
}

async function expectToday(page: Page, number: string, list?: "To do" | "Done") {
  const fresh = page.waitForResponse((response) => new URL(response.url()).pathname === "/technician/today" && response.ok());
  await page.reload();
  const rows = await (await fresh).json();
  const matches = rows.filter((row: { jobOrder: { joNumber: string } }) => row.jobOrder.joNumber === number);
  expect(matches).toHaveLength(list ? 1 : 0);
  const cards = page.getByRole("listitem").filter({ hasText: number });
  if (list) {
    await expect(page.getByRole("list", { name: list }).getByRole("listitem").filter({ hasText: number })).toHaveCount(1);
    await expect(cards).toHaveCount(1);
  } else {
    await expect(cards).toHaveCount(0);
  }
}

test("Dispatch hands off a visit to a replacement crew and records the outcome", async ({ browser }) => {
  test.setTimeout(120_000);
  await resetAndSeedDispatch();
  const staff = await signIn(browser, "dispatch");
  const api = await dispatchApi(staff);
  const [{ id, joNumber }] = await api("/job-orders?status=FOR_DISPATCH");
  const orderPath = `/job-orders/${id}`;
  const phone = { width: 375, height: 800 };
  const [leader, member, nextLeader, nextMember, driver, viewer] = await Promise.all([
    signIn(browser, "tech", phone), signIn(browser, "tech-member", phone),
    signIn(browser, "tech-next", phone), signIn(browser, "tech-next-member", phone),
    signIn(browser, "tech-driver", phone), signIn(browser, "viewer"),
  ]);

  await staff.goto("/dispatch");
  await staff.getByRole("link", { name: /^For dispatch/ }).click();
  await staff.getByRole("button", { name: `Actions for ${joNumber}`, exact: true }).click();
  await staff.getByRole("menuitem", { name: "Dispatched", exact: true }).click();
  const assignment = staff.getByRole("dialog", { name: `${joNumber} → Dispatched` });
  await assignment.getByLabel("Leader", { exact: true }).selectOption({ label: "Teo Ramos · Crew Alpha" });
  await expect(assignment.getByRole("checkbox", { name: "Lia Cruz" })).toBeChecked();
  await assignment.getByLabel("Remarks (optional)").fill("Use side gate");
  await assignment.getByRole("button", { name: "Move to Dispatched" }).click();
  await expect(assignment).toBeHidden();
  const [original] = await api(`${orderPath}/dispatches`);
  expect(original).toMatchObject({ statusAtEnd: null, leader: { firstName: "Teo" } });

  await staff.goto("/dispatch");
  let sheet = await openBoardOrder(staff, joNumber);
  await sheet.getByRole("tab", { name: "Dispatches", exact: true }).click();
  const attempt = () => sheet.getByRole("listitem").filter({ hasText: "Attempt 1" });
  await expect(attempt()).toHaveCount(1);
  await expect(attempt()).toContainText("Crew Alpha");
  await expect(attempt()).toContainText("Leader Teo Ramos · Lia Cruz");
  await Promise.all([expectToday(leader, joNumber, "To do"), expectToday(member, joNumber, "To do"),
    expectToday(nextLeader, joNumber), expectToday(nextMember, joNumber), expectToday(driver, joNumber)]);

  await viewer.goto("/job-orders?status=DISPATCHED");
  await viewer.getByRole("row").filter({ hasText: joNumber }).click();
  const viewerSheet = viewer.getByRole("dialog", { name: joNumber, exact: true });
  await viewerSheet.getByRole("tab", { name: "Dispatches", exact: true }).click();
  await expect(viewerSheet.getByText("Attempt 1 · Crew Alpha")).toBeVisible();
  await expect(viewerSheet.getByRole("button", { name: "Change crew" })).toHaveCount(0);

  await attempt().getByRole("button", { name: "Change crew" }).click();
  const change = staff.getByRole("dialog", { name: "Change crew" });
  await expect(change.getByRole("button", { name: "Save" })).toBeDisabled();
  await change.getByLabel("Crew", { exact: true }).selectOption({ label: "Crew Bravo" });
  await change.getByRole("button", { name: "Save" }).click();
  await expect(change).toBeHidden();
  await staff.reload();
  sheet = await openBoardOrder(staff, joNumber);
  await sheet.getByRole("tab", { name: "Dispatches", exact: true }).click();
  await expect(attempt()).toHaveCount(1);
  await expect(attempt()).toContainText("Crew Bravo");
  await expect(attempt()).toContainText("Leader Nico Reyes · Driver Rene Santos · Mia Lopez");
  await expect(attempt()).toContainText("Use side gate");
  expect(await api(`${orderPath}/dispatches`)).toEqual([expect.objectContaining({ id: original.id, statusAtEnd: null })]);
  await Promise.all([expectToday(leader, joNumber), expectToday(member, joNumber),
    expectToday(nextLeader, joNumber, "To do"), expectToday(nextMember, joNumber, "To do"), expectToday(driver, joNumber)]);

  const historyBefore = await api(`${orderPath}/history`);
  await sheet.getByRole("tab", { name: "Overview", exact: true }).click();
  await sheet.getByRole("button", { name: "Move or hold", exact: true }).click();
  await staff.getByRole("menuitem", { name: "Resolved", exact: true }).click();
  const outcome = staff.getByRole("dialog", { name: `${joNumber} → Resolved` });
  const account = outcome.getByLabel("Customer account number");
  const submit = outcome.getByRole("button", { name: "Move to Resolved" });
  await submit.click();
  await expect(outcome).toBeVisible();
  expect(await account.evaluate((field: HTMLInputElement) => field.validity.valueMissing)).toBe(true);
  expect(await api(orderPath)).toMatchObject({ status: "DISPATCHED" });
  expect(await api(`${orderPath}/history`)).toEqual(historyBefore);
  await account.fill("ACC-PHASE3-VISIT");
  await outcome.getByLabel("Note (optional)").fill("Verified service restored");
  await submit.click();
  await expect(outcome).toBeHidden();
  await staff.reload();
  sheet = await openBoardOrder(staff, joNumber);
  await expect(sheet.getByText("Resolved", { exact: true }).first()).toBeVisible();
  await expect(sheet.getByText("ACC-PHASE3-VISIT", { exact: true })).toBeVisible();
  const history = sheet.getByRole("listitem").filter({ hasText: "Dispatched → Resolved" });
  await expect(history).toHaveCount(1);
  await expect(history).toContainText("Verified service restored");
  await expect(history).toContainText("Dina Cruz");
  expect(await api(`${orderPath}/dispatches`)).toEqual([expect.objectContaining({
    id: original.id, statusAtEnd: "RESOLVED", endedAt: expect.any(String),
  })]);
  await expectToday(nextMember, joNumber, "Done");
});

test("an open outcome form cannot close a replacement with the same dispatch time", async ({ browser }) => {
  await resetAndSeedDispatch();
  const staff = await signIn(browser, "dispatch");
  const api = await dispatchApi(staff);
  const [{ id, joNumber }] = await api("/job-orders?status=FOR_DISPATCH");
  const [{ id: crewId }] = await api("/crews");
  const path = `/job-orders/${id}`;
  const transition = (data: object) => api(`${path}/transitions`, data);
  const original = await transition({ to: "DISPATCHED", crewId });
  await staff.goto("/job-orders?status=DISPATCHED");
  await staff.getByRole("button", { name: `Actions for ${joNumber}`, exact: true }).click();
  await staff.getByRole("menuitem", { name: "Resolved", exact: true }).click();
  const form = staff.getByRole("dialog", { name: `${joNumber} → Resolved` });
  await form.getByLabel("Customer account number").fill("ACC-STALE");

  await transition({ to: "RESCHEDULED", note: "Reassign visit", expectedDispatchId: original.openDispatchId });
  await transition({ to: "FOR_DISPATCH", installationSchedule: new Date(Date.now() + 60_000).toISOString() });
  const replacement = await transition({ to: "DISPATCHED", crewId, dispatchedAt: original.dispatchedAt });
  expect(replacement.openDispatchId).not.toBe(original.openDispatchId);
  const history = await api(`${path}/history`);
  const attempts = await api(`${path}/dispatches`);
  const submitted = staff.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === `${path}/transitions`);
  await form.getByRole("button", { name: "Move to Resolved" }).click();
  const rejected = await submitted;
  expect(rejected.status()).toBe(409);
  expect(rejected.request().postDataJSON()).toMatchObject({ expectedDispatchId: original.openDispatchId });
  await expect(form.getByText(/dispatch attempt or schedule changed/)).toBeVisible();
  await expect(form.getByLabel("Customer account number")).toHaveValue("ACC-STALE");
  expect(await api(path)).toMatchObject({ openDispatchId: replacement.openDispatchId, status: "DISPATCHED" });
  expect(await api(`${path}/dispatches`)).toEqual(attempts);
  expect(await api(`${path}/history`)).toEqual(history);
});

test("Dispatch restores keyboard order and groups and retries the selected day", async ({ browser }) => {
  test.setTimeout(90_000);
  await resetAndSeed();
  const staff = await signIn(browser, "dispatch");
  const api = await dispatchApi(staff);
  const [{ id: crewId }] = await api("/crews");
  const customers = await api("/customers");
  const customerId = customers[0].id;
  const dispatchedAt = new Date(Date.now() + 2 * 86400_000).toISOString();
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(dispatchedAt));
  const numbers: string[] = [];
  for (let i = 0; i < 3; i++) {
    const { id, joNumber } = await api("/job-orders", { type: "VISIT", customerId });
    await api(`/job-orders/${id}/transitions`, { to: "DISPATCHED", crewId, dispatchedAt: new Date(Date.parse(dispatchedAt) + i).toISOString() });
    numbers.push(joNumber);
  }
  await staff.clock.install();
  await staff.goto("/dispatch");
  const picker = staff.getByRole("button", { name: /^Dispatch day/ });
  await pickDay(staff, "Dispatch day", day);
  for (const [i, number] of numbers.entries()) {
    await staff.getByRole("button", { name: `Set group for ${number}` }).click();
    const dialog = staff.getByRole("dialog", { name: "Municipality group" });
    await dialog.getByLabel("Group (leave empty to clear)").fill(i < 2 ? "Calapan" : "Naujan");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog).toBeHidden();
  }
  const calapan = staff.getByRole("region", { name: "Calapan" });
  const naujan = staff.getByRole("region", { name: "Naujan" });
  const assertOrder = async () => {
    await expect(calapan.getByRole("button").filter({ hasText: /VIS-/ })).toHaveText([new RegExp(numbers[1]), new RegExp(numbers[0])]);
    await expect(naujan.getByRole("button").filter({ hasText: /VIS-/ })).toContainText(numbers[2]);
  };
  const sequence = staff.waitForResponse((response) => response.request().method() === "PUT" && new URL(response.url()).pathname === "/dispatches/sequence");
  await moveCard(staff, numbers[1], "earlier");
  expect((await sequence).ok()).toBe(true);
  await assertOrder();
  await staff.reload();
  await pickDay(staff, "Dispatch day", day);
  await assertOrder();

  const url = `**/dispatches?date=${day}`;
  const retry = async () => {
    const alert = staff.getByRole("alert").filter({ hasText: "Board read failed" });
    await expect(alert).toBeVisible();
    await expect(calapan).toHaveCount(0);
    await expect(naujan).toHaveCount(0);
    await expect(staff.getByText("No dispatches on this day.")).toHaveCount(0);
    await expect(picker).toHaveAccessibleName(new RegExp(new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }).format(new Date(day))));
    await staff.unroute(url);
    const read = staff.waitForResponse((response) => new URL(response.url()).searchParams.get("date") === day && response.ok());
    await alert.getByRole("button", { name: "Retry" }).click();
    await read;
    await assertOrder();
  };
  const failRead = () => staff.route(url, (route) => route.request().method() === "GET" ? route.fulfill({
    status: 503, headers: { "Access-Control-Allow-Origin": WEB, "Access-Control-Allow-Credentials": "true" }, json: { message: "Board read failed" },
  }) : route.fallback());
  await failRead();
  await staff.reload();
  await pickDay(staff, "Dispatch day", day);
  await retry();
  await staff.getByRole("button", { name: "Next day" }).click();
  await expect(staff.getByText("No dispatches on this day.")).toBeVisible();
  await staff.clock.fastForward(31_000);
  await failRead();
  await pickDay(staff, "Dispatch day", day);
  await retry();
});

test("Crews shows each crew's people, today's load and what it carries", async ({ browser }) => {
  test.setTimeout(60_000);
  await resetAndSeedDispatch();
  const staff = await signIn(browser, "dispatch");
  await staff.goto("/dispatch");
  await staff.getByRole("tab", { name: "Crews" }).click();
  const card = (name: string) => staff.locator('[data-slot="card"]').filter({ has: staff.getByRole("heading", { name }) });
  const alpha = card("Crew Alpha");
  await expect(alpha).toContainText("Leader");
  await expect(alpha).toContainText("Teo Ramos");
  await expect(alpha).toContainText("No driver assigned");
  await expect(alpha).toContainText("Members (1)");
  await expect(alpha.getByRole("listitem").filter({ hasText: "Lia Cruz" })).toHaveCount(1);
  // The dispatch fixture puts five of today's visits on Crew Alpha: four have ended, one is still out.
  await expect(alpha).toContainText("Today · 1 out · 4 done");
  // Its stock location holds what the fixture transferred to it and has not used.
  await expect(alpha.getByRole("listitem").filter({ hasText: "GPON ONU modem" })).toContainText("3");
  const bravo = card("Crew Bravo");
  await expect(bravo).toContainText("Rene Santos");
  await expect(bravo).toContainText("No dispatches today");
  await expect(bravo).toContainText("No stock location set.");
  // A just-clicked tab keeps no heavy focus box.
  expect(await staff.getByRole("tab", { name: "Crews" }).evaluate((t) => getComputedStyle(t).outlineStyle)).toBe("none");
});

test("a crew that cannot take today's dispatches says why", async ({ browser }) => {
  test.setTimeout(60_000);
  await resetAndSeedDispatch();
  const staff = await signIn(browser, "dispatch");
  const api = await dispatchApi(staff);
  await api("/crews", { name: "Crew Empty" });
  await staff.goto("/dispatch?tab=crews");
  const empty = staff.locator('[data-slot="card"]').filter({ has: staff.getByRole("heading", { name: "Crew Empty" }) });
  await expect(empty).toContainText("Needs a leader and a member");
  // A complete crew shows no such warning.
  await expect(staff.locator('[data-slot="card"]').filter({ has: staff.getByRole("heading", { name: "Crew Alpha" }) })).not.toContainText("Needs a");
});

test("a crew's load opens the Board filtered to that crew, without reordering", async ({ browser }) => {
  test.setTimeout(60_000);
  await resetAndSeedDispatch();
  const staff = await signIn(browser, "dispatch");
  await staff.goto("/dispatch?tab=crews");
  await staff.getByRole("link", { name: /Crew Alpha: .* today\. Show them on the Board/ }).click();
  await expect(staff).toHaveURL(/tab=board&crew=/);
  const chip = staff.getByRole("button", { name: "Show every crew" });
  await expect(chip).toContainText("Crew Alpha");
  await expect(staff.getByText("5 dispatches")).toBeVisible();
  // Reordering the whole day from a filtered view would mislead, so the handles are off.
  await expect(staff.getByRole("button", { name: /^Reorder / })).toHaveCount(0);
  await chip.click();
  await expect(staff).toHaveURL(/tab=board$/);
  await expect(staff.getByRole("button", { name: /^Reorder / })).toHaveCount(5);
});
