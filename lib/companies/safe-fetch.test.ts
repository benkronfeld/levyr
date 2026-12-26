import { lookup } from "node:dns/promises";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  isPublicAddress,
  readBytesCapped,
  readTextCapped,
  safeFetch,
} from "./safe-fetch";
import { fetchSitePage } from "./site-page";

vi.mock("server-only", () => ({}));
vi.mock("node:dns/promises", () => ({ lookup: vi.fn() }));

const resolve = vi.mocked(lookup) as unknown as ReturnType<typeof vi.fn>;
const request = vi.fn<typeof fetch>();

function redirect(location: string): Response {
  return new Response(null, { status: 302, headers: { location } });
}

/** A body delivered in chunks, counting how many were pulled. */
function chunked(chunks: string[]) {
  const state = { pulled: 0 };
  const body = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        const chunk = chunks[state.pulled];
        if (chunk === undefined) return controller.close();
        state.pulled += 1;
        controller.enqueue(new TextEncoder().encode(chunk));
      },
    },
    { highWaterMark: 0 },
  );
  return { response: new Response(body), state };
}

beforeEach(() => {
  resolve.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
  vi.stubGlobal("fetch", request);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe("isPublicAddress", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.31.0.1",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "::1",
    "::",
    "fe80::1",
    "fd00::1",
    "::ffff:127.0.0.1",
    "::ffff:8.8.8.8",
    "64:ff9b::7f00:1",
    "2002:7f00:1::",
  ])("rejects %s", (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  it("accepts public addresses", () => {
    expect(isPublicAddress("93.184.216.34")).toBe(true);
    expect(isPublicAddress("2606:4700::1111")).toBe(true);
  });
});

describe("safeFetch", () => {
  it("refuses a name that resolves to any internal address", async () => {
    resolve.mockResolvedValue([
      { address: "93.184.216.34", family: 4 },
      { address: "127.0.0.1", family: 4 },
    ]);
    expect(await safeFetch("https://example.com", {})).toBeNull();
    expect(request).not.toHaveBeenCalled();
  });

  it.each([
    "http://169.254.169.254/latest",
    "http://localhost./admin",
    "file:///etc/passwd",
  ])("never follows a redirect to %s", async (location) => {
    request.mockResolvedValueOnce(redirect(location));
    expect(await safeFetch("https://example.com", {})).toBeNull();
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0][1]?.redirect).toBe("manual");
  });

  it("resolves every hop and reports the final URL", async () => {
    request
      .mockResolvedValueOnce(redirect("/home"))
      .mockResolvedValueOnce(new Response("ok"));
    const result = await safeFetch("https://example.com./", {});
    expect(result?.url).toBe("https://example.com/home");
    expect(resolve.mock.calls.map(([host]) => host)).toEqual([
      "example.com",
      "example.com",
    ]);
  });

  it("stops after a few redirects", async () => {
    request.mockImplementation(async () => redirect("/again"));
    expect(await safeFetch("https://example.com", {})).toBeNull();
    expect(request).toHaveBeenCalledTimes(4);
  });

  it("guards the company page fetch", async () => {
    request.mockResolvedValueOnce(redirect("http://127.0.0.1/"));
    expect(await fetchSitePage("https://example.com")).toBeNull();
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe("capped reads", () => {
  it("keeps text within the cap and stops reading there", async () => {
    const { response, state } = chunked(["abcd", "efgh", "ijkl"]);
    expect(await readTextCapped(response, 6)).toBe("abcdef");
    expect(state.pulled).toBe(2);
  });

  it("drops an oversized body without reading the rest", async () => {
    const { response, state } = chunked(["abcd", "efgh", "ijkl"]);
    expect(await readBytesCapped(response, 6)).toBeNull();
    expect(state.pulled).toBe(2);
  });

  it("returns a body within the cap", async () => {
    const { response } = chunked(["ab", "cd"]);
    const bytes = await readBytesCapped(response, 4);
    expect(new TextDecoder().decode(bytes ?? undefined)).toBe("abcd");
  });
});
