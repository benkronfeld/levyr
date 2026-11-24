import { describe, expect, it } from "vitest";

import { extractThreeSentences, splitSentences } from "./bio";

const CORPUS = `
Jane Doe is a product designer at Acme Corporation in Boston.
She previously led design at Globex for six years.
Jane studied industrial design at Rhode Island School of Design.
She speaks at design conferences and mentors junior designers.
`;

describe("splitSentences", () => {
  it("does not split on common abbreviations", () => {
    const sentences = splitSentences(
      "Dr. Jane Doe works in the U.S. at Acme Inc. She leads design.",
    );

    expect(sentences).toHaveLength(2);
    expect(sentences[0]).toBe("Dr. Jane Doe works in the U.S. at Acme Inc.");
  });

  it("strips bullets, numbering, labels, and wrapping quotes", () => {
    const sentences = splitSentences(
      'Bio: - "Jane Doe is a designer."\n2. She works at Acme.',
    );

    expect(sentences).toEqual([
      "Jane Doe is a designer.",
      "She works at Acme.",
    ]);
  });
});

describe("extractThreeSentences", () => {
  it("keeps exactly the first three grounded sentences", () => {
    const raw =
      "Jane Doe is a product designer at Acme Corporation. She previously led design at Globex. Jane studied industrial design at Rhode Island School of Design. She speaks at design conferences.";

    expect(extractThreeSentences(raw, CORPUS)).toBe(
      "Jane Doe is a product designer at Acme Corporation. She previously led design at Globex. Jane studied industrial design at Rhode Island School of Design.",
    );
  });

  it("returns null when fewer than three sentences survive", () => {
    const raw =
      "Jane Doe is a product designer at Acme Corporation. She previously led design at Globex.";

    expect(extractThreeSentences(raw, CORPUS)).toBeNull();
  });

  it("drops a sentence that is not supported by the corpus", () => {
    const raw =
      "Jane Doe is a product designer at Acme Corporation. She previously led design at Globex. Jane studied industrial design at Rhode Island School of Design. She won an Olympic gold medal in Tokyo.";

    const bio = extractThreeSentences(raw, CORPUS);

    expect(bio).not.toBeNull();
    expect(bio).not.toContain("Olympic");
  });

  it("returns null when nothing is grounded", () => {
    expect(
      extractThreeSentences(
        "Completely unrelated words about sailing ships and ocean currents.",
        CORPUS,
      ),
    ).toBeNull();
  });
});
