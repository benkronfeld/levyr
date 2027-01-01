import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { wondevApiKey } = vi.hoisted(() => ({
  wondevApiKey: vi.fn<() => string | null>(),
}));
vi.mock("@/lib/env", () => ({ env: { wondevApiKey } }));

const fetchMock = vi.fn();
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });
const account = (balance: unknown, remaining: unknown) => ({
  data: { balance, key: { remaining } },
});

/** A fresh module each time, so no test sees another's cached value. */
async function load() {
  return (await import("./wondev-account")).getWondevLeftUsd;
}

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  fetchMock.mockReset();
  wondevApiKey.mockReturnValue("won_test_key");
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("getWondevLeftUsd", () => {
  it("reads the account with the key", async () => {
    fetchMock.mockResolvedValue(reply(account(12.5, null)));
    expect(await (await load())()).toBe(12.5);
    expect(fetchMock.mock.calls[0]![0]).toBe(
      "https://api.won.dev/v1/account?days=1",
    );
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({
      method: "GET",
      headers: { authorization: "Bearer won_test_key" },
    });
  });

  it.each([
    [10, 4, 4],
    [3, 4, 3],
    [10, 0, 0],
    [-1, null, 0],
  ])("balance %s with %s on the key leaves %s", async (balance, rem, left) => {
    fetchMock.mockResolvedValue(reply(account(balance, rem)));
    expect(await (await load())()).toBe(left);
  });

  it("is null without a key, and asks nothing", async () => {
    wondevApiKey.mockReturnValue(null);
    expect(await (await load())()).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    {},
    { data: null },
    { data: { balance: 5 } },
    account("5", null),
    account(5, "1"),
  ])("is null for the unexpected shape %j", async (body) => {
    fetchMock.mockResolvedValue(reply(body));
    expect(await (await load())()).toBeNull();
  });

  it("is null on failure, logs only the kind and does not cache it", async () => {
    fetchMock.mockResolvedValueOnce(reply({ error: "secret" }, 401));
    fetchMock.mockResolvedValueOnce(reply(account(7, null)));
    const left = await load();
    expect(await left()).toBeNull();
    expect(console.error).toHaveBeenCalledWith(
      "won.dev account read failed:",
      "auth",
    );
    expect(await left()).toBe(7);
  });

  it("keeps a value for a minute", async () => {
    fetchMock.mockImplementation(async () => reply(account(7, null)));
    const left = await load();
    await left();
    vi.advanceTimersByTime(59_000);
    expect(await left()).toBe(7);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2_000);
    await left();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("getWondevSpentUsd", () => {
  it("asks for that many days and reads what was spent", async () => {
    vi.resetModules();
    vi.stubEnv("WONDEV_API_KEY", "test-key");
    const fetchMock = vi.fn(async () =>
      Response.json({ data: { spent: 2.08, balance: 18 } }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { getWondevSpentUsd } = await import("./wondev-account");

    expect(await getWondevSpentUsd(31)).toBe(2.08);
    expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toContain(
      "days=31",
    );
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
});
