import "server-only";

import type { Check } from "../types";

import { demoChecks } from "./demo";
import { externalChecks } from "./external";
import { internalChecks } from "./internal";

export const twoDayChecks: readonly Check[] = [
  ...internalChecks,
  ...externalChecks,
  ...demoChecks,
];
