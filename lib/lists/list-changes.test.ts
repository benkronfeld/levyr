import { describe, expect, it } from "vitest";

import { changedListFields } from "./list-changes";

const initial = { name: "Founders", folder_id: "folder-a" };

describe("changedListFields", () => {
  it("sends only the name for a rename", () => {
    expect(
      changedListFields(initial, { name: "CEOs", folder_id: "folder-a" }),
    ).toEqual({ name: "CEOs" });
  });

  it("sends an unfile as a null folder", () => {
    expect(
      changedListFields(initial, { name: "Founders", folder_id: null }),
    ).toEqual({ folder_id: null });
  });

  it("is null when nothing changed", () => {
    expect(changedListFields(initial, { ...initial })).toBeNull();
  });
});
