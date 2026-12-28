import "server-only";

import {
  parseGenerectFinderResponse,
  splitFullName,
} from "@/lib/finder/generect";
import { isDisplayableStatus } from "@/lib/finder/types";

import { takeDemoSearch } from "./search-meter";

/**
 * The demo's verified-email lookup, on its own key and counted against the same
 * limits as a search. Null when there is no key, no address, or no credit left.
 */
export async function demoFinderEmail(
  fullName: string,
  domain: string,
): Promise<string | null> {
  const key = process.env.DEMO_GENERECT_API_KEY?.trim();
  const name = splitFullName(fullName);
  if (!key || name === null) return null;

  try {
    await takeDemoSearch();
    const response = await fetch("https://api.generect.com/api/v1/email/find/", {
      method: "POST",
      headers: {
        authorization: `Token ${key}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        first_name: name.first,
        middle_name: name.middle,
        last_name: name.last,
        domain,
      }),
      signal: AbortSignal.timeout(150_000),
    });
    if (!response.ok) return null;
    const found = parseGenerectFinderResponse(await response.json());
    return isDisplayableStatus(found.status) ? found.email : null;
  } catch {
    return null;
  }
}
