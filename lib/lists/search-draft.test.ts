import { describe, expect, it } from "vitest";

import {
  commitSearchDraft,
  createSearchEchoState,
  observeSearchProps,
  type SearchEchoState,
} from "./search-draft";

function commit(state: SearchEchoState, ...drafts: string[]) {
  return drafts.reduce(
    (current, draft) => commitSearchDraft(current, draft).state,
    state,
  );
}

describe("search draft echo tracking", () => {
  it("ignores a stale echo of an older commit", () => {
    let state = commit(createSearchEchoState(""), "jo", "john");
    state = observeSearchProps(state, "", true).state;

    const older = observeSearchProps(state, "jo", true);
    expect(older.replace).toBe(false);
    expect(older.state.queue).toEqual(["john"]);

    const latest = observeSearchProps(older.state, "john", false);
    expect(latest.replace).toBe(false);
    expect(latest.state.queue).toEqual([]);
  });

  it("treats a trimmed value as an echo and skips a repeat commit", () => {
    const sent = commitSearchDraft(createSearchEchoState(""), "john ");
    expect(sent.term).toBe("john");

    const echo = observeSearchProps(sent.state, "john", false);
    expect(echo.replace).toBe(false);
    expect(commitSearchDraft(echo.state, "john  ").term).toBeNull();
  });

  it("recognizes echoes when the caller never passes pending", () => {
    let state = commit(createSearchEchoState(""), "a");
    state = observeSearchProps(state, "a", false).state;
    state = commit(state, "ab");

    expect(observeSearchProps(state, "ab", false).replace).toBe(false);
  });

  it("drops a superseded commit once the load ends", () => {
    let state = commit(createSearchEchoState("a"), "ab", "a");
    state = observeSearchProps(state, "a", true).state;
    expect(state.queue).toEqual(["ab", "a"]);

    const settled = observeSearchProps(state, "a", false);
    expect(settled.replace).toBe(false);
    expect(settled.state.queue).toEqual([]);
    expect(commitSearchDraft(settled.state, "ab").term).toBe("ab");
  });

  it("replaces the draft on an external reset", () => {
    const state = commit(createSearchEchoState("john"), "johnny");
    const reset = observeSearchProps(state, "", false);

    expect(reset.replace).toBe(true);
    expect(reset.state).toEqual({ seen: "", queue: [], pending: false });
  });

  it("commits a clear while an earlier term is still loading", () => {
    const typed = commit(createSearchEchoState(""), "john");
    const cleared = commitSearchDraft(typed, "");
    expect(cleared.term).toBe("");

    const older = observeSearchProps(cleared.state, "john", true);
    expect(older.replace).toBe(false);
    expect(observeSearchProps(older.state, "", false).replace).toBe(false);
  });

  it("does nothing when clearing an already empty search", () => {
    expect(commitSearchDraft(createSearchEchoState(""), "   ").term).toBeNull();
  });
});
