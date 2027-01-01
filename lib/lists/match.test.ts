import { describe, expect, it } from "vitest";

import { matchList } from "./match";

const lists = [
  "Tech Network",
  "Finance Network",
  "Design & product",
  "Warm intros",
  "Recruiters & managers",
  "NYC and Philly",
].map((name) => ({ name }));

describe("matchList", () => {
  it.each([
    ["TEC Netwa", "Tech Network"],
    ["tec", "Tech Network"],
    ["tehc netwrok", "Tech Network"],
    ["finanse", "Finance Network"],
    ["network tech", "Tech Network"],
    ["desing", "Design & product"],
    ["product", "Design & product"],
    ["recruters", "Recruiters & managers"],
    ["wram intro", "Warm intros"],
    ["philly", "NYC and Philly"],
    ["tn", "Tech Network"],
  ])("reads %s as %s", (typed, name) => {
    expect(matchList(lists, typed)?.name).toBe(name);
  });

  it.each(["", "   ", "zzz", "quarterback", "xq"])(
    "matches nothing for %j",
    (typed) => {
      expect(matchList(lists, typed)).toBeUndefined();
    },
  );
});
