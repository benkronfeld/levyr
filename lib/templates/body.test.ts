import { describe, expect, it } from "vitest";

import { hasTemplateBodyContent, templateBodyText } from "./body";

describe("templateBodyText", () => {
  it("strips tags and collapses whitespace", () => {
    expect(
      templateBodyText("<p>Hi <strong>{{first_name}}</strong>,</p><p>Bye</p>"),
    ).toBe("Hi {{first_name}}, Bye");
  });

  it("decodes the common entities the editor emits", () => {
    expect(templateBodyText("<p>Tom &amp; Jerry&nbsp;co.</p>")).toBe(
      "Tom & Jerry co.",
    );
  });
});

describe("hasTemplateBodyContent", () => {
  it("is false for the empty editor document", () => {
    expect(hasTemplateBodyContent("<p></p>")).toBe(false);
    expect(hasTemplateBodyContent("<p>   </p><p>&nbsp;</p>")).toBe(false);
    expect(hasTemplateBodyContent("")).toBe(false);
  });

  it("is true for visible text or an image", () => {
    expect(hasTemplateBodyContent("<p>Hello</p>")).toBe(true);
    expect(
      hasTemplateBodyContent('<p><img src="https://example.com/a.png"></p>'),
    ).toBe(true);
  });
});
