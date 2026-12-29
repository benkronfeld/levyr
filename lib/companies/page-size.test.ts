import { describe, expect, it } from "vitest";

import { readPageSize } from "./linkedin-size";

const result = (slug: string, size: string) => ({
  url: `https://www.linkedin.com/company/${slug}`,
  title: "Topia",
  content: `Company size: ${size} employees`,
  score: 1,
});

describe("readPageSize", () => {
  it("reads only the exact page among namesakes", () => {
    const results = [
      result("topia", "1-10"),
      result("topia-io", "11-50"),
      result("topiaofficial", "51-200"),
    ];
    expect(
      readPageSize(results, "https://www.linkedin.com/company/topia-io"),
    ).toBe("11-50");
    expect(
      readPageSize(results, "https://www.linkedin.com/company/other"),
    ).toBeNull();
  });
});
