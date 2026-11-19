import { describe, expect, it } from "vitest";

import { replyBodySchema } from "./schema";

describe("replyBodySchema", () => {
  it("accepts a rich HTML reply", () => {
    const result = replyBodySchema.safeParse({
      body: "<p><strong>Hi</strong> there</p><ul><li>one</li></ul>",
    });
    expect(result.success).toBe(true);
  });

  it("accepts an image-only reply", () => {
    expect(
      replyBodySchema.safeParse({
        body: '<p><img src="https://example.com/screenshot.png"></p>',
      }).success,
    ).toBe(true);
  });

  it.each(["", "   ", "<p></p>", "<p><br></p>"])(
    "rejects an empty reply %s",
    (body) => {
      expect(replyBodySchema.safeParse({ body }).success).toBe(false);
    },
  );
});
