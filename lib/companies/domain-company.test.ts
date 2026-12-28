import { describe, expect, it } from "vitest";

import { domainCompanyName, isSameEmployer } from "./domain-company";

const domain = "nardelloandco.com";

describe("domainCompanyName", () => {
  it("takes the record of the domain over any stated employer", () => {
    expect(
      domainCompanyName(domain, {
        record: "Nardello & Co.",
        stated: ["Old Employer"],
      }),
    ).toBe("Nardello & Co.");
  });

  it("never takes a former employer", () => {
    expect(domainCompanyName(domain, { stated: ["Old Employer"] })).toBe(
      "Nardelloandco",
    );
    expect(
      domainCompanyName(domain, { stated: ["Old Employer", "Nardello & Co."] }),
    ).toBe("Nardello & Co.");
  });
});

describe("isSameEmployer", () => {
  it("tells a former employer from this one", () => {
    expect(isSameEmployer(domain, "Nardello & Co.", "Old Employer")).toBe(false);
    expect(isSameEmployer(domain, "Nardello & Co.", "Nardello and Co")).toBe(
      true,
    );
    expect(isSameEmployer(domain, "Nardello & Co.", null)).toBe(true);
  });
});
