import { describe, expect, it } from "vitest";

import { idAfter, idBefore, moveIdAfter, moveIdBefore } from "./reorder";

const IDS = ["a", "b", "c", "d"];

describe("moveIdBefore", () => {
  it("moves an id before a later id", () => {
    expect(moveIdBefore(IDS, "a", "c")).toEqual(["b", "a", "c", "d"]);
  });

  it("moves an id before an earlier id", () => {
    expect(moveIdBefore(IDS, "d", "b")).toEqual(["a", "d", "b", "c"]);
  });

  it("appends when beforeId is null", () => {
    expect(moveIdBefore(IDS, "b", null)).toEqual(["a", "c", "d", "b"]);
  });

  it("is a no-op when moving before itself", () => {
    expect(moveIdBefore(IDS, "b", "b")).toEqual(IDS);
  });

  it("keeps a single-item list intact", () => {
    expect(moveIdBefore(["a"], "a", null)).toEqual(["a"]);
  });

  it("does not mutate the input", () => {
    const input = [...IDS];
    moveIdBefore(input, "a", null);
    expect(input).toEqual(IDS);
  });

  it("throws when the moved id is absent", () => {
    expect(() => moveIdBefore(IDS, "z", null)).toThrow();
  });

  it("throws when the target id is absent", () => {
    expect(() => moveIdBefore(IDS, "a", "z")).toThrow();
  });
});

describe("moveIdAfter", () => {
  it("moves an id after another id", () => {
    expect(moveIdAfter(IDS, "a", "c")).toEqual(["b", "c", "a", "d"]);
  });

  it("places the id first when afterId is null", () => {
    expect(moveIdAfter(IDS, "d", null)).toEqual(["d", "a", "b", "c"]);
  });

  it("moves an id to the end when afterId is last", () => {
    expect(moveIdAfter(IDS, "a", "d")).toEqual(["b", "c", "d", "a"]);
  });

  it("is a no-op when moving after itself", () => {
    expect(moveIdAfter(IDS, "b", "b")).toEqual(IDS);
  });

  it("throws when the target id is absent", () => {
    expect(() => moveIdAfter(IDS, "a", "z")).toThrow();
  });
});

describe("idAfter / idBefore", () => {
  it("returns the following sibling", () => {
    expect(idAfter(IDS, "a")).toBe("b");
  });

  it("returns null for the last sibling", () => {
    expect(idAfter(IDS, "d")).toBeNull();
  });

  it("returns the preceding sibling", () => {
    expect(idBefore(IDS, "c")).toBe("b");
  });

  it("returns null for the first sibling", () => {
    expect(idBefore(IDS, "a")).toBeNull();
  });

  it("returns null for unknown ids", () => {
    expect(idAfter(IDS, "z")).toBeNull();
    expect(idBefore(IDS, "z")).toBeNull();
  });
});
