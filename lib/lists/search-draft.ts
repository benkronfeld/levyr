import { sanitizeSearchTerm } from "./search";

/**
 * Tells a search box which incoming values are echoes of its own commits and
 * which are changes made elsewhere (back/forward, a reset). Only the second
 * kind may replace what is being typed. Every term is compared normalized, so a
 * server that returns "john " as "john" still counts as an echo.
 */
export interface SearchEchoState {
  /** The last term received from outside. */
  readonly seen: string;
  /** Committed terms that have not come back yet, oldest first. */
  readonly queue: readonly string[];
  /** Whether a load was pending at the last observation. */
  readonly pending: boolean;
}

export function normalizeSearchDraft(value: string): string {
  return sanitizeSearchTerm(value) ?? "";
}

export function createSearchEchoState(value: string): SearchEchoState {
  return { seen: normalizeSearchDraft(value), queue: [], pending: false };
}

/**
 * Takes in the current `value` and `pending` props together. The value is read
 * first, so an echo that arrives in the same render that ends the load is still
 * recognized. `replace` is true when the change was not ours.
 */
export function observeSearchProps(
  state: SearchEchoState,
  value: string,
  pending: boolean,
): { state: SearchEchoState; replace: boolean } {
  const term = normalizeSearchDraft(value);
  let { seen, queue } = state;
  let replace = false;

  if (term !== seen) {
    const echo = queue.indexOf(term);
    replace = echo === -1;
    queue = replace ? [] : queue.slice(echo + 1);
    seen = term;
  }

  // The load is over, so anything still queued was superseded and will not
  // arrive. A caller that never passes `pending` never reaches this.
  if (state.pending && !pending) queue = [];

  return { state: { seen, queue, pending }, replace };
}

/**
 * Records a commit. `term` is what to send, or null when it matches the latest
 * term already committed or received.
 */
export function commitSearchDraft(
  state: SearchEchoState,
  draft: string,
): { state: SearchEchoState; term: string | null } {
  const term = normalizeSearchDraft(draft);
  const latest = state.queue.at(-1) ?? state.seen;
  if (term === latest) return { state, term: null };

  return { state: { ...state, queue: [...state.queue, term] }, term };
}
