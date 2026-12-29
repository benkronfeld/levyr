import { describe, expect, it, vi } from "vitest";

import { CONTACT_STAGES } from "./stages";
import { progressResponse, readProgressResponse } from "./stream";

describe("progress stream", () => {
  it("passes the steps on, then returns the answer", async () => {
    const seen: string[] = [];
    const response = await readProgressResponse(
      progressResponse((report) => {
        report(CONTACT_STAGES.search);
        report(CONTACT_STAGES.company);
        return Response.json({ lead: 1 }, { status: 201 });
      }),
      (stage) => seen.push(stage.label),
    );

    expect(seen).toEqual([
      CONTACT_STAGES.search.label,
      CONTACT_STAGES.company.label,
    ]);
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ lead: 1 });
  });

  it("answers 500 when the work throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const response = await readProgressResponse(
      progressResponse(() => Promise.reject(new Error("boom"))),
      () => undefined,
    );

    expect(response.status).toBe(500);
  });

  it("leaves an ordinary response alone", async () => {
    const plain = Response.json({ error: "unauthorized" }, { status: 401 });

    expect(await readProgressResponse(plain, () => undefined)).toBe(plain);
  });
});
