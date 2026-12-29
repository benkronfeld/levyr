/**
 * A request that reports its steps: one JSON object per line, the steps as they
 * start and then the ordinary status and body. Client-safe, so the demo's
 * in-tab handlers answer the same way the server does.
 */

import type { ProgressStage, ReportProgress } from "./stages";

export const PROGRESS_TYPE = "application/x-ndjson";

type Line =
  | { stage: ProgressStage }
  | { status: number; body: unknown };

/** Runs `work` and streams what it reports, then what it answered. */
export function progressResponse(
  work: (
    report: ReportProgress,
    cancelled: AbortSignal,
  ) => Response | Promise<Response>,
): Response {
  const encoder = new TextEncoder();
  let open = true;
  const reader = new AbortController();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (line: Line) => {
        // The reader can leave; what the work does then is up to the work.
        if (open) controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
      };
      try {
        const response = await work(
          (stage) => send({ stage }),
          reader.signal,
        );
        send({
          status: response.status,
          body: await response.json().catch(() => null),
        });
      } catch (error) {
        // A cancelled search is not a fault.
        if (!(error instanceof Error && error.name === "AbortError")) {
          console.error(
            "progress request failed:",
            error instanceof Error ? error.name : "unknown_error",
          );
        }
        send({ status: 500, body: { error: "internal_error" } });
      }
      if (open) controller.close();
    },
    cancel() {
      open = false;
      reader.abort();
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": PROGRESS_TYPE,
      "cache-control": "no-store, no-transform",
    },
  });
}

/**
 * Reads such a response, passing each step on, and returns the ordinary one.
 * Any other response (a refused sign-in, say) comes back untouched. `signal`
 * stops the reading, which also tells the sender to give up.
 */
export async function readProgressResponse(
  response: Response,
  onStage: ReportProgress,
  signal?: AbortSignal,
): Promise<Response> {
  const type = response.headers.get("content-type") ?? "";
  if (!type.includes(PROGRESS_TYPE) || response.body === null) return response;

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let held = "";
  const stop = () => void reader.cancel().catch(() => undefined);
  if (signal?.aborted) stop();
  signal?.addEventListener("abort", stop);

  for (;;) {
    const { done, value } = await reader.read();
    signal?.throwIfAborted();
    held += decoder.decode(value, { stream: !done });
    const lines = held.split("\n");
    held = lines.pop() ?? "";
    for (const text of lines) {
      const line = JSON.parse(text) as Line;
      if ("stage" in line) onStage(line.stage);
      else return Response.json(line.body, { status: line.status });
    }
    if (done) throw new Error("the request ended without an answer");
  }
}
