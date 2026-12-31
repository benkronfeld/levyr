import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  source: vi.fn(),
  write: vi.fn(),
  info: vi.fn(),
  remove: vi.fn(),
  upsert: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({
  supabaseAdmin: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: db.source }) }),
      upsert: (row: unknown) => {
        db.upsert(row);
        return { select: () => ({ single: db.write }) };
      },
    }),
    storage: { from: () => ({ info: db.info, remove: db.remove }) },
  }),
}));

import { getPhotoSource, removePhoto, savePhoto } from "./profile-photo";

const input = {
  path: "new.jpg",
  crop: { x: 0.5, y: 0.5, scale: 1 },
  photo: "data:image/jpeg;base64,AA==",
};
const recorded = (path: string | null) => ({
  data: { photo_original_path: path, photo_crop: null },
  error: null,
});
const missingColumn = { data: null, error: { code: "42703", message: "x" } };

beforeEach(() => {
  vi.resetAllMocks();
  db.source.mockResolvedValue(recorded("old.png"));
  db.write.mockResolvedValue({ data: {}, error: null });
  db.info.mockResolvedValue({
    data: { size: 10, contentType: "image/jpeg" },
    error: null,
  });
});

describe("savePhoto", () => {
  it("deletes the previous original once the new one is recorded", async () => {
    await savePhoto(input);
    expect(db.remove.mock.calls).toEqual([[["old.png"]]]);
  });

  it("removes the new upload when the write fails", async () => {
    db.write.mockResolvedValue({ data: null, error: { message: "x" } });
    await expect(savePhoto(input)).rejects.toThrow();
    expect(db.remove.mock.calls).toEqual([[["new.jpg"]]]);
  });

  it("refuses a file of the wrong type or size", async () => {
    for (const data of [
      { size: 10, contentType: "image/gif" },
      { size: 11 * 1024 * 1024, contentType: "image/png" },
    ]) {
      db.info.mockResolvedValue({ data, error: null });
      expect(await savePhoto(input)).toBeNull();
    }
    expect(db.upsert).not.toHaveBeenCalled();
  });

  it("never removes the recorded original on a retry", async () => {
    db.source.mockResolvedValue(recorded("new.jpg"));
    await savePhoto(input);
    db.write.mockResolvedValue({ data: null, error: { message: "x" } });
    await expect(savePhoto(input)).rejects.toThrow();
    expect(db.remove).not.toHaveBeenCalled();
  });
});

describe("before the migration", () => {
  it("reports not ready and still removes the photo", async () => {
    db.source.mockResolvedValue(missingColumn);
    expect(await getPhotoSource()).toEqual({
      ready: false,
      hasOriginal: false,
    });
    await removePhoto();
    expect(db.upsert.mock.calls[0][0]).not.toHaveProperty("photo_crop");
  });

  it("does not throw when the read fails", async () => {
    db.source.mockRejectedValue(new Error("offline"));
    expect((await getPhotoSource()).ready).toBe(false);
  });
});
