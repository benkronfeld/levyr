import { describe, expect, it } from "vitest";

import { RenderError, renderEmail, type RenderEmailInput } from "./render";

const lead = {
  full_name: "Jane Doe",
  company: "Acme",
  job_title: "Engineer",
};

function renderError(input: RenderEmailInput): RenderError {
  try {
    renderEmail(input);
  } catch (error) {
    if (error instanceof RenderError) return error;
    throw error;
  }
  throw new Error("Expected renderEmail to throw a RenderError.");
}

describe("renderEmail precedence", () => {
  it("prefers non-empty overrides over the template", () => {
    const result = renderEmail({
      subject: "Hi {{first_name}}",
      bodyHtml: "<p>Template {{first_name}}</p>",
      subjectOverride: "Override {{first_name}}",
      bodyOverride: "<p>Custom {{first_name}}</p>",
      lead,
    });

    expect(result.subject).toBe("Override Jane");
    expect(result.html).toBe("<p>Custom Jane</p>");
  });

  it("falls back to the template when an override is blank", () => {
    const result = renderEmail({
      subject: "Hi {{first_name}}",
      bodyHtml: "<p>Template {{first_name}}</p>",
      subjectOverride: "   ",
      bodyOverride: "",
      lead,
    });

    expect(result.subject).toBe("Hi Jane");
    expect(result.html).toBe("<p>Template Jane</p>");
  });
});

describe("renderEmail attributes", () => {
  it("escapes only interpolated attribute values in HTML", () => {
    const result = renderEmail({
      subject: "Hi {{first_name}}",
      bodyHtml: "<p>{{company}}</p>",
      lead: { full_name: "Jane Doe", company: "A & B <Ltd>" },
    });

    expect(result.html).toBe("<p>A &amp; B &lt;Ltd&gt;</p>");
    expect(result.text).toBe("A & B <Ltd>");
  });

  it("leaves authored HTML and fallbacks untouched", () => {
    const result = renderEmail({
      subject: "Hi",
      bodyHtml: '<p class="x">{{website|n/a & <b>}}</p>',
      lead: { full_name: "Jane Doe" },
    });

    // The fallback contains no braces, so it is used verbatim (trusted).
    expect(result.html).toBe('<p class="x">n/a & <b></p>');
  });

  it("reports unresolved attributes without leaking raw tokens", () => {
    const result = renderEmail({
      subject: "Hi {{first_name}}",
      bodyHtml: "<p>{{unknown}} {{first_name}}</p>",
      lead,
    });

    expect(result.html).not.toContain("{{");
    expect(
      result.unresolved.some((entry) => entry.attribute === "unknown"),
    ).toBe(true);
  });
});

describe("renderEmail subject cleanup", () => {
  it("collapses CR/LF and whitespace and trims", () => {
    const result = renderEmail({
      subject: "Hi\n\nJane\r\nDoe   !",
      bodyHtml: "<p>Body</p>",
      lead,
    });

    expect(result.subject).toBe("Hi Jane Doe !");
  });

  it("caps the subject at 250 characters", () => {
    const result = renderEmail({
      subject: "x".repeat(300),
      bodyHtml: "<p>Body</p>",
      lead,
    });

    expect(result.subject).toHaveLength(250);
  });
});

describe("renderEmail pixel and text", () => {
  it("appends the tracking pixel last when a URL is supplied", () => {
    const pixelUrl = "https://app.example.com/api/t/o/abc123.png";
    const result = renderEmail({
      subject: "Hi",
      bodyHtml: "<p>Body</p>",
      lead,
      pixelUrl,
    });

    expect(result.html).toBe(
      `<p>Body</p><img src="${pixelUrl}" width="1" height="1" alt="" style="display:none" />`,
    );
    expect(result.text).toBe("Body");
  });

  it("omits the pixel when no URL is supplied", () => {
    const result = renderEmail({
      subject: "Hi",
      bodyHtml: "<p>Body</p>",
      lead,
    });

    expect(result.html).toBe("<p>Body</p>");
    expect(result.html).not.toContain("<img");
  });

  it("derives plain text from the rendered HTML, keeping paragraph breaks", () => {
    const result = renderEmail({
      subject: "Hi",
      bodyHtml: "<p>Hello <strong>{{first_name}}</strong></p><p>See you soon.</p>",
      lead,
    });

    expect(result.text).toBe("Hello *Jane*\n\nSee you soon.");
  });

  it("leaves the HTML a bare fragment for the preview editors", () => {
    const result = renderEmail({
      subject: "Hi",
      bodyHtml: "<p>Hello</p>",
      lead,
    });

    expect(result.html).toBe("<p>Hello</p>");
  });
});

describe("renderEmail signature", () => {
  it("appends the signature before the pixel", () => {
    const pixelUrl = "https://app.example.com/api/t/o/abc123.png";
    const result = renderEmail({
      subject: "Hi",
      bodyHtml: "<p>Body</p>",
      lead,
      signatureHtml: "<p>Ben<br>Gatherer</p>",
      pixelUrl,
    });

    expect(result.html).toContain(
      '<p>Body</p><div><br></div><div dir="ltr" class="gmail_signature" data-smartmail="gmail_signature"><p>Ben<br>Gatherer</p></div>',
    );
    expect(result.html.indexOf("Ben")).toBeLessThan(result.html.indexOf("<img"));
    expect(result.text).toContain("Ben");
  });

  it("adds nothing when the signature is empty", () => {
    const result = renderEmail({
      subject: "Hi",
      bodyHtml: "<p>Body</p>",
      lead,
      signatureHtml: "<p></p>",
    });

    expect(result.html).toBe("<p>Body</p>");
    expect(result.text).toBe("Body");
  });
});

describe("renderEmail errors", () => {
  it("rejects a step with no template and no override", () => {
    const error = renderError({
      subject: null,
      bodyHtml: null,
      lead,
    });
    expect(error.code).toBe("missing_content");
  });

  it("rejects a blank subject", () => {
    const error = renderError({
      subject: "{{first_name}}",
      bodyHtml: "<p>Body</p>",
      lead: { full_name: "" },
    });
    expect(error.code).toBe("empty_subject");
  });

  it("rejects a blank body", () => {
    const error = renderError({
      subject: "Hi",
      bodyHtml: "<p></p>",
      lead,
    });
    expect(error.code).toBe("empty_body");
  });
});
