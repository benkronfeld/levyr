import { describe, expect, it } from "vitest";

import {
  folderCreateSchema,
  folderUpdateSchema,
  listCreateSchema,
  listMemberSchema,
  listQuerySchema,
  listTypeSchema,
  listUpdateSchema,
} from "./schema";

const FOLDER_ID = "33333333-3333-4333-8333-333333333333";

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
  it("requires a name and trims it", () => {
    expect(folderUpdateSchema.safeParse({}).success).toBe(false);

    const parsed = folderUpdateSchema.safeParse({ name: "  Renamed  " });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.name).toBe("Renamed");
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
