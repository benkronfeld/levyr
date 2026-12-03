import { describe, expect, it } from "vitest";

import { guardWritingSuggestion } from "./guard";
import type { WritingIssueCode } from "./types";

const SUBJECT = "Quick question, {{first_name|there}}";
const BODY =
  '<p>Hi {{first_name|there}},</p><p>I wanted to <strong>reach out</strong> about a quick chat. My calendar is here: <a href="https://example.com/call">book a time</a>.</p>';

function codes(
  input: { subject: string; body: string },
  suggestion: { subject: string; body: string },
): WritingIssueCode[] {
  return guardWritingSuggestion({ ...input, suggestion }).issues.map(
    (issue) => issue.code,
  );
}

describe("guardWritingSuggestion", () => {
  it("accepts a rewording that keeps markup and tokens", () => {
    const result = guardWritingSuggestion({
      subject: SUBJECT,
      body: BODY,
      suggestion: {
        subject: "Quick question, {{first_name|there}}",
        body: '<p>Hello {{first_name|there}},</p><p>I would like to <strong>reach out</strong> about a brief conversation. My calendar is here: <a href="https://example.com/call">book a time</a>.</p>',
      },
    });

    expect(result.issues).toEqual([]);
  });

  it("ignores attribute order and whitespace between tags", () => {
    expect(
      codes(
        { subject: "Hi", body: '<p class="x">Hi <strong>there</strong></p>' },
        {
          subject: "Hello",
          body: '<p  class="x" >Hello <strong>there</strong> </p>',
        },
      ),
    ).toEqual([]);
  });

  it("ignores a fenced code wrapper around the body", () => {
    expect(
      codes(
        { subject: "", body: "<p>Hi there.</p>" },
        { subject: "", body: "```html\n<p>Hello there.</p>\n```" },
      ),
    ).toEqual([]);
  });

  it("rejects reordered, added, removed, or renamed tags", () => {
    expect(
      codes(
        { subject: "", body: "<p><strong>Hi</strong></p>" },
        { subject: "", body: "<strong>Hi</strong><p></p>" },
      ),
    ).toContain("tag_mismatch");

    expect(
      codes(
        { subject: "", body: "<p>Hi</p>" },
        { subject: "", body: "<p><em>Hi</em></p>" },
      ),
    ).toContain("tag_mismatch");

    expect(
      codes(
        { subject: "", body: "<p><strong>Hi</strong></p>" },
        { subject: "", body: "<p><b>Hi</b></p>" },
      ),
    ).toContain("tag_mismatch");
  });

  it("rejects a changed link while allowing entity noise", () => {
    expect(
      codes(
        {
          subject: "",
          body: '<p>Hi <a href="https://example.com/a">there</a></p>',
        },
        {
          subject: "",
          body: '<p>Hello <a href="https://example.com/b">there</a></p>',
        },
      ),
    ).toContain("link_changed");

    expect(
      codes(
        {
          subject: "",
          body: '<p>Hi <a href="https://example.com/?a=1&amp;b=2">there</a></p>',
        },
        {
          subject: "",
          body: '<p>Hello <a href="https://example.com/?a=1&b=2">there</a></p>',
        },
      ),
    ).toEqual([]);
  });

  it("rejects a changed image source", () => {
    expect(
      codes(
        { subject: "", body: '<p>Hi</p><img src="https://example.com/a.png">' },
        { subject: "", body: '<p>Hello</p><img src="https://example.com/b.png">' },
      ),
    ).toContain("image_changed");
  });

  it("classifies missing, changed, added, and reordered tokens", () => {
    expect(
      codes(
        { subject: "", body: "<p>Hi {{first_name|there}}.</p>" },
        { subject: "", body: "<p>Hello.</p>" },
      ),
    ).toContain("token_missing");

    expect(
      codes(
        { subject: "", body: "<p>Hi {{first_name|there}}.</p>" },
        { subject: "", body: "<p>Hello {{first_name|friend}}.</p>" },
      ),
    ).toContain("token_changed");

    expect(
      codes(
        { subject: "", body: "<p>Hi.</p>" },
        { subject: "", body: "<p>Hello {{company}}.</p>" },
      ),
    ).toContain("token_added");

    expect(
      codes(
        { subject: "", body: "<p>{{first_name}} at {{company}}</p>" },
        { subject: "", body: "<p>{{company}} at {{first_name}}</p>" },
      ),
    ).toContain("token_changed");
  });

  it("never invents or drops a subject", () => {
    expect(
      codes(
        { subject: "", body: "<p>Hi.</p>" },
        { subject: "A new subject", body: "<p>Hello.</p>" },
      ),
    ).toContain("invented_subject");

    expect(
      codes(
        { subject: "Old subject", body: "<p>Hi.</p>" },
        { subject: "", body: "<p>Hello.</p>" },
      ),
    ).toContain("empty_subject");
  });

  it("rejects unsafe markup", () => {
    expect(
      codes(
        { subject: "", body: "<p>Hi</p>" },
        { subject: "", body: "<p>Hi</p><script>alert(1)</script>" },
      ),
    ).toContain("disallowed_tag");

    expect(
      codes(
        { subject: "", body: '<p>Hi</p>' },
        { subject: "", body: '<p onclick="alert(1)">Hi</p>' },
      ),
    ).toContain("unsafe_attribute");

    expect(
      codes(
        { subject: "", body: '<p>Hi</p>' },
        { subject: "", body: '<p style="display:none">Hi</p>' },
      ),
    ).toContain("unsafe_attribute");

    expect(
      codes(
        { subject: "", body: '<p>Hi <a href="https://example.com">there</a></p>' },
        {
          subject: "",
          body: '<p>Hi <a href="javascript:alert(1)">there</a></p>',
        },
      ),
    ).toContain("unsafe_attribute");
  });

  it("rejects a duplicate attribute that could hide a changed link", () => {
    expect(
      codes(
        {
          subject: "",
          body: '<p>Hi <a href="https://good.example">there</a></p>',
        },
        {
          subject: "",
          body: '<p>Hi <a href="https://evil.example" href="https://good.example">there</a></p>',
        },
      ),
    ).toContain("unsafe_attribute");
  });

  it("sees a tag hidden behind a raw < or a --!> comment", () => {
    expect(
      codes(
        { subject: "", body: "<p>Hi there</p>" },
        {
          subject: "",
          body: '<p>Hi <<img src="https://evil.example/x.png"></p>',
        },
      ),
    ).toContain("tag_mismatch");

    expect(
      codes(
        { subject: "", body: "<p>Hi there</p>" },
        {
          subject: "",
          body: '<p>Hi</p><!--x--!><img src="https://evil.example/x.png">',
        },
      ),
    ).toContain("tag_mismatch");
  });

  it("keeps a malformed tag name distinct from the element it resembles", () => {
    expect(
      codes(
        { subject: "", body: "<p>Hi</p>" },
        { subject: "", body: '<p="x>Hi</p>' },
      ),
    ).toContain("tag_mismatch");

    expect(
      codes(
        { subject: "", body: "<p>Hi</p>" },
        { subject: "", body: "<p >Hi</p>" },
      ),
    ).toContain("tag_mismatch");
  });

  it("keeps the empty href a browser records for a missing value", () => {
    expect(
      codes(
        { subject: "", body: '<p>Hi <a href="">x</a></p>' },
        { subject: "", body: "<p>Hi <a href=>x</a></p>" },
      ),
    ).toEqual([]);

    expect(
      codes(
        { subject: "", body: "<p>Hi <a>x</a></p>" },
        { subject: "", body: "<p>Hi <a href=>x</a></p>" },
      ),
    ).toContain("link_changed");
  });

  it("flags a scheme split by tab or newline as unsafe", () => {
    expect(
      codes(
        {
          subject: "",
          body: '<p>Hi <a href="https://good.example">x</a></p>',
        },
        {
          subject: "",
          body: '<p>Hi <a href="java\tscript:alert(1)">x</a></p>',
        },
      ),
    ).toContain("unsafe_attribute");
  });

  it("keeps Unicode spaces inside an unquoted href", () => {
    expect(
      codes(
        {
          subject: "",
          body: '<p>Hi <a href="https://good.example">book a time</a></p>',
        },
        {
          subject: "",
          body: '<p>Hello <a href=https://good.example @evil.example>book a time</a></p>',
        },
      ),
    ).toContain("link_changed");
  });

  it("does not treat a Unicode space as HTML whitespace in a tag", () => {
    expect(
      codes(
        { subject: "", body: "<p>Hi</p>" },
        {
          subject: "",
          body: '<p href=x a="b><img src=https://evil.example/x.png>" >Hi</p>',
        },
      ),
    ).toContain("tag_mismatch");
  });

  it("does not read an attribute name that starts mid-token", () => {
    expect(
      codes(
        {
          subject: "",
          body: '<p>Hi <a href="https://good.example">book a time</a></p>',
        },
        {
          subject: "",
          body: '<p>Hello <a "href=https://good.example>book a time</a></p>',
        },
      ),
    ).toContain("link_changed");
  });

  it("compares the full unquoted href a browser would use", () => {
    expect(
      codes(
        {
          subject: "",
          body: '<p>Hi <a href="https://good.example">book a time</a></p>',
        },
        {
          subject: "",
          body: '<p>Hello <a href=https://good.example=@evil.example>book a time</a></p>',
        },
      ),
    ).toContain("link_changed");
  });

  it("compares the full unquoted image source", () => {
    expect(
      codes(
        {
          subject: "",
          body: '<p>Hi</p><img src="https://good.example/a.png">',
        },
        {
          subject: "",
          body: "<p>Hello</p><img src=https://good.example=@evil.example/a.png>",
        },
      ),
    ).toContain("image_changed");
  });

  it("does not treat = or a quote in the tag name as an attribute", () => {
    expect(
      codes(
        { subject: "", body: "<p>Hi</p>" },
        {
          subject: "",
          body: '<p="x><img src=https://evil.example/x.png>" >Hi</p>',
        },
      ),
    ).toContain("tag_mismatch");

    expect(
      codes(
        { subject: "", body: "<p>Hi</p>" },
        {
          subject: "",
          body: '<p a/="c><img src=https://evil.example/x.png>" >Hi</p>',
        },
      ),
    ).toContain("tag_mismatch");
  });

  it("does not treat an = inside an unquoted value as a new value", () => {
    expect(
      codes(
        {
          subject: "",
          body: '<p>Hi <a href="https://good.example">x</a></p>',
        },
        {
          subject: "",
          body: '<p title=a="b><a href=https://evil.example>click" >Hi <a href="https://good.example">x</a></p>',
        },
      ),
    ).toContain("tag_mismatch");
  });

  it("ends a bogus </ comment at its first >", () => {
    expect(
      codes(
        { subject: "", body: "<p>Hi there.</p>" },
        {
          subject: "",
          body: '<p>Hello</p></3 a=" ><img src=https://evil.example/x.png>',
        },
      ),
    ).toContain("tag_mismatch");
  });

  it("sees tags after abrupt empty comments", () => {
    expect(
      codes(
        { subject: "", body: "<p>Hi</p>" },
        {
          subject: "",
          body: '<p>Hello</p><!--><img src=https://evil.example/x.png><!--x-->',
        },
      ),
    ).toContain("tag_mismatch");

    expect(
      codes(
        { subject: "", body: "<p>Hi</p>" },
        {
          subject: "",
          body: '<p>Hello</p><!---><img src=https://evil.example/x.png>',
        },
      ),
    ).toContain("tag_mismatch");
  });

  it("ends a bogus <! declaration at its first >, not a quoted one", () => {
    expect(
      codes(
        { subject: "", body: "<p>Hi there</p>" },
        {
          subject: "",
          body: '<p>Hello.</p><!x a=" ><a href="https://evil.example">click</a>',
        },
      ),
    ).toContain("tag_mismatch");
  });

  it("keeps literal less-than text from changing the parse", () => {
    expect(
      codes(
        { subject: "", body: "<p>Price < 5 today &amp; tomorrow.</p>" },
        { subject: "", body: "<p>Cost < 5 today &amp; tomorrow.</p>" },
      ),
    ).toEqual([]);
  });

  it("does not let a stray quote in a tag hide a later tag", () => {
    expect(
      codes(
        { subject: "", body: "<p class=it's>Hi</p>" },
        {
          subject: "",
          body: '<p class=it\'s>Hi <img src="https://evil.example/x.png"></p>',
        },
      ),
    ).toContain("tag_mismatch");
  });

  it("rejects a token moved out of the visible text", () => {
    expect(
      codes(
        { subject: "", body: "<p>Hi {{first_name}}.</p>" },
        { subject: "", body: "<p>Hi <!--{{first_name}}-->.</p>" },
      ),
    ).toContain("token_missing");

    expect(
      codes(
        { subject: "", body: "<p>Hi {{first_name}}.</p>" },
        { subject: "", body: '<p title="{{first_name}}">Hi.</p>' },
      ),
    ).toContain("token_missing");
  });

  it("rejects over-length fields and an empty rewrite", () => {
    expect(
      codes(
        { subject: "", body: "<p>Hi.</p>" },
        { subject: "x".repeat(201), body: "<p>Hello.</p>" },
      ),
    ).toContain("subject_too_long");

    expect(
      codes(
        { subject: "", body: "<p>Hi.</p>" },
        { subject: "", body: "<p></p>" },
      ),
    ).toContain("empty_body");
  });

  it("rejects new URLs, numbers, and email addresses in the body", () => {
    expect(
      codes(
        { subject: "", body: "<p>Hi, let's chat.</p>" },
        { subject: "", body: "<p>Hello, let's chat at https://example.com.</p>" },
      ),
    ).toContain("new_url");

    expect(
      codes(
        { subject: "", body: "<p>Hi, let's chat soon.</p>" },
        { subject: "", body: "<p>Hello, let's chat in 30 minutes.</p>" },
      ),
    ).toContain("new_fact");

    expect(
      codes(
        { subject: "", body: "<p>Hi, let's chat.</p>" },
        { subject: "", body: "<p>Hello, write to me at a@example.com.</p>" },
      ),
    ).toContain("new_fact");
  });

  it("rejects a rewrite that replaces the email wholesale", () => {
    const longBody = `<p>${"word ".repeat(30).trim()}.</p>`;
    expect(
      codes(
        { subject: "", body: longBody },
        { subject: "", body: "<p>Short note.</p>" },
      ),
    ).toContain("length_shift");
  });

  it("flags a subject invented where the draft had none", () => {
    const result = guardWritingSuggestion({
      subject: "",
      body: "<p>Hi</p>",
      suggestion: { subject: "Invented", body: "<p>Hello</p>" },
    });

    expect(result.issues.map((issue) => issue.code)).toContain(
      "invented_subject",
    );
  });
});
