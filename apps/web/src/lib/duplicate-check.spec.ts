import { afterEach, describe, expect, it, vi } from "vitest";

const api = vi.fn();
vi.mock("@/lib/api", () => ({ api }));

const probe = { firstName: "Maria", lastName: "Santos", birthday: "1990-05-17", mobileNumber: "09171234567" };

afterEach(() => {
  vi.useRealTimers();
  api.mockReset();
});

describe("checkDuplicates", () => {
  it("gives up after 5 seconds even when the call never returns, as a hung token refresh does", async () => {
    vi.useFakeTimers();
    api.mockReturnValue(new Promise(() => {})); // api() waits on the refresh, which ignores the abort signal
    const { checkDuplicates } = await import("./duplicate-check");
    const result = checkDuplicates(probe);
    await vi.advanceTimersByTimeAsync(4_999);
    let settled = false;
    void result.then(() => (settled = true));
    await Promise.resolve();
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(2);
    expect(await result).toEqual([]);
  });

  it("returns the matches of a quick answer and nothing for a failed one", async () => {
    const { checkDuplicates } = await import("./duplicate-check");
    api.mockResolvedValueOnce([{ id: "1" }]);
    expect(await checkDuplicates(probe)).toEqual([{ id: "1" }]);
    api.mockRejectedValueOnce(new Error("down"));
    expect(await checkDuplicates(probe)).toEqual([]);
  });
});
