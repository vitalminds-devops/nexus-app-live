import { readFile } from "node:fs/promises";
import { expect, test, type Locator, type Route } from "@playwright/test";
import { API, PASSWORD, captureFailures, resetAndSeed, signIn, WEB } from "./support";

captureFailures();

async function sign(pad: Locator, bend = 0) {
  await pad.scrollIntoViewIfNeeded();
  const { x, y, width, height } = (await pad.boundingBox())!;
  const page = pad.page();
  const session = await page.context().newCDPSession(page);
  const points = [[0.15, 0.62], [0.27, 0.31 + bend], [0.39, 0.65], [0.55, 0.35], [0.72, 0.51]];
  for (const [i, [dx, dy]] of points.entries()) {
    await session.send("Input.dispatchTouchEvent", { type: i === 0 ? "touchStart" : "touchMove", touchPoints: [{ x: x + dx * width, y: y + dy * height }] });
  }
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await session.detach();
}

test("a technician signs and corrects a SAR on a phone and Dispatch downloads the PDF", async ({ browser }, testInfo) => {
  test.setTimeout(120_000);
  await resetAndSeed();
  const tech = await signIn(browser, "tech", { width: 375, height: 800 });
  const staff = await signIn(browser, "dispatch");
  try {
    const visit = tech.getByRole("list", { name: "To do" }).getByRole("button", { name: /Jose Rizal/ });
    const openSar = async () => {
      await visit.click();
      const sheet = tech.getByRole("dialog");
      await expect(sheet.getByRole("tab", { name: "SAR" })).toBeVisible();
      await sheet.getByRole("tab", { name: "SAR" }).click();
      return sheet;
    };
    let sheet = await openSar();
    await sheet.getByRole("button", { name: "Create SAR" }).click();
    await sheet.getByLabel("Other description", { exact: true }).fill("Service visit");
    await sheet.getByLabel("Service or site A address", { exact: true }).fill("Calapan test address");
    await sheet.getByLabel("Service type", { exact: true }).selectOption("Fiber X");
    await sheet.getByLabel("Service activity status", { exact: true }).selectOption("Completed");
    await sheet.getByLabel("Service provider type", { exact: true }).selectOption("MSP");
    await sheet.getByLabel("Location area", { exact: true }).fill("Oriental Mindoro");
    await sheet.getByRole("button", { name: "Add material" }).click();
    await sheet.getByRole("searchbox", { name: "Material", exact: true }).fill("FC-SC-APC");
    await sheet.getByRole("button", { name: /FC-SC-APC.*Fast connector/ }).click();
    await sheet.getByLabel(/^Quantity/).fill("2");
    for (const code of ["ONU-HG8145", "FDC-1C"]) {
      await sheet.getByRole("button", { name: "Add material" }).click();
      await sheet.getByRole("searchbox", { name: "Material", exact: true }).fill(code);
      await sheet.getByRole("button", { name: new RegExp(`^${code}`) }).click();
    }
    await sheet.getByLabel("New serial", { exact: true }).fill("HWTC5A3C1005");
    await sheet.getByRole("combobox", { name: "Equipment type" }).selectOption("true", { timeout: 5_000 });
    await sheet.getByRole("searchbox", { name: "Old modem material", exact: true }).fill("ONU-HG8145");
    await sheet.getByRole("button", { name: /^ONU-HG8145/ }).click();
    await sheet.getByLabel("Old modem serial", { exact: true }).fill("HWTC5A3C1001");
    await sheet.getByLabel("Reel number", { exact: true }).fill("R-0001");
    await sheet.getByLabel("Start meter", { exact: true }).fill("2000");
    await sheet.getByLabel("End meter", { exact: true }).fill("1990");
    await sheet.getByRole("button", { name: "Submit signed SAR" }).click();
    await expect(sheet.getByText("Draw the engineer signature.")).toBeVisible();
    await sign(sheet.getByLabel("Engineer signature", { exact: true }));
    await sign(sheet.getByLabel("Customer signature", { exact: true }));
    expect(await sheet.getByRole("tabpanel", { name: "SAR" }).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    const unavailable = async (route: Route) => {
      if (route.request().method() !== "PUT") return route.fallback();
      await route.fulfill({ status: 503, headers: { "Access-Control-Allow-Origin": WEB, "Access-Control-Allow-Credentials": "true" }, json: { message: "Storage temporarily unavailable" } });
    };
    await tech.route("**/job-orders/*/sar", unavailable);
    await sheet.getByRole("button", { name: "Submit signed SAR" }).click();
    await expect(sheet.getByRole("alert")).toHaveText("Storage temporarily unavailable");
    await expect(sheet.getByLabel("Other description", { exact: true })).toHaveValue("Service visit");
    await expect(sheet.getByRole("button", { name: "Clear engineer signature" })).toBeEnabled();
    await expect(sheet.getByRole("button", { name: "Clear customer signature" })).toBeEnabled();
    await tech.unroute("**/job-orders/*/sar", unavailable);
    const submitted = tech.waitForResponse((response) => response.request().method() === "PUT" && response.url().endsWith("/sar") && response.ok());
    await sheet.getByRole("button", { name: "Submit signed SAR" }).click();
    const number = sheet.getByText(/^SAR-\d{8}-\d{4}$/);
    await expect(number).toBeVisible();
    const sarNumber = await number.innerText();
    await tech.keyboard.press("Escape");
    sheet = await openSar();
    await expect(sheet.getByText(sarNumber, { exact: true })).toBeVisible();

    await sheet.getByRole("button", { name: "Correct SAR" }).click();
    await sheet.getByLabel("Other description", { exact: true }).fill("Corrected service visit");
    await sheet.getByRole("button", { name: "Submit signed SAR" }).click();
    await expect(sheet.getByText("Draw the engineer signature.")).toBeVisible();
    await sign(sheet.getByLabel("Engineer signature", { exact: true }), 0.19);
    await sign(sheet.getByLabel("Customer signature", { exact: true }), 0.25);
    await sheet.getByRole("button", { name: "Submit signed SAR" }).click();
    await expect(sheet.getByText("Revision 2", { exact: true })).toBeVisible();
    await expect(sheet.getByText(sarNumber, { exact: true })).toBeVisible();

    await staff.goto("/dispatch");
    await staff.getByRole("button", { name: /Jose Rizal.*VIS-.*Visit/ }).click();
    const staffSheet = staff.getByRole("dialog");
    await staffSheet.getByRole("tab", { name: "SAR" }).click();
    await expect(staffSheet.getByRole("button", { name: "Correct SAR" })).toHaveCount(0);
    const download = staff.waitForEvent("download");
    await staffSheet.getByRole("button", { name: "Download PDF" }).click();
    const pdf = await download;
    expect(pdf.suggestedFilename()).toBe(`${sarNumber}.pdf`);
    const pdfPath = testInfo.outputPath("signed-sar.pdf");
    await pdf.saveAs(pdfPath);
    await testInfo.attach("signed SAR", { path: pdfPath, contentType: "application/pdf" });
    const bytes = await readFile(pdfPath);
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    expect(bytes.toString("latin1").match(/\/ColorSpace \/DeviceRGB/g)?.length).toBeGreaterThanOrEqual(2);

    const auth = await staff.request.post(`${API}/auth/login`, { data: { login: "dispatch", password: PASSWORD } });
    const { accessToken } = await auth.json();
    const jobUrl = (await submitted).url().replace(/\/sar$/, "");
    const headers = { Authorization: `Bearer ${accessToken}` };
    const job = await staff.request.get(jobUrl, { headers });
    expect(job.ok()).toBe(true);
    const { openDispatchId } = await job.json();
    const resolved = await staff.request.post(`${jobUrl}/transitions`, {
      headers,
      data: { to: "RESOLVED", completedAt: new Date(Date.now() + 60_000), accountNumber: "ACC-DEMO-1002", expectedDispatchId: openDispatchId },
    });
    expect(resolved.status()).toBe(200);
    await staff.reload();
    await staff.getByRole("button", { name: /Jose Rizal.*VIS-.*Visit/ }).click();
    await staffSheet.getByRole("button", { name: "Encode materials" }).click();
    const usage = staff.getByRole("dialog", { name: "Encode materials" });
    await expect(usage.getByLabel(/^Quantity/)).toHaveValue("2");
    await expect(usage.getByRole("listitem").filter({ hasText: "HWTC5A3C1005" }).getByRole("textbox")).toHaveValue("HWTC5A3C1001");
    await usage.getByLabel("Taken from").selectOption({ label: "Main warehouse" });
    await expect(usage.getByLabel("Reel", { exact: true }).locator("option:checked")).toContainText("R-0001");
    await expect(usage.getByLabel("Meters used")).toHaveValue("10");
    await usage.getByLabel(/^Quantity/).fill("3");
    await usage.getByRole("button", { name: "Encode materials" }).click();
    await expect(usage).toBeHidden();
    await expect(staffSheet.getByRole("listitem").filter({ hasText: "FC-SC-APC" })).toContainText("3 pc");
  } finally {
    await tech.context().close();
    await staff.context().close();
  }
});
