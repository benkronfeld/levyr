import { afterEach, describe, expect, it, vi } from "vitest";

import {
  avatarMetadata,
  fetchGooglePicture,
  safeAvatarUrl,
  storedAvatarUrl,
} from "./google-avatar";

const PHOTO = "https://lh3.googleusercontent.com/a/photo=s96-c";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("safeAvatarUrl", () => {
  it("accepts https googleusercontent.com URLs only", () => {
    expect(safeAvatarUrl(PHOTO)).toBe(PHOTO);
    expect(safeAvatarUrl("http://lh3.googleusercontent.com/a")).toBeNull();
    expect(safeAvatarUrl("https://evilgoogleusercontent.com/a")).toBeNull();
    expect(safeAvatarUrl("https://googleusercontent.com.evil.test/a")).toBeNull();
    expect(safeAvatarUrl("not a url")).toBeNull();
    expect(safeAvatarUrl(undefined)).toBeNull();
  });
});

describe("storedAvatarUrl", () => {
  it("returns the photo only for the email it was saved for", () => {
    const metadata = avatarMetadata(PHOTO, "Ben@Example.com");

    expect(storedAvatarUrl(metadata, "ben@example.com")).toBe(PHOTO);
    expect(storedAvatarUrl(metadata, "other@example.com")).toBeNull();
    expect(storedAvatarUrl({}, "ben@example.com")).toBeNull();
    expect(storedAvatarUrl(undefined, "ben@example.com")).toBeNull();
  });
});

describe("fetchGooglePicture", () => {
  it("returns the picture from userinfo", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ picture: PHOTO }))),
    );

    await expect(fetchGooglePicture("token")).resolves.toBe(PHOTO);
  });

  it("returns null on a refused or failed request", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 401 })));
    await expect(fetchGooglePicture("token")).resolves.toBeNull();

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    await expect(fetchGooglePicture("token")).resolves.toBeNull();
  });
});
