import { describe, expect, it } from "vitest";

import { replyBodySchema } from "./schema";

const TOKEN = "11111111-1111-4111-8111-111111111111";

describe("replyBodySchema", () => {
  it("accepts a rich HTML reply", () => {
    const result = replyBodySchema.safeParse({
      body: "<p><strong>Hi</strong> there</p><ul><li>one</li></ul>",
      client_token: TOKEN,
    });
    expect(result.success).toBe(true);
  });

  it("accepts an image-only reply", () => {
    expect(
      replyBodySchema.safeParse({
        body: '<p><img src="https://example.com/screenshot.png"></p>',
        client_token: TOKEN,
      }).success,
    ).toBe(true);
  });

  it.each(["", "   ", "<p></p>", "<p><br></p>"])(
    "rejects an empty reply %s",
    (body) => {
      expect(
        replyBodySchema.safeParse({ body, client_token: TOKEN }).success,
      ).toBe(false);
    },
  );

  it.each([undefined, "", "not-a-uuid"])(
    "rejects a missing or invalid client token (%s)",
    (client_token) => {
      expect(
        replyBodySchema.safeParse({ body: "<p>Hi</p>", client_token }).success,
      ).toBe(false);
    },
  );
});
