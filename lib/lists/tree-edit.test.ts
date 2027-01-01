import { describe, expect, it } from "vitest";

import {
  containerListIds,
  UNFILED_CONTAINER,
  withFolderOrder,
  withListMove,
  withListOrder,
  withoutUnsaved,
} from "./tree-edit";
import type { AudienceList, Folder, ListTree } from "./types";

function folder(id: string, name: string): Folder {
  return { id, name, type: "leads", color: null, position: null };
}

function list(id: string, name: string, folderId: string | null): AudienceList {
  return { id, name, type: "leads", folder_id: folderId, position: null };
}

const alpha = folder("f-alpha", "Alpha");
const beta = folder("f-beta", "Beta");

const listA = list("l-a", "A", alpha.id);
const listB = list("l-b", "B", alpha.id);
const listC = list("l-c", "C", beta.id);
const listUnfiled = list("l-u", "U", null);

const tree: ListTree = {
  folders: [
    { folder: alpha, lists: [listA, listB] },
    { folder: beta, lists: [listC] },
  ],
  unfiled: [listUnfiled],
};

describe("containerListIds", () => {
  it("returns the lists of a folder, unfiled, or an unknown container", () => {
    expect(containerListIds(tree, alpha.id)).toEqual(["l-a", "l-b"]);
    expect(containerListIds(tree, UNFILED_CONTAINER)).toEqual(["l-u"]);
    expect(containerListIds(tree, "missing")).toEqual([]);
  });
});

describe("withoutUnsaved", () => {
  it("hides a folder the tree holds before its save answers", () => {
    const next = withoutUnsaved(tree, "folder", new Set([alpha.id]));
    expect(next.folders.map((group) => group.folder.id)).toEqual([alpha.id]);
    expect(next.unfiled).toEqual([listUnfiled]);
  });

  it("hides a list the tree holds before its save answers", () => {
    const next = withoutUnsaved(tree, "list", new Set(["l-a", "l-b", "l-c"]));
    expect(next.unfiled).toEqual([]);
    expect(next.folders.map((group) => group.lists)).toEqual([
      [listA, listB],
      [listC],
    ]);
  });
});

describe("withFolderOrder", () => {
  it("reorders folders when the ids are the complete set", () => {
    expect(withFolderOrder(tree, [beta.id, alpha.id]).folders.map(
      (group) => group.folder.id,
    )).toEqual([beta.id, alpha.id]);
  });

  it("leaves the tree unchanged for a partial set", () => {
    expect(withFolderOrder(tree, [beta.id])).toBe(tree);
    expect(withFolderOrder(tree, [beta.id, "missing"])).toBe(tree);
  });
});

describe("withListOrder", () => {
  it("reorders one container without touching the others", () => {
    const next = withListOrder(tree, alpha.id, ["l-b", "l-a"]);
    expect(next.folders[0]?.lists.map((entry) => entry.id)).toEqual([
      "l-b",
      "l-a",
    ]);
    expect(next.folders[1]?.lists).toEqual([listC]);
    expect(next.unfiled).toEqual([listUnfiled]);
  });

  it("leaves the tree unchanged for a mismatch", () => {
    expect(withListOrder(tree, alpha.id, ["l-a"])).toBe(tree);
    expect(withListOrder(tree, alpha.id, ["l-a", "l-u"])).toBe(tree);
  });
});

describe("withListMove", () => {
  it("moves a list between folders and drops it from the source", () => {
    const next = withListMove(tree, "l-a", alpha.id, beta.id, [
      "l-c",
      "l-a",
    ]);

    expect(next.folders[0]?.lists.map((entry) => entry.id)).toEqual(["l-b"]);
    expect(next.folders[1]?.lists.map((entry) => entry.id)).toEqual([
      "l-c",
      "l-a",
    ]);
    expect(next.folders[1]?.lists[1]?.folder_id).toBe(beta.id);
  });

  it("moves a list from a folder to unfiled", () => {
    const next = withListMove(tree, "l-b", alpha.id, UNFILED_CONTAINER, [
      "l-u",
      "l-b",
    ]);

    expect(next.folders[0]?.lists.map((entry) => entry.id)).toEqual(["l-a"]);
    expect(next.unfiled.map((entry) => entry.id)).toEqual(["l-u", "l-b"]);
    expect(next.unfiled[1]?.folder_id).toBeNull();
  });

  it("moves an unfiled list into a folder", () => {
    const next = withListMove(tree, "l-u", UNFILED_CONTAINER, alpha.id, [
      "l-u",
      "l-a",
      "l-b",
    ]);

    expect(next.unfiled).toEqual([]);
    expect(next.folders[0]?.lists.map((entry) => entry.id)).toEqual([
      "l-u",
      "l-a",
      "l-b",
    ]);
    expect(next.folders[0]?.lists[0]?.folder_id).toBe(alpha.id);
  });

  it("reorders within one container", () => {
    const next = withListMove(tree, "l-b", alpha.id, alpha.id, ["l-b", "l-a"]);
    expect(next.folders[0]?.lists.map((entry) => entry.id)).toEqual([
      "l-b",
      "l-a",
    ]);
  });

  it("leaves the tree unchanged for an unknown container or bad target set", () => {
    expect(
      withListMove(tree, "l-a", alpha.id, "missing", ["l-a"]),
    ).toBe(tree);
    expect(
      withListMove(tree, "l-a", alpha.id, beta.id, ["l-c"]),
    ).toBe(tree);
    expect(
      withListMove(tree, "missing", alpha.id, beta.id, ["l-c"]),
    ).toBe(tree);
  });
});
