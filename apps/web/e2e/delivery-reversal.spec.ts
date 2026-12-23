import { expect, test, type Page } from "@playwright/test";
import { apiCall, captureFailures, counter, resetAndSeed, signIn, tokenFor, triple } from "./support";

// Reverse delivery from the delivery sheet (decision 0015). Every test makes its own delivery through the API.
test.describe.configure({ mode: "serial" });
captureFailures();

let staff: Page;
let token: string;
let ids: { main: string; crew: string; onu: string; fc: string };

test.beforeAll(async ({ browser }) => {
  await resetAndSeed();
  token = await tokenFor("inventory");
  const find = async <T extends { id: string }>(path: string, match: (r: T) => boolean) => (await apiCall<T[]>("GET", path, token)).find(match)!.id;
  ids = {
    main: await find<{ id: string; name: string }>("/stock-locations", (l) => l.name === "Main warehouse"),
    crew: await find<{ id: string; name: string }>("/stock-locations", (l) => l.name === "Crew Alpha"),
    onu: await find<{ id: string; code: string }>("/materials", (m) => m.code === "ONU-HG8145"),
    fc: await find<{ id: string; code: string }>("/materials", (m) => m.code === "FC-SC-APC"),
  };
  staff = await signIn(browser, "inventory");
});
test.afterAll(async () => {
  await staff?.context().close();
});

const sheet = (p: Page) => p.getByRole("dialog");
const confirmDialog = (p: Page) => p.getByRole("alertdialog");
const reverseButton = (p: Page) => sheet(p).getByRole("button", { name: "Reverse delivery", exact: true });

/** A delivery of two modems and five connectors into Main warehouse; returns its id and serial numbers. */
async function deliver(tag: string) {
  const serials = [1, 2].map((n) => `REV-${tag}-${Date.now()}-${n}`);
  const created = await apiCall<{ id: string }>("POST", "/deliveries", token, {
    locationId: ids.main,
    deliveryDate: new Date().toISOString().slice(0, 10),
    mrfNumber: `REV-${tag}`,
    items: [
      { materialId: ids.onu, serials: serials.map((serialNo) => ({ serialNo })) },
      { materialId: ids.fc, quantity: 5 },
    ],
  });
  expect(created.id).toBeTruthy();
  return { id: created.id, serials };
}

const openSheet = async (p: Page, id: string) => {
  await p.goto(`/warehouse/deliveries?open=${id}`);
  await expect(sheet(p).getByRole("heading", { name: /^MRF REV-/ })).toBeVisible();
  await expect(sheet(p).getByRole("heading", { name: "Items" })).toBeVisible();
};

for (const scheme of ["light", "dark"] as const) {
  const shot = (name: string) => staff.screenshot({ path: test.info().outputPath(`${name}-${scheme}.png`), fullPage: true });

  test(`reverse a clean delivery (${scheme})`, async () => {
    await staff.emulateMedia({ colorScheme: scheme });
    const { id, serials } = await deliver(`clean-${scheme}`);
    const stockOf = async () => {
      await staff.goto("/warehouse");
      const cell = staff.getByRole("row", { name: /FC-SC-APC/ }).getByRole("cell").nth(2);
      await expect(cell).toContainText(/\d/);
      return Number((await cell.innerText()).match(/\d+/)![0]);
    };
    const before = await stockOf();
    const posts = counter(staff, "POST", /^\/deliveries\/[^/]+\/reversal$/);

    await openSheet(staff, id);
    await shot("sheet-before");
    await reverseButton(staff).focus();
    await staff.keyboard.press("Enter");
    const dialog = confirmDialog(staff);
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('[data-slot="alert-dialog-description"]')).toBeFocused();
    const confirm = dialog.getByRole("button", { name: "Reverse delivery", exact: true });
    await expect(confirm).toBeDisabled();
    // Keyboard order: description, reason, Cancel, confirm (disabled buttons are skipped).
    await staff.keyboard.press("Tab");
    await expect(dialog.getByLabel("Reason")).toBeFocused();
    await dialog.getByLabel("Reason").fill("Entered against the wrong MRF");
    await expect(confirm).toBeEnabled();
    await staff.keyboard.press("Tab");
    await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
    await staff.keyboard.press("Tab");
    await expect(confirm).toBeFocused();
    await shot("dialog");
    await triple(dialog.locator("form"));
    await expect(dialog).toBeHidden();
    expect(posts).toHaveLength(1);

    const panel = sheet(staff);
    await expect(panel.getByText("Reversed", { exact: true })).toBeVisible();
    await expect(panel).toContainText("Entered against the wrong MRF");
    await expect(reverseButton(staff)).toHaveCount(0);
    await expect(panel.locator("tbody tr")).toHaveCount(3);
    for (const s of serials) await expect(panel.getByText(s, { exact: true })).toBeVisible();
    await expect(panel.getByRole("heading", { name: /^MRF REV-/ })).toBeFocused();
    await shot("sheet-after");

    await staff.keyboard.press("Escape");
    await expect(staff.getByRole("row").filter({ has: staff.locator(`#delivery-${id}`) })).toContainText("Reversed");
    expect(await stockOf()).toBe(before - 5);
    await staff.goto("/warehouse/serials");
    await staff.getByLabel("Search serial numbers").fill(serials[0]!);
    await expect(staff.getByText("No serial matches these filters.")).toBeVisible();
    await expect(staff.locator("tbody tr").filter({ hasText: serials[0]! })).toHaveCount(0);
  });

  test(`a blocked reversal lists the blocking lines and keeps the dialog open (${scheme})`, async () => {
    await staff.emulateMedia({ colorScheme: scheme });
    const { id, serials } = await deliver(`blocked-${scheme}`);
    await apiCall("POST", "/transfers", token, { fromLocationId: ids.main, toLocationId: ids.crew, remarks: "Moved away", items: [{ materialId: ids.onu, serialNos: [serials[0]] }] });
    await openSheet(staff, id);
    await reverseButton(staff).click();
    const dialog = confirmDialog(staff);
    await dialog.getByLabel("Reason").fill("Wrong delivery");
    await dialog.getByRole("button", { name: "Reverse delivery", exact: true }).click();
    const alert = dialog.getByRole("alert");
    await expect(alert).toContainText(`${serials[0]}: moved to another location`);
    await expect(dialog).toBeVisible();
    await shot("blocked");
    // Nothing changed behind it.
    await expect(staff.locator('[data-slot="sheet-content"]').getByText("Reversed", { exact: true })).toHaveCount(0);
    await expect(staff.locator('[data-slot="sheet-content"]').locator("tbody tr")).toHaveCount(3);
    await staff.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(reverseButton(staff)).toBeFocused();
  });
}

test("viewers and dispatch see no Reverse delivery button", async ({ browser }) => {
  const { id } = await deliver("roles");
  for (const who of ["viewer", "dispatch"] as const) {
    const p = await signIn(browser, who);
    try {
      await openSheet(p, id);
      await expect(reverseButton(p)).toHaveCount(0);
    } finally {
      await p.context().close();
    }
  }
});

test("on a phone the sheet and the dialog do not scroll sideways", async ({ browser }) => {
  const { id } = await deliver("phone");
  const phone = await signIn(browser, "inventory", { width: 390, height: 844 });
  try {
    await openSheet(phone, id);
    const fits = () => phone.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
    expect(await fits()).toBe(true);
    await reverseButton(phone).click();
    await expect(confirmDialog(phone)).toBeVisible();
    expect(await fits()).toBe(true);
    expect(await confirmDialog(phone).evaluate((n) => n.scrollWidth <= n.clientWidth)).toBe(true);
    await phone.screenshot({ path: test.info().outputPath("phone-dialog.png") });
  } finally {
    await phone.context().close();
  }
});
