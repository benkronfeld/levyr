import "server-only";

import type { EmailFinderProvider } from "./types";
import { wondevEmailFinder } from "./wondev";

/**
 * The single place the finder vendor is chosen. Swapping vendors means adding a
 * provider module and returning it here; nothing else changes. The Hunter
 * adapter (`./hunter.ts`) stays in place for a one-line revert.
 */
export function emailFinderProvider(): EmailFinderProvider {
  return wondevEmailFinder;
}
