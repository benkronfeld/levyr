import { readdirSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

/** Every signed-in page, relative to the project root. */
const pages = readdirSync("app/(app)", { recursive: true, encoding: "utf8" })
  .map((path) => path.replaceAll("\\", "/"))
  .filter((path) => path.endsWith("page.tsx"));

describe("signed-in pages in the demo", () => {
  it("finds the pages", () => {
    expect(pages).toContain("dashboard/page.tsx");
  });

  // Without this branch a new page would ask the demo visitor to sign in.
  it.each(pages)("%s has a demo branch", (page) => {
    expect(readFileSync(`app/(app)/${page}`, "utf8")).toContain("isDemo()");
  });
});
