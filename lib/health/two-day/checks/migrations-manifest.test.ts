import { readdirSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { MIGRATION_VERSIONS } from "./migrations-manifest";

describe("MIGRATION_VERSIONS", () => {
  it("lists exactly the files in supabase/migrations", () => {
    const versions = readdirSync(join(process.cwd(), "supabase", "migrations"))
      .filter((name) => name.endsWith(".sql"))
      .map((name) => name.split("_")[0])
      .sort();
    expect(MIGRATION_VERSIONS).toEqual(versions);
  });
});
