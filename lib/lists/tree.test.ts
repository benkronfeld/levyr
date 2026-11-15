import { describe, expect, it } from "vitest";

import {
  flattenLists,
  folderNameForList,
  groupListTree,
  listGroups,
  resolveSelectedList,
} from "./tree";
import type { AudienceList, Folder } from "./types";

function folder(id: string, name: string): Folder {
  return { id, name, type: "leads", color: null };
}

function list(id: string, name: string, folderId: string | null): AudienceList {
  return { id, name, type: "leads", folder_id: folderId };
}

const fAlpha = folder("f-alpha", "alpha");
const fMike = folder("f-mike", "Mike");
const fZulu = folder("f-zulu", "Zulu");

const lApple = list("l-apple", "apple", fAlpha.id);
const lZebra = list("l-zebra", "Zebra", fAlpha.id);
const lOnly = list("l-only", "Only", fMike.id);
const lBeta = list("l-beta", "Beta", fZulu.id);
const lUnfiledA = list("l-unfiled-a", "unfiled a", null);
const lUnfiledB = list("l-unfiled-b", "unfiled B", null);
const lUnknownFolder = list("l-orphan", "orphan", "missing-folder");

describe("folderNameForList", () => {
  const tree = groupListTree(
    [fAlpha, fMike],
    [lApple, lUnfiledA, lUnknownFolder],
  );

  it("returns the folder name for a filed list", () => {
    expect(folderNameForList(tree, lApple)).toBe("alpha");
  });

  it("returns null for an unfiled list", () => {
    expect(folderNameForList(tree, lUnfiledA)).toBeNull();
  });

  it("returns null when the folder is missing", () => {
    expect(folderNameForList(tree, lUnknownFolder)).toBeNull();
  });
});

describe("groupListTree", () => {
  it("sorts folders and lists by name with unfiled last", () => {
    const tree = groupListTree(
      [fZulu, fAlpha, fMike],
      [lZebra, lUnfiledB, lBeta, lUnfiledA, lApple, lOnly],
    );

    expect(tree.folders.map((group) => group.folder.name)).toEqual([
      "alpha",
      "Mike",
      "Zulu",
    ]);
    expect(tree.folders[0].lists.map((entry) => entry.name)).toEqual([
      "apple",
      "Zebra",
    ]);
    expect(tree.folders[1].lists.map((entry) => entry.name)).toEqual(["Only"]);
    expect(tree.folders[2].lists.map((entry) => entry.name)).toEqual(["Beta"]);
    expect(tree.unfiled.map((entry) => entry.name)).toEqual([
      "unfiled a",
      "unfiled B",
    ]);
  });

  it("keeps empty folders in the tree", () => {
    const empty = folder("f-empty", "Empty");
    const tree = groupListTree([empty], []);

    expect(tree.folders).toEqual([{ folder: empty, lists: [] }]);
    expect(tree.unfiled).toEqual([]);
  });

  it("treats lists with an unknown folder id as unfiled", () => {
    const tree = groupListTree([fAlpha], [lUnknownFolder, lUnfiledA]);

    expect(tree.folders[0].lists).toEqual([]);
    expect(tree.unfiled.map((entry) => entry.id)).toEqual([
      "l-orphan",
      "l-unfiled-a",
    ]);
  });

  it("does not mutate the inputs", () => {
    const folders = [fZulu, fAlpha];
    const lists = [lZebra, lApple, lUnfiledB];

    groupListTree(folders, lists);

    expect(folders.map((entry) => entry.name)).toEqual(["Zulu", "alpha"]);
    expect(lists.map((entry) => entry.name)).toEqual([
      "Zebra",
      "apple",
      "unfiled B",
    ]);
  });
});

describe("listGroups", () => {
  it("returns non-empty folders, then unfiled lists", () => {
    const empty = folder("f-empty", "Empty");
    const tree = groupListTree(
      [fZulu, empty, fAlpha],
      [lZebra, lUnfiledB, lBeta, lApple, lUnfiledA],
    );

    const groups = listGroups(tree);

    expect(groups.map((group) => group.label)).toEqual([
      "alpha",
      "Zulu",
      "Unfiled",
    ]);
    expect(groups[0].lists.map((entry) => entry.name)).toEqual([
      "apple",
      "Zebra",
    ]);
    expect(groups[2].lists.map((entry) => entry.name)).toEqual([
      "unfiled a",
      "unfiled B",
    ]);
  });

  it("omits unfiled when there is nothing unfiled", () => {
    const groups = listGroups(groupListTree([fAlpha], [lApple]));

    expect(groups.map((group) => group.label)).toEqual(["alpha"]);
  });

  it("returns an empty array for an empty tree", () => {
    expect(listGroups(groupListTree([], []))).toEqual([]);
  });
});

describe("flattenLists", () => {
  it("returns folder lists in tree order, then unfiled lists", () => {
    const tree = groupListTree(
      [fZulu, fAlpha, fMike],
      [lZebra, lUnfiledB, lBeta, lUnfiledA, lApple, lOnly],
    );

    expect(flattenLists(tree).map((entry) => entry.id)).toEqual([
      "l-apple",
      "l-zebra",
      "l-only",
      "l-beta",
      "l-unfiled-a",
      "l-unfiled-b",
    ]);
  });

  it("returns an empty array for an empty tree", () => {
    expect(flattenLists(groupListTree([], []))).toEqual([]);
  });
});

describe("resolveSelectedList", () => {
  const tree = groupListTree(
    [fZulu, fAlpha, fMike],
    [lZebra, lBeta, lApple, lOnly, lUnfiledA],
  );

  it("returns the requested list when it exists", () => {
    expect(resolveSelectedList(tree, "l-only")?.id).toBe("l-only");
    expect(resolveSelectedList(tree, "l-unfiled-a")?.id).toBe("l-unfiled-a");
  });

  it("falls back to the first list in the tree", () => {
    expect(resolveSelectedList(tree, "missing")?.id).toBe("l-apple");
    expect(resolveSelectedList(tree, null)?.id).toBe("l-apple");
    expect(resolveSelectedList(tree, undefined)?.id).toBe("l-apple");
  });

  it("returns null when there are no lists", () => {
    expect(resolveSelectedList(groupListTree([fAlpha], []), "anything")).toBeNull();
    expect(resolveSelectedList(groupListTree([], []), null)).toBeNull();
  });
});
