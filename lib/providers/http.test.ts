import { afterEach, describe, expect, it, vi } from "vitest";

import { ProviderError, requestJson, statusToProviderKind } from "./http";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("statusToProviderKind", () => {
  it("maps HTTP statuses to provider failure kinds", () => {
    expect(statusToProviderKind(401)).toBe("auth");
    expect(statusToProviderKind(403)).toBe("auth");
    expect(statusToProviderKind(429)).toBe("rate_limited");
    expect(statusToProviderKind(400)).toBe("invalid_request");
    expect(statusToProviderKind(404)).toBe("no_result");
    expect(statusToProviderKind(503)).toBe("unavailable");
  });
});

describe("requestJson", () => {
  it("returns parsed JSON with one POST and a JSON body", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await requestJson({
      provider: "test",
      url: "https://example.com/search",
      method: "POST",
      headers: { authorization: "Bearer test" },
      body: { query: "acme" },
    });

    expect(result).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.method).toBe("POST");
    expect(init.body).toBe(JSON.stringify({ query: "acme" }));
    expect((init.headers as Record<string, string>)["content-type"]).toBe(
      "application/json",
    );
  });

  it("throws a typed provider error with a safe detail and no retry", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        jsonResponse({ errors: [{ id: "invalid_domain" }] }, 400),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      requestJson({
        provider: "generect",
        url: "https://example.com",
        classifyStatus: () => "invalid_request",
        errorDetail: (body) => {
          const errors = (body as { errors?: { id?: string }[] }).errors;
          return errors?.[0]?.id ?? null;
        },
      }),
    ).rejects.toMatchObject({
      name: "ProviderError",
      kind: "invalid_request",
      status: 400,
      detail: "invalid_domain",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejects a non-JSON success body", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("not json", { status: 200 })),
    );

    await expect(
      requestJson({ provider: "test", url: "https://example.com" }),
    ).rejects.toMatchObject({ kind: "invalid_response" });
  });

  it("wraps a network failure as unavailable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("boom")));

    await expect(
      requestJson({ provider: "test", url: "https://example.com" }),
    ).rejects.toMatchObject({ kind: "unavailable" });
  });

  it("marks only rate limits and server failures retryable", () => {
    expect(new ProviderError("x", "rate_limited").retryable).toBe(true);
    expect(new ProviderError("x", "unavailable").retryable).toBe(true);
    expect(new ProviderError("x", "auth").retryable).toBe(false);
    expect(new ProviderError("x", "invalid_request").retryable).toBe(false);
  });
});
