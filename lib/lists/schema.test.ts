import { describe, expect, it } from "vitest";

import {
  bulkActionSchema,
  folderCreateSchema,
  folderReorderSchema,
  folderUpdateSchema,
  listCreateSchema,
  listMemberSchema,
  listQuerySchema,
  listReorderSchema,
  listTypeSchema,
  listUpdateSchema,
} from "./schema";

const FOLDER_ID = "33333333-3333-4333-8333-333333333333";
const LIST_ID = "44444444-4444-4444-8444-444444444444";

/** A distinct, well-formed uuid for building large id arrays. */
function uuid(index: number): string {
  return `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
}

describe("listTypeSchema", () => {
  it("accepts the two list types", () => {
    expect(listTypeSchema.safeParse("leads").success).toBe(true);
    expect(listTypeSchema.safeParse("companies").success).toBe(true);
  });

  it("rejects anything else", () => {
    expect(listTypeSchema.safeParse("people").success).toBe(false);
    expect(listTypeSchema.safeParse("").success).toBe(false);
  });
});

describe("folderCreateSchema", () => {
  it("trims the name", () => {
    const parsed = folderCreateSchema.safeParse({
      name: "  Q1 Outreach  ",
      type: "leads",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.name).toBe("Q1 Outreach");
  });

  it("rejects blank, multiline, and oversized names", () => {
    expect(folderCreateSchema.safeParse({ name: "   ", type: "leads" }).success).toBe(
      false,
    );
    expect(
      folderCreateSchema.safeParse({ name: "Two\nLines", type: "leads" }).success,
    ).toBe(false);
    expect(
      folderCreateSchema.safeParse({ name: "a".repeat(101), type: "leads" })
        .success,
    ).toBe(false);
  });

  it("requires a valid type", () => {
    expect(folderCreateSchema.safeParse({ name: "Named" }).success).toBe(false);
    expect(
      folderCreateSchema.safeParse({ name: "Named", type: "people" }).success,
    ).toBe(false);
  });
});

describe("folderUpdateSchema", () => {
  it("rejects an empty update", () => {
    expect(folderUpdateSchema.safeParse({}).success).toBe(false);
  });

  it("accepts a name and trims it", () => {
    const parsed = folderUpdateSchema.safeParse({ name: "  Renamed  " });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.name).toBe("Renamed");
  });

  it("accepts a color-only update", () => {
    const parsed = folderUpdateSchema.safeParse({ color: "teal" });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.color).toBe("teal");
  });

  it("accepts null to restore automatic coloring", () => {
    const parsed = folderUpdateSchema.safeParse({ color: null });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.color).toBeNull();
  });

  it("rejects an unknown color name", () => {
    expect(folderUpdateSchema.safeParse({ color: "chartreuse" }).success).toBe(
      false,
    );
    expect(folderUpdateSchema.safeParse({ color: "RED" }).success).toBe(false);
    expect(folderUpdateSchema.safeParse({ color: "" }).success).toBe(false);
  });

  it("accepts a name and color together", () => {
    expect(
      folderUpdateSchema.safeParse({ name: "Renamed", color: "red" }).success,
    ).toBe(true);
  });
});

describe("listCreateSchema", () => {
  it("allows an omitted folder_id", () => {
    const parsed = listCreateSchema.safeParse({
      name: "  Founders  ",
      type: "companies",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.name).toBe("Founders");
      expect(parsed.data.folder_id).toBeUndefined();
    }
  });

  it("accepts a null folder_id (unfiled)", () => {
    const parsed = listCreateSchema.safeParse({
      name: "Unfiled",
      type: "leads",
      folder_id: null,
    });
    expect(parsed.success).toBe(true);
  });

  it("accepts a uuid folder_id", () => {
    expect(
      listCreateSchema.safeParse({
        name: "Filed",
        type: "leads",
        folder_id: FOLDER_ID,
      }).success,
    ).toBe(true);
  });

  it("rejects a malformed folder_id", () => {
    expect(
      listCreateSchema.safeParse({
        name: "Filed",
        type: "leads",
        folder_id: "not-a-uuid",
      }).success,
    ).toBe(false);
  });
});

describe("listUpdateSchema", () => {
  it("requires at least one field", () => {
    expect(listUpdateSchema.safeParse({}).success).toBe(false);
  });

  it("accepts a name only, a folder only, or both", () => {
    expect(listUpdateSchema.safeParse({ name: "Renamed" }).success).toBe(true);
    expect(listUpdateSchema.safeParse({ folder_id: FOLDER_ID }).success).toBe(true);
    expect(listUpdateSchema.safeParse({ folder_id: null }).success).toBe(true);
    expect(
      listUpdateSchema.safeParse({ name: "Renamed", folder_id: FOLDER_ID })
        .success,
    ).toBe(true);
  });

  it("still validates the name and folder id", () => {
    expect(listUpdateSchema.safeParse({ name: "  " }).success).toBe(false);
    expect(listUpdateSchema.safeParse({ folder_id: "nope" }).success).toBe(false);
  });
});

describe("listQuerySchema", () => {
  it("requires a type", () => {
    expect(listQuerySchema.safeParse({ type: "leads" }).success).toBe(true);
    expect(listQuerySchema.safeParse({}).success).toBe(false);
  });
});

describe("listMemberSchema", () => {
  it("requires a uuid member id", () => {
    expect(listMemberSchema.safeParse({ member_id: FOLDER_ID }).success).toBe(true);
    expect(listMemberSchema.safeParse({ member_id: "nope" }).success).toBe(false);
    expect(listMemberSchema.safeParse({}).success).toBe(false);
  });
});

describe("folderReorderSchema", () => {
  it("accepts a type and a complete id order", () => {
    expect(
      folderReorderSchema.safeParse({
        type: "leads",
        ids: [FOLDER_ID, LIST_ID],
      }).success,
    ).toBe(true);
    expect(
      folderReorderSchema.safeParse({ type: "companies", ids: [FOLDER_ID] })
        .success,
    ).toBe(true);
  });

  it("requires a known type", () => {
    expect(folderReorderSchema.safeParse({ ids: [FOLDER_ID] }).success).toBe(
      false,
    );
    expect(
      folderReorderSchema.safeParse({ type: "people", ids: [FOLDER_ID] }).success,
    ).toBe(false);
  });

  it("requires 1..500 unique uuid ids", () => {
    expect(folderReorderSchema.safeParse({ type: "leads", ids: [] }).success).toBe(
      false,
    );
    expect(
      folderReorderSchema.safeParse({ type: "leads", ids: [FOLDER_ID, FOLDER_ID] })
        .success,
    ).toBe(false);
    expect(
      folderReorderSchema.safeParse({ type: "leads", ids: ["not-a-uuid"] })
        .success,
    ).toBe(false);
    expect(
      folderReorderSchema.safeParse({
        type: "leads",
        ids: Array.from({ length: 500 }, (_, index) => uuid(index)),
      }).success,
    ).toBe(true);
    expect(
      folderReorderSchema.safeParse({
        type: "leads",
        ids: Array.from({ length: 501 }, (_, index) => uuid(index)),
      }).success,
    ).toBe(false);
  });

  it("rejects missing ids", () => {
    expect(folderReorderSchema.safeParse({ type: "leads" }).success).toBe(false);
  });
});

describe("listReorderSchema", () => {
  it("accepts a folder id or null (unfiled)", () => {
    expect(
      listReorderSchema.safeParse({
        type: "leads",
        folder_id: FOLDER_ID,
        ids: [LIST_ID],
      }).success,
    ).toBe(true);
    expect(
      listReorderSchema.safeParse({
        type: "companies",
        folder_id: null,
        ids: [LIST_ID],
      }).success,
    ).toBe(true);
  });

  it("requires the folder_id key, even when it is null", () => {
    expect(
      listReorderSchema.safeParse({ type: "leads", ids: [LIST_ID] }).success,
    ).toBe(false);
  });

  it("rejects a malformed folder id", () => {
    expect(
      listReorderSchema.safeParse({
        type: "leads",
        folder_id: "nope",
        ids: [LIST_ID],
      }).success,
    ).toBe(false);
  });

  it("requires a known type and 1..500 unique ids", () => {
    expect(
      listReorderSchema.safeParse({
        type: "people",
        folder_id: null,
        ids: [LIST_ID],
      }).success,
    ).toBe(false);
    expect(
      listReorderSchema.safeParse({
        type: "leads",
        folder_id: null,
        ids: [],
      }).success,
    ).toBe(false);
    expect(
      listReorderSchema.safeParse({
        type: "leads",
        folder_id: null,
        ids: [LIST_ID, LIST_ID],
      }).success,
    ).toBe(false);
    expect(
      listReorderSchema.safeParse({
        type: "leads",
        folder_id: null,
        ids: Array.from({ length: 501 }, (_, index) => uuid(index)),
      }).success,
    ).toBe(false);
  });
});

describe("bulkActionSchema", () => {
  it("accepts a delete with one or more unique ids", () => {
    expect(
      bulkActionSchema.safeParse({ action: "delete", ids: [FOLDER_ID] }).success,
    ).toBe(true);
    expect(
      bulkActionSchema.safeParse({
        action: "delete",
        ids: [FOLDER_ID, LIST_ID],
      }).success,
    ).toBe(true);
  });

  it("accepts a list edit with adds, removes, or both", () => {
    expect(
      bulkActionSchema.safeParse({
        action: "set_lists",
        ids: [FOLDER_ID],
        add_list_ids: [LIST_ID],
      }).success,
    ).toBe(true);
    expect(
      bulkActionSchema.safeParse({
        action: "set_lists",
        ids: [FOLDER_ID],
        remove_list_ids: [LIST_ID],
      }).success,
    ).toBe(true);
    expect(
      bulkActionSchema.safeParse({
        action: "set_lists",
        ids: [FOLDER_ID],
        add_list_ids: [LIST_ID],
        remove_list_ids: [FOLDER_ID],
      }).success,
    ).toBe(true);
  });

  it("requires at least one list change", () => {
    expect(
      bulkActionSchema.safeParse({ action: "set_lists", ids: [FOLDER_ID] })
        .success,
    ).toBe(false);
    expect(
      bulkActionSchema.safeParse({
        action: "set_lists",
        ids: [FOLDER_ID],
        add_list_ids: [],
        remove_list_ids: [],
      }).success,
    ).toBe(false);
  });

  it("rejects a list that is both added and removed", () => {
    expect(
      bulkActionSchema.safeParse({
        action: "set_lists",
        ids: [FOLDER_ID],
        add_list_ids: [LIST_ID],
        remove_list_ids: [LIST_ID],
      }).success,
    ).toBe(false);
  });

  it("rejects duplicated or oversized list id arrays", () => {
    expect(
      bulkActionSchema.safeParse({
        action: "set_lists",
        ids: [FOLDER_ID],
        add_list_ids: [LIST_ID, LIST_ID],
      }).success,
    ).toBe(false);
    expect(
      bulkActionSchema.safeParse({
        action: "set_lists",
        ids: [FOLDER_ID],
        add_list_ids: Array.from({ length: 101 }, () => LIST_ID),
      }).success,
    ).toBe(false);
  });

  it("rejects an empty, oversized, or duplicated id list", () => {
    expect(
      bulkActionSchema.safeParse({ action: "delete", ids: [] }).success,
    ).toBe(false);
    expect(
      bulkActionSchema.safeParse({
        action: "delete",
        ids: Array.from({ length: 101 }, () => FOLDER_ID),
      }).success,
    ).toBe(false);
    expect(
      bulkActionSchema.safeParse({
        action: "delete",
        ids: [FOLDER_ID, FOLDER_ID],
      }).success,
    ).toBe(false);
    expect(
      bulkActionSchema.safeParse({ action: "delete", ids: ["nope"] }).success,
    ).toBe(false);
  });

  it("rejects an unknown action", () => {
    expect(
      bulkActionSchema.safeParse({ action: "archive", ids: [FOLDER_ID] })
        .success,
    ).toBe(false);
  });
});
