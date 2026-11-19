import { describe, expect, it } from "vitest";

import { memberOrderSchema, mergeRowOrder } from "./member-order-schema";

const MOVED = "11111111-1111-4111-8111-111111111111";
const TARGET = "22222222-2222-4222-8222-222222222222";

describe("memberOrderSchema", () => {
  it("accepts a before anchor", () => {
    const parsed = memberOrderSchema.safeParse({
      moved_id: MOVED,
      before_id: TARGET,
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data).toEqual({
        moved_id: MOVED,
        anchor: { beforeId: TARGET },
      });
    }
  });

  it("accepts an after anchor", () => {
    const parsed = memberOrderSchema.safeParse({
      moved_id: MOVED,
      after_id: TARGET,
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data).toEqual({
        moved_id: MOVED,
        anchor: { afterId: TARGET },
      });
    }
  });

  it("rejects both anchors", () => {
    expect(
      memberOrderSchema.safeParse({
        moved_id: MOVED,
        before_id: TARGET,
        after_id: TARGET,
      }).success,
    ).toBe(false);
  });

  it("rejects a missing anchor", () => {
    expect(memberOrderSchema.safeParse({ moved_id: MOVED }).success).toBe(
      false,
    );
  });

  it("rejects a missing moved id", () => {
    expect(
      memberOrderSchema.safeParse({ before_id: TARGET }).success,
    ).toBe(false);
  });

  it("rejects malformed ids", () => {
    expect(
      memberOrderSchema.safeParse({ moved_id: "nope", before_id: TARGET })
        .success,
    ).toBe(false);
    expect(
      memberOrderSchema.safeParse({ moved_id: MOVED, after_id: "nope" })
        .success,
    ).toBe(false);
  });

  it("rejects a non-object body", () => {
    expect(memberOrderSchema.safeParse(null).success).toBe(false);
    expect(memberOrderSchema.safeParse("before").success).toBe(false);
  });
});

describe("mergeRowOrder", () => {
  const IDS = ["a", "b", "c"];

  it("returns the natural order when there is no override", () => {
    expect(mergeRowOrder(IDS, null)).toEqual(["a", "b", "c"]);
  });

  it("applies the override order", () => {
    expect(mergeRowOrder(IDS, ["c", "a", "b"])).toEqual(["c", "a", "b"]);
  });

  it("appends ids the override does not mention", () => {
    expect(mergeRowOrder(["a", "b", "c", "d"], ["c", "a"])).toEqual([
      "c",
      "a",
      "b",
      "d",
    ]);
  });

  it("drops override ids that are no longer present", () => {
    expect(mergeRowOrder(["a", "b"], ["b", "z", "a"])).toEqual(["b", "a"]);
  });

  it("ignores duplicate override ids", () => {
    expect(mergeRowOrder(IDS, ["b", "b", "a"])).toEqual(["b", "a", "c"]);
  });

  it("does not mutate its inputs", () => {
    const ids = [...IDS];
    const order = ["c", "b", "a"];
    mergeRowOrder(ids, order);
    expect(ids).toEqual(IDS);
    expect(order).toEqual(["c", "b", "a"]);
  });
});
