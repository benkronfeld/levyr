import { describe, expect, it } from "vitest";

import {
  compareByPosition,
  flattenLists,
  folderNameForList,
  groupListTree,
  listGroups,
  resolveSelectedList,
} from "./tree";
import type { AudienceList, Folder } from "./types";

function folder(
  id: string,
  name: string,
  position: number | null = null,
): Folder {
  return { id, name, type: "leads", color: null, position };
}

function list(
  id: string,
  name: string,
  folderId: string | null,
  position: number | null = null,
): AudienceList {
  return { id, name, type: "leads", folder_id: folderId, position };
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

describe("compareByPosition", () => {
  it("sorts numeric positions ascending with nulls last", () => {
    const items = [
      { name: "none", position: null },
      { name: "second", position: 1 },
      { name: "first", position: 0 },
      { name: "ten", position: 10 },
    ];

    expect(items.sort(compareByPosition).map((item) => item.name)).toEqual([
      "first",
      "second",
      "ten",
      "none",
    ]);
  });

  it("falls back to name order for equal or missing positions", () => {
    const items = [
      { name: "Zulu", position: 0 },
      { name: "apple", position: 0 },
      { name: "Bravo", position: null },
      { name: "alpha", position: null },
    ];

    expect(items.sort(compareByPosition).map((item) => item.name)).toEqual([
      "apple",
      "Zulu",
      "alpha",
      "Bravo",
    ]);
  });

  it("treats an omitted position as null", () => {
    expect(compareByPosition({ name: "new" }, { name: "placed", position: 5 })).toBe(
      1,
    );
    expect(compareByPosition({ name: "placed", position: 5 }, { name: "new" })).toBe(
      -1,
    );
  });
});

describe("groupListTree position ordering", () => {
  it("orders folders by position with unpositioned folders last", () => {
    const tree = groupListTree(
      [
        folder("f-null-b", "bravo"),
        folder("f-one", "Yankee", 1),
        folder("f-null-a", "Alpha"),
        folder("f-zero", "zulu", 0),
      ],
      [],
    );

    expect(tree.folders.map((group) => group.folder.id)).toEqual([
      "f-zero",
      "f-one",
      "f-null-a",
      "f-null-b",
    ]);
  });

  it("orders filed lists by position, then name, with nulls last", () => {
    const tree = groupListTree(
      [fAlpha],
      [
        list("l-null-b", "Beta", fAlpha.id),
        list("l-one", "apple", fAlpha.id, 1),
        list("l-null-a", "alpha", fAlpha.id),
        list("l-zero", "Zebra", fAlpha.id, 0),
        list("l-tie", "Beta", fAlpha.id, 1),
      ],
    );

    expect(tree.folders[0].lists.map((entry) => entry.id)).toEqual([
      "l-zero",
      "l-one",
      "l-tie",
      "l-null-a",
      "l-null-b",
    ]);
  });

  it("orders unfiled lists by position, then name, with nulls last", () => {
    const tree = groupListTree(
      [],
      [
        list("l-null", "Any", null),
        list("l-one", "Bravo", null, 1),
        list("l-zero", "Zulu", null, 0),
      ],
    );

    expect(tree.unfiled.map((entry) => entry.id)).toEqual([
      "l-zero",
      "l-one",
      "l-null",
    ]);
  });
});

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
