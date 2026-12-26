/**
 * Test-only query builder for repository tests: records every builder call and
 * answers each query from `respond`.
 */

export interface RecordedQuery {
  table: string;
  calls: [method: string, args: unknown[]][];
}

export interface Answer {
  data?: unknown;
  error?: { code?: string; message: string } | null;
  count?: number;
}

/** The arguments of every `method` call on a recorded query. */
export function argsOf(query: RecordedQuery, method: string): unknown[][] {
  return query.calls
    .filter(([name]) => name === method)
    .map(([, args]) => args);
}

export function createRecorder(respond: (query: RecordedQuery) => Answer) {
  const queries: RecordedQuery[] = [];

  function start(table: string, first?: [string, unknown[]]) {
    const query: RecordedQuery = { table, calls: first ? [first] : [] };
    queries.push(query);
    const builder: object = new Proxy(
      {},
      {
        get(_target, method: string) {
          if (method === "then") {
            const answer = { data: null, error: null, ...respond(query) };
            return (resolve: (value: Answer) => void) => resolve(answer);
          }
          return (...args: unknown[]) => {
            query.calls.push([method, args]);
            return builder;
          };
        },
      },
    );
    // The builder mirrors whichever Supabase methods the repository calls.
    return builder;
  }

  return {
    queries,
    client: {
      from: (table: string) => start(table),
      rpc: (name: string, params: unknown) =>
        start(name, ["rpc", [params]]),
    },
  };
}
