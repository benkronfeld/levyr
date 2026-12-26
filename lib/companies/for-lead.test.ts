import { describe, expect, it } from "vitest";

import { findCompanyByName, unsavedCompany } from "./for-lead";

describe("findCompanyByName", () => {
  const acme = unsavedCompany("Acme, Inc.", null);

  it("matches by normalized name", () => {
    expect(findCompanyByName([acme], "acme")).toBe(acme);
    expect(findCompanyByName([acme], "Other")).toBeNull();
    expect(findCompanyByName([acme], " ")).toBeNull();
  });
});

describe("unsavedCompany", () => {
  it("guesses a website only from a work address", () => {
    expect(unsavedCompany("Acme", "a@acme.com").website).toBe(
      "https://acme.com",
    );
    expect(unsavedCompany("Acme", "a@gmail.com").website).toBeNull();
    expect(unsavedCompany("Acme", "a@lehigh.edu").website).toBeNull();
    expect(unsavedCompany("Acme", null).website).toBeNull();
  });
});
