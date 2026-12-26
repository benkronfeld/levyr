import { assertDemoEnv } from "@/lib/demo/mode";

/** Runs once when a server instance starts. */
export function register(): void {
  assertDemoEnv();
}
