import { afterEach, describe, expect, it, vi } from "vitest";

import { uploadAttachment } from "@/lib/uploads/client";

describe("uploadAttachment", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("shows the demo copy when the demo refuses the upload", async () => {
    vi.stubGlobal("fetch", async () =>
      Response.json({ error: "demo_unavailable" }, { status: 403 }),
    );
    const file = new File(["x"], "a.png", { type: "image/png" });

    await expect(uploadAttachment(file)).rejects.toThrow(
      "That isn't available in the demo right now.",
    );
  });
});
