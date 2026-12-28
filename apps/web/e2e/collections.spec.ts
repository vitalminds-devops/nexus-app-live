import { readFile } from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { API, PASSWORD, captureFailures, pickDay, resetAndSeed, signIn, pickDateTime } from "./support";

captureFailures();

const day = "2026-11-20";
const evidence = {
  name: "receipt.png",
  mimeType: "image/png",
  buffer: Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489", "hex"),
};
const csv = {
  name: "collection.csv",
  mimeType: "text/csv",
  buffer: Buffer.from("AcctNo,Receipt No,Cash,SUBSCRIBERNAME\n1001,OR-UI6,1100.00,Demo Subscriber\n"),
};

async function selectDay(page: Page, section: "ibas" | "reconciliation") {
  await page.goto(`/collections/${section}`);
  await pickDay(page, "Collection day", day);
}

test("Collections supports payment, import and reconciliation with separate sign-off users", async ({ browser, request }) => {
  test.setTimeout(90_000);
  await resetAndSeed();
  const login = await request.post(`${API}/auth/login`, { data: { login: "admin", password: PASSWORD } });
  expect(login.ok()).toBeTruthy();
  const { accessToken } = await login.json();
  for (const option of [
    { kind: "PAYMENT_TYPE", name: "Cash" },
    { kind: "PAYMENT_TYPE", name: "Check", requiresBank: true },
    { kind: "BANK", name: "BDO" },
  ]) {
    const response = await request.post(`${API}/log-options`, { headers: { Authorization: `Bearer ${accessToken}` }, data: option });
    expect(response.ok()).toBeTruthy();
  }

  const care = await signIn(browser, "care");
  const admin = await signIn(browser, "admin");
  const viewer = await signIn(browser, "viewer");
  const dispatch = await signIn(browser, "dispatch");
  try {
    await care.goto("/collections");
    await care.getByRole("button", { name: "New payment" }).click();
    const payment = care.getByRole("dialog", { name: "New payment" });
    await payment.getByLabel("Customer", { exact: true }).fill("Maria");
    await payment.getByRole("option", { name: /^Maria Dela Cruz/ }).click();
    await payment.getByLabel("OR number").fill("OR-UI6");
    await pickDateTime(payment.page(), payment.getByLabel("Collected at (local time)"), `${day}T10:00`);
    await payment.getByLabel("Amount (PHP)", { exact: true }).fill("1120.00");
    await payment.getByLabel("Withholding tax (EWT)").selectOption("2");
    await expect(payment.getByRole("status")).toHaveText("₱1,100.00");
    await payment.getByLabel("Payment type").selectOption({ label: "Cash" });
    await expect(payment.getByLabel("Bank", { exact: true })).toHaveCount(0);
    await payment.getByLabel("Payment type").selectOption({ label: "Check" });
    await expect(payment.getByLabel("Bank", { exact: true })).toHaveJSProperty("required", true);
    await payment.getByRole("button", { name: "Save", exact: true }).click();
    await expect(payment.getByLabel("Bank", { exact: true })).toBeFocused();
    await payment.getByLabel("Bank", { exact: true }).selectOption({ label: "BDO" });
    await payment.getByRole("button", { name: "Save", exact: true }).click();
    await expect(payment).toBeHidden();
    const row = care.getByRole("row").filter({ hasText: "OR-UI6" });
    await expect(row).toContainText("₱1,100.00");
    await row.getByRole("button", { name: "Edit payment" }).click();
    const edit = care.getByRole("dialog", { name: "Edit payment" });
    await expect(edit.getByLabel("Bank", { exact: true }).locator("option:checked")).toHaveText("BDO");
    await edit.getByLabel("Remarks", { exact: true }).fill("Receipt recorded");
    await edit.getByRole("button", { name: "Save", exact: true }).click();
    await expect(row).toContainText("Receipt recorded");

    await selectDay(care, "ibas");
    for (const result of ["Imported 1 · Skipped 0 duplicates", "Imported 0 · Skipped 1 duplicate"]) {
      await care.getByLabel("IBAS file (CSV or Excel)").setInputFiles(csv);
      await care.getByRole("button", { name: "Import file" }).click();
      await expect(care.getByText(result, { exact: true })).toBeVisible();
    }
    await expect(care.getByRole("row").filter({ hasText: "OR-UI6" })).toHaveCount(1);
    await expect(care.getByText("Demo Subscriber")).toBeVisible();
    // Another day, so the reconciliation totals below stay those of the CSV.
    await pickDay(care, "Collection day", "2026-11-19");
    await care.getByLabel("IBAS file (CSV or Excel)").setInputFiles(path.join(__dirname, "fixtures/ibas.xlsx"));
    await care.getByRole("button", { name: "Import file" }).click();
    await expect(care.getByText("Imported 1 · Skipped 0 duplicates", { exact: true })).toBeVisible();
    await expect(care.getByRole("row").filter({ hasText: "OR-X1" })).toContainText("₱250.00");

    await selectDay(care, "reconciliation");
    await care.getByLabel("Manual total (PHP)").fill("1100.00");
    await care.getByLabel("Notes", { exact: true }).fill("Matched against the receipt.");
    await care.getByRole("button", { name: "Save reconciliation" }).click();
    await expect(care.getByText("Matches manual total", { exact: true })).toHaveCount(2);
    await care.getByRole("button", { name: "Verify", exact: true }).click();
    await expect(care.getByText("A different user must approve this day.")).toBeVisible();
    await expect(care.getByRole("button", { name: "Approve", exact: true })).toHaveCount(0);
    await care.getByLabel("Evidence file").setInputFiles(evidence);
    await care.getByRole("button", { name: "Attach evidence" }).click();
    await expect(care.getByRole("button", { name: "receipt.png" })).toBeVisible();
    await expect(care.getByRole("button", { name: "Verify", exact: true })).toBeEnabled();
    await care.getByRole("button", { name: "Verify", exact: true }).click();
    await expect(care.getByText("A different user must approve this day.")).toBeVisible();

    await selectDay(admin, "reconciliation");
    await admin.getByRole("button", { name: "Approve", exact: true }).click();
    await admin.getByRole("alertdialog", { name: "Approve this collection day?" }).getByRole("button", { name: "Approve day" }).click();
    await expect(admin.getByText("Approved · locked")).toBeVisible();
    await admin.reload();
    await pickDay(admin, "Collection day", day);
    await expect(admin.getByText("Approved · locked")).toBeVisible();
    await expect(admin.getByText("Matched against the receipt.")).toBeVisible();
    await expect(admin.getByText(/^Verified by Bea Reyes/)).toBeVisible();
    await expect(admin.getByText(/^Approved by Ana Lopez/)).toBeVisible();
    for (const label of ["System total (net)", "IBAS total", "Manual total"]) {
      await expect(admin.getByRole("heading", { name: label, exact: true }).locator("..")).toContainText("₱1,100.00");
    }
    await expect(admin.getByText("Matches manual total", { exact: true })).toHaveCount(2);
    await expect(admin.getByRole("button", { name: /Save reconciliation|Attach evidence|^Remove$/ })).toHaveCount(0);
    const [download] = await Promise.all([
      admin.waitForEvent("download"),
      admin.getByRole("button", { name: "receipt.png" }).click(),
    ]);
    expect(download.suggestedFilename()).toBe("receipt.png");
    expect(await readFile(await download.path())).toEqual(evidence.buffer);
    await selectDay(viewer, "reconciliation");
    await expect(viewer.getByText("Matched against the receipt.")).toBeVisible();
    await expect(viewer.getByRole("button", { name: /Verify|Approve|Reopen|Attach evidence|Save reconciliation/ })).toHaveCount(0);
    await dispatch.goto("/collections/reconciliation");
    await expect(dispatch.getByRole("heading", { name: "Access denied" })).toBeVisible();

    await admin.getByRole("button", { name: "Reopen", exact: true }).click();
    await expect(admin.getByRole("button", { name: "Verify", exact: true })).toBeEnabled();
    await expect(admin.getByRole("button", { name: "Save reconciliation" })).toBeVisible();
    await selectDay(viewer, "reconciliation");
    await expect(viewer.getByText("Open", { exact: true })).toBeVisible();
    await expect(viewer.getByRole("button", { name: evidence.name })).toBeVisible();
    await expect(viewer.getByRole("button", { name: /Verify|Approve|Reopen|Attach evidence|Save reconciliation|^Remove$/ })).toHaveCount(0);
    await selectDay(viewer, "ibas");
    await expect(viewer.getByRole("row").filter({ hasText: "OR-UI6" })).toHaveCount(1);
    await expect(viewer.getByRole("button", { name: "Import file" })).toHaveCount(0);
    await viewer.goto("/collections");
    await expect(viewer.getByRole("row").filter({ hasText: "OR-UI6" })).toHaveCount(1);
    await expect(viewer.getByRole("button", { name: "New payment" })).toHaveCount(0);
  } finally {
    for (const page of [care, admin, viewer, dispatch]) await page.context().close();
  }
});
