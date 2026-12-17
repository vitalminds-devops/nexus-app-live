import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api";
import { itemKey, offlineDb, type SarSave } from "./db";
import { fieldProfile, forgetFieldUser, rememberFieldProfile } from "./profile";
import { offlineRead } from "./reads";
import { discardSarSaves, loadSarDraft, queueSarSave, sarSave, saveSarDraft, syncSarSaves, unsentSarSaves } from "./sar";

const DAY = 24 * 60 * 60 * 1000;
const ME = "u1:t1";
const tech = { id: "u1", tenantId: "t1", role: "TECHNICIAN", firstName: "Teo", lastName: "Ramos", tenant: { id: "t1", name: "Demo MSP", timezone: "Asia/Manila" } };
const draft = (userKey: string, jobOrderId: string) =>
  saveSarDraft({ userKey, jobOrderId, revision: 0, fields: { client_name: "Fe" }, materials: [], signatures: { engineerSignature: "e", customerSignature: "c" } });
const queue = (userKey: string, jobOrderId: string) => queueSarSave(userKey, jobOrderId, { expectedRevision: 0, fields: {} });

beforeEach(async () => {
  const db = await offlineDb();
  for (const store of ["profiles", "reads", "sarDrafts", "sarSaves"] as const) await db.clear(store);
});

describe("reads kept for working without signal", () => {
  it("saves each answer and gives it back when the server can't be reached", async () => {
    expect(await offlineRead(ME, "today", async () => ["job"])).toEqual(["job"]);
    expect(await offlineRead(ME, "today", () => Promise.reject(new TypeError("Failed to fetch")))).toEqual(["job"]);
    expect(await offlineRead(ME, "today", () => Promise.reject(new ApiError(0, "No connection")))).toEqual(["job"]);
  });

  it("never hides a real API error, and keeps nothing for people who aren't technicians", async () => {
    await offlineRead(ME, "sar:1", async () => "saved");
    await expect(offlineRead(ME, "sar:1", () => Promise.reject(new ApiError(404, "Not Found")))).rejects.toMatchObject({ status: 404 });
    await offlineRead(null, "sar:2", async () => "not kept");
    await expect(offlineRead(null, "sar:2", () => Promise.reject(new TypeError("offline")))).rejects.toThrow("offline");
    expect(await (await offlineDb()).count("reads")).toBe(1);
  });
});

describe("the Today page's offline profile (option A, technicians only)", () => {
  it("keeps only id, names, role and tenant (with its timezone), no token, for 14 days", async () => {
    await rememberFieldProfile(tech, 1000);
    const [saved] = await (await offlineDb()).getAll("profiles");
    expect(Object.keys(saved).sort()).toEqual(["expiresAt", "firstName", "key", "lastName", "role", "savedAt", "tenant", "tenantId", "userId"]);
    expect(await fieldProfile(1000 + 14 * DAY - 1, 0)).not.toBeNull();
    expect(await fieldProfile(1000 + 14 * DAY, 0)).toBeNull();
    expect(await fieldProfile(2000, 1500)).toBeNull();
  });

  it("is never kept for other roles", async () => {
    await rememberFieldProfile({ ...tech, role: "DISPATCH" }, 1000);
    expect(await fieldProfile(2000, 0)).toBeNull();
  });

  it("is forgotten on sign-out with the user's reads and drafts; their signed SARs waiting to send stay", async () => {
    await rememberFieldProfile(tech, 1000);
    await offlineRead(ME, "today", async () => []);
    await draft(ME, "jo-1");
    await queue(ME, "jo-1");
    await draft(ME, "jo-3");
    await draft("u2:t1", "jo-2");
    await forgetFieldUser(ME);
    expect(await fieldProfile(2000, 0)).toBeNull();
    expect(await (await offlineDb()).count("reads")).toBe(0);
    // A plain draft goes; the draft of a signed SAR still waiting stays with it.
    expect(await loadSarDraft(ME, "jo-3")).toBeUndefined();
    expect(await loadSarDraft(ME, "jo-1")).toBeDefined();
    expect(await loadSarDraft("u2:t1", "jo-2")).toBeDefined();
    expect(await unsentSarSaves(ME)).toBe(1);
  });
});

describe("signed SARs saved without signal", () => {
  const send = (fail?: unknown) => vi.fn<(save: SarSave) => Promise<unknown>>(async () => (fail ? Promise.reject(fail) : { revision: 1 }));

  it("sends them when signal returns; a sent SAR leaves the phone with its draft", async () => {
    await draft(ME, "jo-1");
    await queue(ME, "jo-1");
    const put = send();
    expect(await syncSarSaves(ME, put)).toEqual({ sent: 1, refused: 0, stopped: null });
    expect(put.mock.calls[0][0]).toMatchObject({ jobOrderId: "jo-1", body: { expectedRevision: 0 } });
    expect(await sarSave(ME, "jo-1")).toBeUndefined();
    expect(await loadSarDraft(ME, "jo-1")).toBeUndefined();
  });

  it("keeps them while there's still no signal, and while the session is refused", async () => {
    await queue(ME, "jo-1");
    expect(await syncSarSaves(ME, send(new TypeError("Failed to fetch")))).toEqual({ sent: 0, refused: 0, stopped: "offline" });
    expect(await syncSarSaves(ME, send(new ApiError(401, "Unauthorized")))).toEqual({ sent: 0, refused: 0, stopped: "signed-out" });
    expect(await sarSave(ME, "jo-1")).toMatchObject({ attempts: 2, refused: null });
  });

  it("past the dispatch day (Nexus answers 404): kept with its draft, marked so the technician is told to contact Dispatch", async () => {
    await draft(ME, "jo-1");
    await queue(ME, "jo-1");
    expect(await syncSarSaves(ME, send(new ApiError(404, "Not Found")))).toEqual({ sent: 0, refused: 1, stopped: null });
    expect(await sarSave(ME, "jo-1")).toMatchObject({ refused: "past-dispatch-day" });
    expect(await loadSarDraft(ME, "jo-1")).toBeDefined();
    // Refused for good: not tried again, and not counted as waiting to send.
    const again = send();
    await syncSarSaves(ME, again);
    expect(again).not.toHaveBeenCalled();
    expect(await unsentSarSaves(ME)).toBe(0);
  });

  it("changed meanwhile (409) or refused as invalid (400): kept with its draft and the reason", async () => {
    await queue(ME, "jo-1");
    await queue(ME, "jo-2");
    let n = 0;
    const put = vi.fn(async () => Promise.reject(n++ ? new ApiError(400, "Draw the customer signature.") : new ApiError(409, "The SAR changed")));
    expect(await syncSarSaves(ME, put)).toEqual({ sent: 0, refused: 2, stopped: null });
    expect((await (await offlineDb()).getAll("sarSaves")).map((s) => [s.jobOrderId, s.refused, s.error])).toEqual([
      ["jo-1", "changed", "The SAR changed"],
      ["jo-2", "invalid", "Draw the customer signature."],
    ]);
  });

  it("are another technician's to send: hidden from, and never sent by, whoever else signs in", async () => {
    await queue("u2:t1", "jo-9");
    const put = send();
    expect(await syncSarSaves(ME, put)).toEqual({ sent: 0, refused: 0, stopped: null });
    expect(put).not.toHaveBeenCalled();
    expect(await unsentSarSaves(ME)).toBe(0);
    expect(await unsentSarSaves("u2:t1")).toBe(1);
  });

  it("are deleted only on the user's explicit choice, their own unsent ones only", async () => {
    await queue(ME, "jo-1");
    await queue(ME, "jo-2");
    await syncSarSaves(ME, async (save) => (save.jobOrderId === "jo-2" ? Promise.reject(new ApiError(404, "Not Found")) : Promise.reject(new ApiError(503, "Unavailable"))));
    await queue("u2:t1", "jo-9");
    await discardSarSaves(ME);
    expect(await unsentSarSaves(ME)).toBe(0);
    // The refused one keeps its notice and draft.
    expect(await sarSave(ME, "jo-2")).toMatchObject({ refused: "past-dispatch-day" });
    expect(await (await offlineDb()).get("sarSaves", itemKey("u2:t1", "jo-9"))).toBeDefined();
  });
});
