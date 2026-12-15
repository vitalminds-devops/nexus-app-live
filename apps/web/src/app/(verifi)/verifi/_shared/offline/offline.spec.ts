import "fake-indexeddb/auto";
import { ApiError } from "@/lib/api";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { verifiDb, type QueuedPhoto } from "./db";
import { forgetUser, lastProfile, offlineProfile, profileKey, rememberProfile } from "./profile";
import { discardPhotos, queuedPhotos, queuePhoto, syncPhotos, unsentCount, type NewPhoto } from "./queue";

const DAY = 24 * 60 * 60 * 1000;
const ME = "u1:t1";
const photo = (clientId: string, userKey = ME): NewPhoto => ({
  clientId,
  userKey,
  jobId: "job-1",
  category: "POWER_NIU",
  photo: new Blob([new Uint8Array([0xff, 0xd8])], { type: "image/jpeg" }),
  capturedAt: "2026-12-15T06:00:00.000Z",
  sha256: "a".repeat(64),
});

beforeEach(async () => {
  const tx = (await verifiDb()).transaction(["profiles", "photos", "jobs"], "readwrite");
  await Promise.all([tx.objectStore("profiles").clear(), tx.objectStore("photos").clear(), tx.objectStore("jobs").clear(), tx.done]);
});

describe("offline profile (0013 Q0013-3, option A)", () => {
  const user = { userId: "u1", tenantId: "t1", name: "Teo Ramos", role: "TECHNICIAN" as const };

  it("keeps only id, name, role, tenant and the cookie's expiry, keyed by user and tenant: no token", async () => {
    const saved = await rememberProfile(user, 1000);
    expect(saved).toEqual({ ...user, key: profileKey("u1", "t1"), savedAt: 1000, expiresAt: 1000 + 14 * DAY });
    expect(Object.keys((await lastProfile())!).sort()).toEqual(["expiresAt", "key", "name", "role", "savedAt", "tenantId", "userId"]);
  });

  it("stops working at the refresh cookie's expiry, 14 days after the last online start", async () => {
    await rememberProfile(user, 1000);
    expect(await offlineProfile(1000 + 14 * DAY - 1, 0)).not.toBeNull();
    expect(await offlineProfile(1000 + 14 * DAY, 0)).toBeNull();
  });

  it("is not used after a sign-out from any Nexus page", async () => {
    await rememberProfile(user, 1000);
    expect(await offlineProfile(2000, 999)).not.toBeNull();
    expect(await offlineProfile(2000, 1500)).toBeNull();
  });

  it("is forgotten with the cached jobs when the server refuses the session, but unsent photos stay", async () => {
    await rememberProfile(user, 1000);
    await (await verifiDb()).put("jobs", { id: "job-1", userKey: "u1:t1", savedAt: 1000, data: {} });
    await queuePhoto(photo("p1"));
    await forgetUser();
    expect(await lastProfile()).toBeNull();
    expect(await (await verifiDb()).count("jobs")).toBe(0);
    expect(await unsentCount(ME)).toBe(1);
  });
});

describe("upload queue (guide 9.5)", () => {
  it("sends oldest first and removes only what the server accepted", async () => {
    await queuePhoto(photo("second"), 2000);
    await queuePhoto(photo("first"), 1000);
    const sent: string[] = [];
    const result = await syncPhotos(ME, async (p: QueuedPhoto) => void sent.push(p.clientId));
    expect(sent).toEqual(["first", "second"]);
    expect(result).toEqual({ sent: 2, kept: 0, stopped: null });
    expect(await unsentCount(ME)).toBe(0);
  });

  it("keeps photos on a network error and stops trying until signal returns", async () => {
    await queuePhoto(photo("a"), 1);
    await queuePhoto(photo("b"), 2);
    const upload = vi.fn().mockRejectedValue(new ApiError(0, "No connection."));
    expect(await syncPhotos(ME, upload)).toEqual({ sent: 0, kept: 1, stopped: "offline" });
    expect(upload).toHaveBeenCalledTimes(1);
    expect((await queuedPhotos(ME)).map((p) => [p.clientId, p.attempts, p.error])).toEqual([["a", 1, "No connection."], ["b", 0, null]]);
  });

  it("keeps photos on 401 (sign in again; nothing is deleted)", async () => {
    await queuePhoto(photo("a"), 1);
    await queuePhoto(photo("b"), 2);
    const upload = vi.fn().mockRejectedValue(new ApiError(401, "Unauthorized"));
    expect(await syncPhotos(ME, upload)).toEqual({ sent: 0, kept: 1, stopped: "signed-out" });
    expect(await unsentCount(ME)).toBe(2);
  });

  it("keeps a photo the API refused, with its reason, and goes on with the rest", async () => {
    await queuePhoto(photo("bad"), 1);
    await queuePhoto(photo("good"), 2);
    const upload = vi.fn(async (p: QueuedPhoto) => {
      if (p.clientId === "bad") throw new ApiError(409, "This step already has the maximum number of photos.");
    });
    expect(await syncPhotos(ME, upload)).toEqual({ sent: 1, kept: 1, stopped: null });
    expect((await queuedPhotos(ME)).map((p) => [p.clientId, p.error])).toEqual([["bad", "This step already has the maximum number of photos."]]);
  });

  it("runs one sync at a time", async () => {
    await queuePhoto(photo("a"), 1);
    const upload = vi.fn(() => new Promise((done) => setTimeout(done, 10)));
    const [first, second] = await Promise.all([syncPhotos(ME, upload), syncPhotos(ME, upload)]);
    expect(first).toBe(second);
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it("keeps another user's photos stored, hidden and unsent, until that user is back", async () => {
    await queuePhoto(photo("theirs", "u2:t1"), 1);
    await queuePhoto(photo("mine"), 2);
    const sent: string[] = [];
    expect(await syncPhotos(ME, async (p: QueuedPhoto) => void sent.push(p.clientId))).toEqual({ sent: 1, kept: 0, stopped: null });
    expect(sent).toEqual(["mine"]);
    expect(await unsentCount(ME)).toBe(0);
    expect((await queuedPhotos("u2:t1")).map((p) => [p.clientId, p.attempts])).toEqual([["theirs", 0]]);

    await syncPhotos("u2:t1", async (p: QueuedPhoto) => void sent.push(p.clientId));
    expect(sent).toEqual(["mine", "theirs"]);
  });

  it("deletes only the user's own photos, and only when asked", async () => {
    await queuePhoto(photo("theirs", "u2:t1"), 1);
    await queuePhoto(photo("mine"), 2);
    await discardPhotos(ME);
    expect(await unsentCount(ME)).toBe(0);
    expect(await unsentCount("u2:t1")).toBe(1);
  });
});
