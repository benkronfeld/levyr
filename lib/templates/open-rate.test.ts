import { describe, expect, it } from "vitest";

import { computeOpenRates } from "./open-rate";
import type { TemplateOpenRate } from "./types";

function rateOf(
  rates: Map<string, TemplateOpenRate>,
  templateId: string,
): TemplateOpenRate | undefined {
  return rates.get(templateId);
}

describe("computeOpenRates", () => {
  it("returns the zero shape with a null rate for a template with no messages", () => {
    const rates = computeOpenRates(["t1"], [], new Set());

    expect(rateOf(rates, "t1")).toEqual({ sent: 0, opened: 0, rate: null });
  });

  it("reports a 0 rate when messages were sent but none were opened", () => {
    const rates = computeOpenRates(
      ["t1"],
      [
        { id: "m1", template_id: "t1" },
        { id: "m2", template_id: "t1" },
      ],
      new Set(),
    );

    expect(rateOf(rates, "t1")).toEqual({ sent: 2, opened: 0, rate: 0 });
  });

  it("counts a duplicated open message id once", () => {
    const rates = computeOpenRates(
      ["t1"],
      [
        { id: "m1", template_id: "t1" },
        { id: "m2", template_id: "t1" },
      ],
      new Set(["m1", "m1", "m1"]),
    );

    expect(rateOf(rates, "t1")).toEqual({ sent: 2, opened: 1, rate: 0.5 });
  });

  it("aggregates messages across several steps of the same template", () => {
    const rates = computeOpenRates(
      ["t1", "t2"],
      [
        { id: "m1", template_id: "t1" },
        { id: "m2", template_id: "t1" },
        { id: "m3", template_id: "t1" },
        { id: "m4", template_id: "t2" },
      ],
      new Set(["m1", "m3"]),
    );

    expect(rateOf(rates, "t1")).toEqual({ sent: 3, opened: 2, rate: 2 / 3 });
    expect(rateOf(rates, "t2")).toEqual({ sent: 1, opened: 0, rate: 0 });
  });

  it("ignores open ids that are not among a template's sent messages", () => {
    const rates = computeOpenRates(
      ["t1"],
      [{ id: "m1", template_id: "t1" }],
      new Set(["m1", "m-stray", "m-other-template"]),
    );

    expect(rateOf(rates, "t1")).toEqual({ sent: 1, opened: 1, rate: 1 });
  });

  it("returns a fractional rate and includes only requested templates", () => {
    const rates = computeOpenRates(
      ["t1", "t2"],
      [
        { id: "m1", template_id: "t1" },
        { id: "m2", template_id: "t1" },
        { id: "m3", template_id: "t1" },
        { id: "m4", template_id: "t1" },
      ],
      new Set(["m1", "m4"]),
    );

    expect(rateOf(rates, "t1")).toEqual({ sent: 4, opened: 2, rate: 0.5 });
    expect(rateOf(rates, "t2")).toEqual({ sent: 0, opened: 0, rate: null });
    expect(rates.size).toBe(2);
  });

  it("ignores messages attributed to templates that were not requested", () => {
    const rates = computeOpenRates(
      ["t1"],
      [
        { id: "m1", template_id: "t1" },
        { id: "m2", template_id: "unrequested" },
      ],
      new Set(["m1", "m2"]),
    );

    expect(rateOf(rates, "t1")).toEqual({ sent: 1, opened: 1, rate: 1 });
    expect(rateOf(rates, "unrequested")).toBeUndefined();
  });
});
