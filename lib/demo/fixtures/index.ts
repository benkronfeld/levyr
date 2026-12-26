/** Fictional data only, dated relative to `now`. */

import type { DemoState } from "../types";

import { chatFixtures } from "./chats";
import { networkFixtures } from "./network";
import { outreachFixtures } from "./outreach";
import { settingsFixtures } from "./settings";

export function seedDemoState(now: Date): DemoState {
  const network = networkFixtures(now);
  const settings = settingsFixtures(now);
  return {
    ...network,
    ...settings,
    ...outreachFixtures(now, network, settings),
    chats: chatFixtures(),
  };
}
