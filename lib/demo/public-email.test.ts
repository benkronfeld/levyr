import { describe, expect, it } from "vitest";

import { pickPublicEmail } from "./public-email";

describe("pickPublicEmail", () => {
  it("takes only a stated address that spells the name, at the domain", () => {
    const texts = [
      "Press: press@acme.com. Reach jane.doe@acme.com or jane@gmail.com.",
    ];
    expect(pickPublicEmail(texts, "Jane Doe", "acme.com")).toBe(
      "jane.doe@acme.com",
    );
    expect(pickPublicEmail(texts, "John Smith", "acme.com")).toBeNull();
    expect(pickPublicEmail(texts, "Jane Doe", "other.com")).toBeNull();
  });
});
