import { describe, expect, it } from "vitest";

import {
  TEMPLATE_ATTRIBUTES,
  deriveNameParts,
  renderTemplate,
  renderTemplateText,
  resolveAttributes,
  scanTemplateTokens,
} from "./render";
import type { TemplateAttribute, TemplateSampleLead } from "./types";

const FULL_LEAD: TemplateSampleLead = {
  full_name: "Jordan Ellis",
  first_name: "Jordan",
  last_name: "Ellis",
  company: "Northwind Labs",
  job_title: "Head of Partnerships",
  website: "northwindlabs.com",
};

function attributes(lead: TemplateSampleLead): Record<TemplateAttribute, string> {
  return resolveAttributes(lead);
}

describe("TEMPLATE_ATTRIBUTES", () => {
  it("lists exactly the six supported attributes", () => {
    expect(TEMPLATE_ATTRIBUTES.map((attribute) => attribute.key)).toEqual([
      "first_name",
      "last_name",
      "full_name",
      "company",
      "job_title",
      "website",
    ]);
    expect(TEMPLATE_ATTRIBUTES.map((attribute) => attribute.label)).toEqual([
      "First name",
      "Last name",
      "Full name",
      "Company",
      "Job title",
      "Website",
    ]);
  });
});

describe("resolveAttributes", () => {
  it("resolves all six attributes from a complete lead", () => {
    expect(attributes(FULL_LEAD)).toEqual({
      first_name: "Jordan",
      last_name: "Ellis",
      full_name: "Jordan Ellis",
      company: "Northwind Labs",
      job_title: "Head of Partnerships",
      website: "northwindlabs.com",
    });
  });

  it("derives first and last name from a multi-word full name", () => {
    expect(deriveNameParts("Mary Jane Watson")).toEqual({
      first: "Mary",
      last: "Jane Watson",
    });
    expect(attributes({ full_name: "Mary Jane Watson" })).toMatchObject({
      first_name: "Mary",
      last_name: "Jane Watson",
      full_name: "Mary Jane Watson",
    });
  });

  it("gives an empty last name for a single-token full name", () => {
    expect(attributes({ full_name: "Prince" })).toMatchObject({
      first_name: "Prince",
      last_name: "",
      full_name: "Prince",
    });
  });

  it("prefers explicit name parts over derivation", () => {
    expect(
      attributes({
        full_name: "Jonathan Smith",
        first_name: "Jack",
        last_name: "Smith",
      }),
    ).toMatchObject({ first_name: "Jack", last_name: "Smith" });
  });

  it("builds a full name from explicit parts when it is absent", () => {
    expect(attributes({ first_name: "Jack", last_name: "Smith" })).toMatchObject(
      { full_name: "Jack Smith" },
    );
  });

  it("trims values and treats whitespace-only values as empty", () => {
    const resolved = attributes({
      full_name: "  Jordan Ellis  ",
      company: "   ",
      website: "  northwindlabs.com ",
    });
    expect(resolved.first_name).toBe("Jordan");
    expect(resolved.company).toBe("");
    expect(resolved.website).toBe("northwindlabs.com");
  });
});

describe("renderTemplateText", () => {
  it("substitutes attribute values", () => {
    const result = renderTemplateText(
      "Hi {{first_name}}, welcome to {{company}}.",
      attributes(FULL_LEAD),
      "body",
    );
    expect(result.text).toBe("Hi Jordan, welcome to Northwind Labs.");
    expect(result.unresolved).toEqual([]);
  });

  it("uses the fallback when the value is empty", () => {
    const result = renderTemplateText(
      "Hi {{first_name|there}},",
      attributes({}),
      "body",
    );
    expect(result.text).toBe("Hi there,");
    expect(result.unresolved).toEqual([]);
  });

  it("flags a missing value that has no fallback", () => {
    const result = renderTemplateText(
      "Hi {{first_name}},",
      attributes({}),
      "body",
    );
    expect(result.text).toBe("Hi ,");
    expect(result.unresolved).toEqual([
      {
        field: "body",
        attribute: "first_name",
        token: "{{first_name}}",
        reason: "missing_value",
        count: 1,
      },
    ]);
  });

  it("treats a whitespace-only value as empty", () => {
    const result = renderTemplateText(
      "{{website}}",
      attributes({ website: "   " }),
      "body",
    );
    expect(result.text).toBe("");
    expect(result.unresolved[0]?.reason).toBe("missing_value");
  });

  it("keeps everything after the first pipe as the fallback (nested pipes)", () => {
    const result = renderTemplateText(
      "{{first_name|there|friend}}",
      attributes({}),
      "body",
    );
    expect(result.text).toBe("there|friend");
    expect(result.unresolved).toEqual([]);
  });

  it("treats an empty fallback as no fallback", () => {
    const result = renderTemplateText(
      "{{first_name|}}",
      attributes({}),
      "body",
    );
    expect(result.text).toBe("");
    expect(result.unresolved).toEqual([
      {
        field: "body",
        attribute: "first_name",
        token: "{{first_name|}}",
        reason: "missing_value",
        count: 1,
      },
    ]);
  });

  it("never emits a raw token when the fallback contains braces", () => {
    const result = renderTemplateText(
      "{{first_name|{{last_name}}}}",
      attributes({}),
      "body",
    );
    expect(result.text).not.toContain("{{");
    expect(result.unresolved).toEqual([
      {
        field: "body",
        attribute: "first_name",
        token: "{{first_name|{{last_name}}",
        reason: "missing_value",
        count: 1,
      },
    ]);
  });

  it("drops an unknown attribute and flags it", () => {
    const result = renderTemplateText(
      "Hi {{nickname}},",
      attributes(FULL_LEAD),
      "body",
    );
    expect(result.text).toBe("Hi ,");
    expect(result.unresolved).toEqual([
      {
        field: "body",
        attribute: "nickname",
        token: "{{nickname}}",
        reason: "unknown_attribute",
        count: 1,
      },
    ]);
  });

  it("renders a fallback for an unknown attribute but still flags it", () => {
    const result = renderTemplateText(
      "Hi {{nickname|there}},",
      attributes(FULL_LEAD),
      "body",
    );
    expect(result.text).toBe("Hi there,");
    expect(result.unresolved[0]).toMatchObject({
      attribute: "nickname",
      reason: "unknown_attribute",
    });
  });

  it("trims attribute names and matches them case-insensitively", () => {
    const result = renderTemplateText(
      "{{ First_Name }} {{first name}}",
      attributes(FULL_LEAD),
      "body",
    );
    expect(result.text).toBe("Jordan ");
    expect(result.unresolved).toEqual([
      {
        field: "body",
        attribute: "first name",
        token: "{{first name}}",
        reason: "unknown_attribute",
        count: 1,
      },
    ]);
  });

  it("leaves an unclosed token and a stray close as literal text", () => {
    expect(
      renderTemplateText("Hi {{first_name", attributes(FULL_LEAD), "body").text,
    ).toBe("Hi {{first_name");
    expect(
      renderTemplateText("Hello }} world", attributes(FULL_LEAD), "body").text,
    ).toBe("Hello }} world");
  });

  it("treats triple braces as an unknown attribute plus a literal brace", () => {
    const result = renderTemplateText(
      "{{{first_name}}}",
      attributes(FULL_LEAD),
      "body",
    );
    expect(result.text).toBe("}");
    expect(result.unresolved).toEqual([
      {
        field: "body",
        attribute: "{first_name",
        token: "{{{first_name}}",
        reason: "unknown_attribute",
        count: 1,
      },
    ]);
  });

  it("leaves text with no tokens unchanged", () => {
    expect(renderTemplateText("Plain text.", attributes(FULL_LEAD), "body")).toEqual(
      { text: "Plain text.", unresolved: [] },
    );
  });

  it("aggregates repeated tokens and reports subject before body", () => {
    const result = renderTemplate({
      subject: "{{company}} {{company}}",
      body: "{{website}} then {{nickname}} then {{website}}",
      lead: {},
    });

    expect(result.subject).toBe(" ");
    expect(result.body).toBe(" then  then ");
    expect(result.unresolved).toEqual([
      {
        field: "subject",
        attribute: "company",
        token: "{{company}}",
        reason: "missing_value",
        count: 2,
      },
      {
        field: "body",
        attribute: "website",
        token: "{{website}}",
        reason: "missing_value",
        count: 2,
      },
      {
        field: "body",
        attribute: "nickname",
        token: "{{nickname}}",
        reason: "unknown_attribute",
        count: 1,
      },
    ]);
  });
});

describe("renderTemplate", () => {
  it("renders subject and body independently and combines their flags", () => {
    const result = renderTemplate({
      subject: "Quick question, {{first_name|there}}",
      body: "Hi {{full_name}},\n\n{{job_title}} at {{company}}.",
      lead: FULL_LEAD,
    });

    expect(result.subject).toBe("Quick question, Jordan");
    expect(result.body).toBe(
      "Hi Jordan Ellis,\n\nHead of Partnerships at Northwind Labs.",
    );
    expect(result.unresolved).toEqual([]);
  });
});

describe("scanTemplateTokens", () => {
  it("returns tokens in order with their fallbacks intact", () => {
    expect(
      scanTemplateTokens(
        "Hi {{first_name|there}}, {{company}} — {{a|b|c}}",
      ),
    ).toEqual(["{{first_name|there}}", "{{company}}", "{{a|b|c}}"]);
  });

  it("treats an unclosed {{ as literal text and ignores a stray }}", () => {
    expect(scanTemplateTokens("Hello {{first_name done")).toEqual([]);
    expect(scanTemplateTokens("Hello }} then {{company}}")).toEqual([
      "{{company}}",
    ]);
  });

  it("returns an empty list when there are no tokens", () => {
    expect(scanTemplateTokens("Plain text")).toEqual([]);
    expect(scanTemplateTokens("")).toEqual([]);
  });
});
