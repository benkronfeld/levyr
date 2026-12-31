/** Planning for `scripts/normalize-locations.mjs`. Pure: it reads and writes nothing. */

import { cityOnly } from "./city";
import { describeLocation } from "./format";

export type LocationRow = { id: string; location: string | null };

export type LocationPlan = {
  /** A null `to` blanks the value. */
  changes: { id: string; from: string; to: string | null }[];
  /** Left as written. */
  unrecognized: { id: string; location: string }[];
  /** A city on its own, for the model to complete. */
  cities: { id: string; location: string }[];
};

export function planLocationBackfill(rows: readonly LocationRow[]): LocationPlan {
  const plan: LocationPlan = { changes: [], unrecognized: [], cities: [] };
  for (const { id, location } of rows) {
    if (location === null || location.trim() === "") continue;
    const { value, recognized } = describeLocation(location);
    if (cityOnly(location) !== null) {
      plan.cities.push({ id, location });
    } else if (!recognized) {
      plan.unrecognized.push({ id, location });
    } else if (value !== location) {
      plan.changes.push({ id, from: location, to: value });
    }
  }
  return plan;
}
