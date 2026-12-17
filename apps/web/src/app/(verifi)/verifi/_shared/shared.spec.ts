import { ApiError } from "@/lib/api";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isOffline, verifiApi } from "./api-client";
import { serverNow } from "./device/clock";
import { translate } from "./i18n";
import { JOB_POLL_MS, jobRefetchInterval } from "./live/polling";

describe("strings", () => {
  it("finds a key, falls back to English, then to the key", () => {
    expect(translate("en", "profile.signOut")).toBe("Sign out");
    expect(translate("tl", "common.home")).not.toBe("common.home");
    expect(translate("tl", "no.such.key")).toBe("no.such.key");
  });

  it("fills parameters and picks the plural form by n", () => {
    expect(translate("en", "a11y.photosSaved", { n: 1 })).toBe("1 photo saved on device · tap to sync");
    expect(translate("en", "a11y.photosSaved", { n: 3 })).toBe("3 photos saved on device · tap to sync");
  });
});

describe("live updates by polling", () => {
  it("polls a job page only while a photo is pending", () => {
    expect(jobRefetchInterval({ photos: [{ status: "PASSED" }, { status: "PENDING" }] })).toBe(JOB_POLL_MS);
    expect(jobRefetchInterval({ photos: [{ status: "PASSED" }, { status: "RETAKE_REQUIRED" }] })).toBe(false);
    expect(jobRefetchInterval(undefined)).toBe(false);
    expect(JOB_POLL_MS).toBeGreaterThanOrEqual(10_000);
    expect(JOB_POLL_MS).toBeLessThanOrEqual(15_000);
  });
});

describe("API client", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("calls /verifi and records the server clock from the Date header", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { headers: { Date: new Date(Date.now() + 3_600_000).toUTCString() } }));
    vi.stubGlobal("fetch", fetch);
    expect(await verifiApi("GET", "/dispatches")).toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledWith("http://api.test/verifi/dispatches", expect.objectContaining({ method: "GET", signal: expect.any(AbortSignal) }));
    expect(serverNow().getTime() - Date.now()).toBeGreaterThan(3_590_000);
  });

  it("turns no answer into status 0 and keeps the API's own errors", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const offline = await verifiApi("GET", "/jobs").catch((e: unknown) => e);
    expect(isOffline(offline)).toBe(true);

    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ message: "Job not found." }), { status: 404 })));
    const missing = await verifiApi("GET", "/jobs/x").catch((e: unknown) => e);
    expect(missing).toBeInstanceOf(ApiError);
    expect(missing).toMatchObject({ status: 404, message: "Job not found." });
  });

  it("gives up after its timeout", async () => {
    vi.stubGlobal("fetch", vi.fn((_: string, init: RequestInit) => new Promise((_, fail) => init.signal!.addEventListener("abort", () => fail(init.signal!.reason)))));
    const late = await verifiApi("GET", "/jobs", undefined, 20).catch((e: unknown) => e);
    expect(isOffline(late)).toBe(true);
  });
});
