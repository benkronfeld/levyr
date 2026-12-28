import { AsyncLocalStorage } from "node:async_hooks";

import type { UsageRecord } from "./types";

/**
 * Collects the paid requests of one demo request. The demo has no `api_usage`
 * table; what lands here is charged to the visitor's credit.
 */
export const demoMeter = new AsyncLocalStorage<UsageRecord[]>();
