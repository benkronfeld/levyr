import { describe, expect, it } from "vitest";

import { withRememberedList } from "./last-list";

describe("withRememberedList", () => {
  it("adds the list only to the page that remembers one", () => {
    const lists = new Map([["/leads", "abc"]]);
    expect(withRememberedList(lists, "/leads")).toBe("/leads?list_id=abc");
    expect(withRememberedList(lists, "/leads/companies")).toBe(
      "/leads/companies",
    );
  });
});
