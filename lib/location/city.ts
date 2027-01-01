/** Spotting a location that is only a city, and completing it. Pure. */

import { describeLocation, formatLocation } from "./format";
import { COUNTRIES, COUNTRY_ALIASES, US_ALIASES, US_STATES } from "./places";

const key = (text: string): string =>
  text.toLowerCase().replace(/\./g, "").replace(/\s+/g, " ").trim().replace(/^the /, "");

/** One-part values that name something other than a city. */
const NOT_CITIES = new Set(
  [
    ...US_STATES.flat(),
    ...US_ALIASES,
    ...COUNTRIES,
    ...COUNTRY_ALIASES.flat(),
    "remote",
    "hybrid",
    "onsite",
    "on-site",
    "worldwide",
    "global",
    "europe",
    "asia",
    "africa",
    "north america",
    "south america",
    "latin america",
    "emea",
    "apac",
  ].map(key),
);

/** Metro areas and regions stay as written. */
const AREA = /\b(greater|area|region|metro|metropolitan|county|valley|remote)\b/i;

/** The city, when the formatted value is a city and nothing else. */
export function cityOnly(value: string | null | undefined): string | null {
  const text = formatLocation(value);
  if (text === null || text.includes(",")) return null;
  if (NOT_CITIES.has(key(text)) || AREA.test(text)) return null;
  // A state after a period ("New York. NY") is a typo, not a lone city.
  if (/\.\s*[A-Z]{2}$/.test(text)) return null;
  return text;
}

/** "City, ST" or "City, Country"; null when the answer names neither. */
export function joinCity(
  city: string,
  place: { us_state: string | null; country: string | null },
): string | null {
  const region = place.us_state?.trim() || place.country?.trim();
  if (!region || region.includes(",")) return null;
  const joined = describeLocation(`${city}, ${region}`);
  // Unknown names are not recognized; a region that collapses is not a city.
  return joined.recognized && joined.value?.includes(",") ? joined.value : null;
}
