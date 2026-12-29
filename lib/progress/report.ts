import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";

import type { ProgressStage, ReportProgress } from "./stages";
import { PROGRESS_TYPE, progressResponse } from "./stream";

const reporter = new AsyncLocalStorage<ReportProgress>();

/** Says which step is starting; does nothing when nobody is listening. */
export function reportProgress(stage: ProgressStage): void {
  reporter.getStore()?.(stage);
}

/** Streams the steps to a caller that asked for them. */
export function withProgress(
  request: Request,
  work: (cancelled: AbortSignal) => Promise<Response>,
): Promise<Response> | Response {
  if (!request.headers.get("accept")?.includes(PROGRESS_TYPE)) return work(request.signal);
  return progressResponse((report, gone) => {
    const cancelled = AbortSignal.any([request.signal, gone]);
    return reporter.run(report, () => work(cancelled));
  });
}
