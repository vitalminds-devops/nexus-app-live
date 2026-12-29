import { expect, test, type Browser, type Page } from "@playwright/test";
import { apiCall, captureFailures, counter, resetAndSeed, signIn, tokenFor, triple } from "./support";

// Stock corrections by kind (decision 0015): Adjust stock kinds and the Serials & reels row actions.
test.describe.configure({ mode: "serial" });
captureFailures();

let staff: Page;
let viewer: Page;
let token: string;

test.beforeAll(async ({ browser }) => {
  await resetAndSeed();
  token = await tokenFor("inventory");
  staff = await signIn(browser, "inventory");
  viewer = await signIn(browser, "viewer");
});
test.afterAll(async () => {
  await staff?.context().close();
  await viewer?.context().close();
});

const SCHEMES = ["light", "dark"] as const;
const dialog = () => staff.getByRole("dialog");
const rowOf = (serialNo: string) => staff.locator("tbody tr").filter({ hasText: serialNo });
const actionsOf = (serialNo: string) => staff.getByRole("button", { name: `Actions for ${serialNo}` });

async function findSerial(serialNo: string) {
  await staff.goto("/warehouse/serials");
  await staff.getByLabel("Search serial numbers").fill(serialNo);
  await expect(rowOf(serialNo)).toHaveCount(1);
}

/** Clicks a row's primary pill (Fix serial) and returns it, so the test can check focus comes back to it. */
async function fixFromPill(serialNo: string) {
  const pill = staff.getByRole("button", { name: `Fix serial ${serialNo}` });
  await pill.click();
  return pill;
}

/** Opens a row's menu with the keyboard and picks `item` by arrowing down to it. */
async function pickFromMenu(serialNo: string, item: string) {
  // A pointer resting over the menu would move focus to the item under it.
  await staff.mouse.move(0, 0);
  const trigger = actionsOf(serialNo);
  await trigger.focus();
  await staff.keyboard.press("Enter");
  const target = staff.getByRole("menuitem", { name: item });
  await expect(staff.getByRole("menuitem").first()).toBeFocused();
  while (!(await target.evaluate((el) => el === document.activeElement))) await staff.keyboard.press("ArrowDown");
  await staff.keyboard.press("Enter");
  return trigger;
}

async function openAdjust(kind?: string) {
  await staff.goto("/warehouse");
  await staff.getByRole("button", { name: "Adjust stock", exact: true }).click();
  if (kind) await dialog().getByLabel("Kind", { exact: true }).selectOption({ label: kind });
}

for (const scheme of SCHEMES) {
  const n = scheme === "light" ? 0 : 1;
  const shot = (name: string) => staff.screenshot({ path: test.info().outputPath(`${name}-${scheme}.png`), fullPage: true });

  test(`write off from the row menu (${scheme})`, async () => {
    await staff.emulateMedia({ colorScheme: scheme });
    const serialNo = `HWTC5A3C101${n}`;
    await findSerial(serialNo);
    const posts = counter(staff, "POST", /^\/stock-adjustments$/);
    // The row's menu holds Write off only (Fix serial is the pill).
    const trigger = await pickFromMenu(serialNo, "Write off");
    await expect(dialog()).toContainText(serialNo);
    await expect(dialog().getByLabel("Kind")).toHaveCount(0);
    await dialog().getByLabel("Write-off reason").selectOption({ label: "Lost" });
    await dialog().getByLabel("Reason", { exact: true }).fill("Not found at the count");
    await shot("write-off-form");
    await dialog().getByRole("button", { name: "Write off", exact: true }).click();
    await expect(dialog().getByRole("button", { name: "Confirm write off" })).toBeVisible();
    await expect(dialog()).toContainText(serialNo);
    await shot("write-off-confirm");
    await triple(dialog().locator("form"));
    await expect(dialog()).toBeHidden();
    await expect(rowOf(serialNo)).toContainText("Defective");
    expect(posts).toHaveLength(1);
    await expect(trigger).toBeFocused();
    // A defective serial can no longer be written off, only restored.
    await trigger.press("Enter");
    await expect(staff.getByRole("menuitem")).toHaveText(["Restore to stock"]);
    await staff.keyboard.press("Escape");
  });

  test(`restore a written-off serial from the row menu (${scheme})`, async () => {
    await staff.emulateMedia({ colorScheme: scheme });
    const serialNo = `HWTC5A3C101${n + 6}`;
    const [found] = await apiCall<{ id: string }[]>("GET", `/serials?serialNo=${serialNo}`, token);
    await apiCall("POST", "/stock-adjustments", token, { kind: "SERIAL_WRITE_OFF", serialId: found.id, reasonCode: "LOST", reason: "Not found at the count" });
    await findSerial(serialNo);
    await expect(rowOf(serialNo)).toContainText("Defective");
    const posts = counter(staff, "POST", /^\/stock-adjustments$/);
    const trigger = await pickFromMenu(serialNo, "Restore to stock");
    await expect(dialog()).toContainText(serialNo);
    await expect(dialog().getByLabel("Kind")).toHaveCount(0);
    await expect(dialog().getByLabel("Write-off reason")).toHaveCount(0);
    await dialog().getByLabel("Reason", { exact: true }).fill("Found behind the rack");
    await shot("restore-form");
    await dialog().getByRole("button", { name: "Restore", exact: true }).click();
    await expect(dialog().getByRole("button", { name: "Confirm restore" })).toBeVisible();
    await shot("restore-confirm");
    await triple(dialog().locator("form"));
    await expect(dialog()).toBeHidden();
    await expect(rowOf(serialNo)).toContainText("Good");
    expect(posts).toHaveLength(1);
    await expect(trigger).toBeFocused();
    // Good again: it can be written off, not restored.
    await trigger.press("Enter");
    await expect(staff.getByRole("menuitem")).toHaveText(["Write off"]);
    await staff.keyboard.press("Escape");
  });

  test(`write off through the serial picker: no match, keyboard pick, Change, one POST (${scheme})`, async () => {
    const serialNo = `HWTC5A3C101${n + 4}`;
    await openAdjust("Write off");
    const d = dialog();
    const search = d.getByPlaceholder("Search by serial number");
    // Only GOOD serials are offered: a defective one, and a nonsense term, match nothing.
    await search.fill("ZZZZ");
    await expect(d.getByText("No serial matches.")).toBeVisible();
    await search.fill("HWTC5A3C1010");
    await expect(d.getByText("No serial matches.")).toBeVisible();
    await search.fill(serialNo);
    const option = d.getByRole("option", { name: new RegExp(serialNo) });
    await expect(option).toHaveCount(1);
    await search.press("ArrowDown");
    await search.press("Enter");
    await expect(d.getByText(serialNo)).toBeVisible();
    // The Change button takes focus; Enter on it returns to the search box.
    const change = d.getByRole("button", { name: "Change" });
    await expect(change).toBeFocused();
    await staff.keyboard.press("Enter");
    await expect(search).toBeFocused();
    await search.fill(serialNo);
    await option.click();
    await d.getByLabel("Write-off reason").selectOption({ label: "Damaged" });
    await d.getByLabel("Reason", { exact: true }).fill("Cracked case");
    await shot("write-off-picker");
    const posts = counter(staff, "POST", /^\/stock-adjustments$/);
    await d.getByRole("button", { name: "Write off", exact: true }).click();
    await expect(d).toContainText(serialNo);
    await triple(d.locator("form"));
    await expect(d).toBeHidden();
    await findSerial(serialNo);
    await expect(rowOf(serialNo)).toContainText("Defective");
    expect(posts).toHaveLength(1);
  });

  test(`found serial: duplicate is named inline, a valid one is added (${scheme})`, async () => {
    await openAdjust("Found");
    const d = dialog();
    await d.getByLabel("Material", { exact: true }).selectOption({ label: "ONU-HG8145 · GPON ONU modem, dual band" });
    // Only serialized materials can be found.
    await expect(d.getByLabel("Material", { exact: true }).getByRole("option")).toHaveText(["Select a material", "ONU-HG8145 · GPON ONU modem, dual band"]);
    await d.getByLabel("Location", { exact: true }).selectOption({ label: "Main warehouse" });
    await d.getByLabel("Serial number", { exact: true }).fill("HWTC5A3C1005");
    await d.getByLabel("Reason", { exact: true }).fill("Found on a shelf");
    await d.getByRole("button", { name: "Add found serial" }).click();
    await d.getByRole("button", { name: "Confirm found serial" }).click();
    await expect(d.getByRole("alert")).toContainText("serial number");
    await expect(d).toBeVisible();
    await shot("found-error");
    const fresh = `FOUND-${scheme.toUpperCase()}-1`;
    await d.getByLabel("Serial number", { exact: true }).fill(fresh);
    await d.getByLabel("MAC address").fill(`AA:BB:CC:00:00:0${n}`);
    await d.getByRole("button", { name: "Add found serial" }).click();
    await d.getByRole("button", { name: "Confirm found serial" }).click();
    await expect(d).toBeHidden();
    await findSerial(fresh);
    await expect(rowOf(fresh)).toContainText("Good");
    await expect(rowOf(fresh)).toContainText(`AA:BB:CC:00:00:0${n}`);
  });

  test(`reel remaining: confirm names the reel, old and new meters (${scheme})`, async () => {
    const [reel] = await apiCall<{ reelNo: string; remainingMeters: number; totalMeters: number }[]>("GET", "/reels", token);
    const next = reel.remainingMeters - 100 - n * 100;
    await openAdjust("Reel remaining");
    const d = dialog();
    await d.getByLabel("Reel", { exact: true }).selectOption({ index: 1 });
    await d.getByLabel("Remaining meters").fill(String(reel.totalMeters + 1));
    await expect(d).toContainText(`at most ${reel.totalMeters} m`);
    await d.getByLabel("Reason", { exact: true }).fill("Measured on the drum");
    await expect(d.getByRole("button", { name: "Set remaining" })).toBeDisabled();
    await d.getByLabel("Remaining meters").fill(String(next));
    await expect(d).not.toContainText("at most");
    await d.getByRole("button", { name: "Set remaining" }).click();
    await expect(d).toContainText(reel.reelNo);
    await expect(d).toContainText(`${reel.remainingMeters} m`);
    await expect(d).toContainText(`${next} m`);
    await shot("reel-confirm");
    await triple(d.locator("form"));
    await expect(d).toBeHidden();
    await staff.goto("/warehouse/serials");
    await staff.getByRole("tab", { name: /^Reels/ }).click();
    await expect(staff.locator("tbody tr").filter({ hasText: reel.reelNo })).toContainText(`${next.toLocaleString("en-US")} m`);
  });

  test(`fix a MAC, and the serial number of an installed serial is refused (${scheme})`, async () => {
    const serialNo = `HWTC5A3C101${n + 2}`;
    await findSerial(serialNo);
    const trigger = await fixFromPill(serialNo);
    const d = dialog();
    await expect(d.getByLabel("Serial number", { exact: true })).toHaveValue(serialNo);
    const mac = `AA:BB:CC:11:22:3${n}`;
    await d.getByLabel("MAC address").fill(mac);
    await d.getByLabel("Reason", { exact: true }).fill("Typo in the MAC");
    await d.getByRole("button", { name: "Save changes" }).click();
    await d.getByRole("button", { name: "Confirm changes" }).click();
    await expect(d).toBeHidden();
    await expect(rowOf(serialNo)).toContainText(mac);
    await expect(trigger).toBeFocused();

    const installed = "HWTC5A3C1000";
    await findSerial(installed);
    await fixFromPill(installed);
    await d.getByLabel("Serial number", { exact: true }).fill(`${installed}-X${n}`);
    await d.getByLabel("Reason", { exact: true }).fill("Typo");
    await d.getByRole("button", { name: "Save changes" }).click();
    await d.getByRole("button", { name: "Confirm changes" }).click();
    await expect(d.getByRole("alert")).toContainText("job order");
    await expect(d).toBeVisible();
    await shot("fix-refused");
    await staff.keyboard.press("Escape");
    await expect(d).toBeHidden();
    await expect(rowOf(installed)).toBeVisible();
  });
}

test("Tab order, Escape returns focus, and Count is the default kind", async () => {
  await staff.emulateMedia({ colorScheme: "light" });
  await staff.goto("/warehouse");
  const opener = staff.getByRole("button", { name: "Adjust stock", exact: true });
  await opener.click();
  const kind = dialog().getByLabel("Kind", { exact: true });
  // The selector is a native select named "Kind" and starts on Count.
  await expect(kind).toHaveValue("COUNT");
  await expect(kind.locator("option:checked")).toHaveText("Count");
  await expect(kind).toBeFocused();
  await staff.keyboard.press("Tab");
  await expect(dialog().getByLabel("Material", { exact: true })).toBeFocused();
  await staff.keyboard.press("Tab");
  await expect(dialog().getByLabel("Location", { exact: true })).toBeFocused();
  await staff.keyboard.press("Escape");
  await expect(dialog()).toBeHidden();
  await expect(opener).toBeFocused();
});

test("a viewer has no Adjust stock button and no row actions", async () => {
  await viewer.goto("/warehouse");
  await expect(viewer.getByRole("heading", { name: "Stock" })).toBeVisible();
  await expect(viewer.getByRole("button", { name: /^Adjust stock/ })).toHaveCount(0);
  await viewer.goto("/warehouse/serials");
  await expect(viewer.locator("tbody tr").first()).toBeVisible();
  await expect(viewer.getByRole("button", { name: /^Actions for/ })).toHaveCount(0);
  await viewer.getByRole("tab", { name: /^Reels/ }).click();
  await expect(viewer.locator("tbody tr").first()).toBeVisible();
  await expect(viewer.getByRole("button", { name: /^Actions for/ })).toHaveCount(0);
});

test("a reel row's Set remaining opens the dialog with the reel fixed", async () => {
  await staff.goto("/warehouse/serials");
  await staff.getByRole("tab", { name: /^Reels/ }).click();
  // A reel has one action, so its row has the pill and no menu.
  await expect(staff.getByRole("button", { name: "Actions for R-0001" })).toHaveCount(0);
  const trigger = staff.getByRole("button", { name: "Set remaining R-0001" });
  await trigger.click();
  await expect(dialog()).toContainText("R-0001");
  await expect(dialog().getByLabel("Reel", { exact: true })).toHaveCount(0);
  await staff.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
});

test("switching Kind drops the material of the other kind, so Next stays off", async () => {
  await openAdjust("Found");
  const d = dialog();
  await d.getByLabel("Material", { exact: true }).selectOption({ index: 1 });
  await d.getByLabel("Location", { exact: true }).selectOption({ index: 1 });
  await d.getByLabel("Kind", { exact: true }).selectOption({ label: "Count" });
  await expect(d.getByLabel("Material", { exact: true })).toHaveValue("");
  await d.getByLabel("Location", { exact: true }).selectOption({ index: 1 });
  await d.getByLabel("Change").fill("3");
  await d.getByLabel("Reason", { exact: true }).fill("Count");
  await expect(d.getByRole("button", { name: "Adjust stock" })).toBeDisabled();
  await staff.keyboard.press("Escape");
});

test("after a stale-reel 409 the row reopens with the reel's current meters", async () => {
  const reelNo = "R-0001";
  const find = async () => (await apiCall<{ id: string; reelNo: string; remainingMeters: number }[]>("GET", "/reels", token)).find((r) => r.reelNo === reelNo)!;
  await staff.goto("/warehouse/serials");
  await staff.getByRole("tab", { name: /^Reels/ }).click();
  const open = async () => {
    await staff.mouse.move(0, 0);
    await staff.getByRole("button", { name: `Set remaining ${reelNo}` }).click();
  };
  const seen = await find();
  await open();
  // Someone else measures the reel while the dialog is open.
  const other = seen.remainingMeters - 7;
  await apiCall("POST", "/stock-adjustments", token, { kind: "REEL_SET", reelId: seen.id, meters: other, expectedMeters: seen.remainingMeters, reason: "Measured by someone else" });
  await dialog().getByLabel("Remaining meters").fill(String(seen.remainingMeters - 3));
  await dialog().getByLabel("Reason", { exact: true }).fill("My measure");
  await dialog().getByRole("button", { name: "Set remaining" }).click();
  await dialog().getByRole("button", { name: "Confirm reel length" }).click();
  await expect(dialog().getByRole("alert")).toBeVisible();
  await staff.keyboard.press("Escape");
  await expect(dialog()).toBeHidden();
  // The refetch after the 409 has to land before the row is opened again.
  await expect(staff.getByRole("row", { name: new RegExp(reelNo) })).toContainText(other.toLocaleString("en-US"));
  await open();
  await dialog().getByLabel("Remaining meters").fill(String(seen.remainingMeters - 3));
  await dialog().getByLabel("Reason", { exact: true }).fill("My measure");
  await dialog().getByRole("button", { name: "Set remaining" }).click();
  await expect(dialog()).toContainText(`from ${other} m to ${seen.remainingMeters - 3} m`);
  await staff.keyboard.press("Escape");
});

test.describe("at 390 px", () => {
  let phone: Page;
  test.beforeAll(async ({ browser }: { browser: Browser }) => {
    phone = await signIn(browser, "inventory", { width: 390, height: 640 });
  });
  test.afterAll(async () => {
    await phone?.context().close();
  });

  test("the Found dialog fits the screen and scrolls inside itself", async () => {
    await phone.goto("/warehouse");
    await phone.getByRole("button", { name: "Adjust stock", exact: true }).click();
    const d = phone.getByRole("dialog");
    await d.getByLabel("Kind", { exact: true }).selectOption({ label: "Found" });
    const box = (await d.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(640);
    await expect(phone.locator("html")).toHaveJSProperty("scrollWidth", 390);
    expect(await d.evaluate((el) => el.scrollHeight > el.clientHeight && getComputedStyle(el).overflowY === "auto")).toBe(true);
    await d.getByRole("button", { name: "Add found serial" }).scrollIntoViewIfNeeded();
    await expect(d.getByRole("button", { name: "Add found serial" })).toBeInViewport();
    await phone.screenshot({ path: test.info().outputPath("found-390.png") });
  });
});
