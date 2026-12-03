import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/ai/deepseek", () => ({
  generatePlainText: vi.fn(),
}));

import { generatePlainText } from "@/lib/ai/deepseek";

import { fitBio } from "./adjust";
import { bioFitsLimits } from "./text";

const CORPUS =
  "Jane Doe is a product designer at Acme Corporation in Boston. She previously led design at Globex for six years. Jane studied industrial design at Rhode Island School of Design.";

const LONG =
  "Jane Doe is a product designer at Acme Corporation in Boston, where she leads the design system, partners with engineering teams, and shapes the company's product direction across several product lines. She previously led design at Globex for six years, where she built the design practice, hired the first designers, and established the research process. Jane studied industrial design at Rhode Island School of Design, speaks at design conferences about design systems, and mentors junior designers.";

const SHORT =
  "Jane Doe is a product designer at Acme Corporation. She previously led design at Globex. She studied industrial design at Rhode Island School of Design.";

const UNRELATED =
  "Sailing ships cross ocean currents. Tides rise and fall each day. Seagulls follow the fishing boats.";

beforeEach(() => {
  vi.resetAllMocks();
  // The fallback path logs; keep the test output clean.
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("fitBio", () => {
  it("returns a bio that already fits without a rewrite", async () => {
    await expect(fitBio(SHORT, CORPUS)).resolves.toBe(SHORT);
    expect(generatePlainText).not.toHaveBeenCalled();
  });

  it("asks the model to condense an over-limit bio", async () => {
    vi.mocked(generatePlainText).mockResolvedValue(SHORT);

    await expect(fitBio(LONG, CORPUS)).resolves.toBe(SHORT);

    expect(generatePlainText).toHaveBeenCalledOnce();
    expect(generatePlainText).toHaveBeenCalledWith(
      expect.objectContaining({
        instructions: expect.stringContaining("at most 65 words"),
        prompt: expect.stringContaining(LONG),
        temperature: 0,
      }),
    );
  });

  it("never exceeds the limits when the rewrite is still too long", async () => {
    vi.mocked(generatePlainText).mockResolvedValue(LONG);

    const bio = await fitBio(LONG, CORPUS);

    expect(bio).not.toBeNull();
    expect(bioFitsLimits(bio ?? "")).toBe(true);
  });

  it("falls back to a hard cap when the rewrite is ungrounded", async () => {
    vi.mocked(generatePlainText).mockResolvedValue(UNRELATED);

    const bio = await fitBio(LONG, CORPUS);

    expect(bio).not.toBeNull();
    expect(bioFitsLimits(bio ?? "")).toBe(true);
    expect(bio).toContain("Jane");
    expect(bio).not.toContain("Sailing");
  });

  it("falls back to a hard cap when the rewrite fails", async () => {
    vi.mocked(generatePlainText).mockRejectedValue(new Error("down"));

    const bio = await fitBio(LONG, CORPUS);

    expect(bio).not.toBeNull();
    expect(bioFitsLimits(bio ?? "")).toBe(true);
    expect(console.error).toHaveBeenCalled();
  });

  it("returns null when the original answer is ungrounded", async () => {
    await expect(fitBio(UNRELATED, CORPUS)).resolves.toBeNull();
    expect(generatePlainText).not.toHaveBeenCalled();
  });
});
