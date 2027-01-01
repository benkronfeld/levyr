import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import type { Connection } from "@/lib/mcp/types";

import {
  choiceState,
  connectUrl,
  HANDOFF_MAX_URL_CHARS,
  handOffNote,
  handOffUrl,
  parseClaudeModel,
  toolLabel,
} from "./models";
import { CHAT_MAX_QUESTION_CHARS } from "./schema";

function connection(
  provider: Connection["provider"],
  connected: boolean,
): Connection {
  return { provider, connected, connected_at: null, last_used_at: null };
}

describe("the app's model", () => {
  it("defaults to Sonnet and keeps a known choice", () => {
    expect(parseClaudeModel(null)).toBe("claude-sonnet-5-6");
    expect(parseClaudeModel("gpt")).toBe("claude-sonnet-5-6");
    expect(parseClaudeModel("claude-opus-5-6")).toBe("claude-opus-5-6");
  });

  it("fills Claude's connector form from the link", () => {
    const address = "https://www.levyr.network/api/mcp";
    const url = new URL(connectUrl(address));
    expect(url.origin).toBe("https://claude.ai");
    expect(url.searchParams.get("modal")).toBe("add-custom-connector");
    expect(url.searchParams.get("connectorUrl")).toBe(address);
  });
});

describe("handOffUrl", () => {
  it("fills the request into a new chat", () => {
    const request = "Tag founders & report #cold lists?\nThanks";
    const { url, prefilled } = handOffUrl("claude", request, "claude-opus-5-6");
    const parsed = new URL(url);
    expect(prefilled).toBe(true);
    expect(parsed.origin).toBe("https://claude.ai");
    expect(parsed.pathname).toBe("/new");
    expect(parsed.searchParams.get("q")).toBe(request);
    expect(parsed.searchParams.get("model")).toBe("claude-opus-5-6");
  });

  it("leaves a request that is too long out whole", () => {
    const request = "漢".repeat(CHAT_MAX_QUESTION_CHARS);
    expect(handOffUrl("claude", request, "m")).toEqual({
      url: "https://claude.ai/new?model=m",
      prefilled: false,
    });
  });

  it("fills in the longest plain question", () => {
    const { url, prefilled } = handOffUrl(
      "claude",
      "a ".repeat(CHAT_MAX_QUESTION_CHARS / 2),
      "claude-sonnet-5-6",
    );
    expect(prefilled).toBe(true);
    expect(url.length).toBeLessThanOrEqual(HANDOFF_MAX_URL_CHARS);
  });

  it("does not throw on a lone surrogate", () => {
    expect(handOffUrl("claude", "a\ud800", "m").prefilled).toBe(true);
  });

  it("says what happened", () => {
    expect(handOffNote("claude", { prefilled: true, copied: true })).toContain(
      "also copied",
    );
    expect(
      handOffNote("claude", { prefilled: false, copied: true }),
    ).toContain("paste it");
    expect(
      handOffNote("claude", { prefilled: false, copied: false }),
    ).toContain("could not be copied");
  });
});

describe("choiceState", () => {
  const connections = {
    configured: true,
    connections: [connection("claude", true)],
  };

  it("reads the connection of the chosen model", () => {
    expect(choiceState("claude", connections, false)).toBe("connected");
    expect(choiceState("claude", null, false)).toBe("checking");
    expect(
      choiceState("claude", { configured: true, connections: [] }, false),
    ).toBe("unconnected");
  });

  it("needs no connection for Levyr", () => {
    expect(choiceState("demo", null, true)).toBe("demo");
  });

  it("fails a client when connections cannot be made", () => {
    expect(
      choiceState("claude", { configured: false, connections: [] }, false),
    ).toBe("failed");
  });

  it("always answers in the chat in the demo", () => {
    expect(choiceState("claude", connections, true)).toBe("demo");
    expect(choiceState("demo", null, true)).toBe("demo");
  });
});

describe("toolLabel", () => {
  it("has plain words for every chatbox tool", () => {
    const names = ["tools.ts", "actions.ts"].flatMap((file) =>
      [
        ...readFileSync(new URL(file, import.meta.url), "utf8").matchAll(
          /^\s+(\w+): tool\(/gm,
        ),
      ].map((match) => match[1]),
    );
    expect(names.length).toBeGreaterThan(10);
    for (const name of names) {
      expect(toolLabel(name), name).not.toBe(name.replaceAll("_", " "));
    }
  });

  it("shows an unknown tool by its name", () => {
    expect(toolLabel("new_tool")).toBe("new tool");
  });
});
