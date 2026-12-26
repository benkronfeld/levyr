import { describe, expect, it } from "vitest";

import { fromEditorHtml, toEditorHtml } from "./gmail";
import { formatEmailHtml } from "./html";

describe("blank lines from the composer", () => {
  const typed = "<div>Hi,</div><div></div><div></div><div>Ben</div>";
  const saved = "<div>Hi,</div><div><br></div><div><br></div><div>Ben</div>";

  it("are saved with height, sent as typed, and reopen unchanged", () => {
    expect(fromEditorHtml(typed)).toBe(saved);
    expect(formatEmailHtml(saved)).toBe(`<div dir="ltr">${saved}</div>`);
    expect(toEditorHtml(saved)).toBe(typed);
  });
});
