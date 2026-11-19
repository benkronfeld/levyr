import { describe, expect, it } from "vitest";

import {
  buildFolderPickerOptions,
  findFolderByExactName,
  mergePickerFolders,
} from "./folder-picker";
import type { Folder } from "./types";

function folder(id: string, name: string): Folder {
  return { id, name, type: "leads", color: null, position: null };
}

const fWork = folder("f-work", "Work");
const fClients = folder("f-clients", "Clients");
const fZulu = folder("f-zulu", "Zulu");

function names(options: ReturnType<typeof buildFolderPickerOptions>): string[] {
  return options.map((option) => {
    if (option.kind === "none") return "none";
    if (option.kind === "folder") return option.folder.name;
    return `create:${option.name}`;
  });
}

describe("mergePickerFolders", () => {
  it("appends created folders and sorts case-insensitively", () => {
    const created = folder("f-apple", "apple");

    const merged = mergePickerFolders([fZulu, fWork], [created]);

    expect(merged.map((entry) => entry.id)).toEqual([
      "f-apple",
      "f-work",
      "f-zulu",
    ]);
  });

  it("dedupes by id, keeping the server folder", () => {
    const staleCopy = folder("f-work", "Work (stale)");

    const merged = mergePickerFolders([fWork], [staleCopy]);

    expect(merged).toEqual([fWork]);
  });

  it("does not mutate its inputs", () => {
    const folders = [fZulu, fWork];
    const created = [fClients];

    mergePickerFolders(folders, created);

    expect(folders.map((entry) => entry.name)).toEqual(["Zulu", "Work"]);
    expect(created.map((entry) => entry.name)).toEqual(["Clients"]);
  });
});

describe("buildFolderPickerOptions", () => {
  it("offers No folder plus every folder for an empty query", () => {
    expect(names(buildFolderPickerOptions([fWork, fClients], ""))).toEqual([
      "none",
      "Work",
      "Clients",
    ]);
  });

  it("filters by case-insensitive substring and offers to create", () => {
    expect(names(buildFolderPickerOptions([fWork, fClients], "OR"))).toEqual([
      "Work",
      "create:OR",
    ]);
  });

  it("omits the create row when an exact name already exists", () => {
    expect(names(buildFolderPickerOptions([fWork, fClients], "work"))).toEqual([
      "Work",
    ]);
  });

  it("trims the query and uses it as the new folder name", () => {
    expect(names(buildFolderPickerOptions([], "  Leads  "))).toEqual([
      "create:Leads",
    ]);
  });

  it("never offers No folder once the user is searching", () => {
    expect(names(buildFolderPickerOptions([fWork], "zzz"))).toEqual([
      "create:zzz",
    ]);
  });
});

describe("findFolderByExactName", () => {
  it("matches ignoring case and surrounding space", () => {
    expect(findFolderByExactName([fWork, fClients], "  work ")?.id).toBe(
      "f-work",
    );
  });

  it("returns undefined when only a partial name matches", () => {
    expect(findFolderByExactName([fWork], "wor")).toBeUndefined();
  });
});
