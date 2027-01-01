/**
 * The Location formats (spec §1.5): "City, ST" for a US city, the state's
 * name for a state alone, "City, Country" or the country elsewhere. Input that
 * is ambiguous or cannot be parsed comes back as written; nothing is invented.
 */

import {
  COUNTRIES,
  COUNTRY_ALIASES,
  GEORGIA_CITIES,
  REGION_CITIES,
  REGIONS,
  US_ALIASES,
  US_STATES,
} from "@/lib/location/places";

export type LocationDescription = {
  value: string | null;
  recognized: boolean;
};

/** How names are compared: no periods, no case, no leading "the". */
function key(text: string): string {
  return text
    .toLowerCase()
    .replace(/\./g, "")
    .replace(/&/g, "and")
    .replace(/’/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^the /, "");
}

const US_KEYS = new Set(US_ALIASES.map(key));
const STATE_BY_CODE = new Map(US_STATES.map(([code, name]) => [key(code), name]));
const CODE_BY_STATE = new Map(US_STATES.map(([code, name]) => [key(name), code]));
const COUNTRY_BY_KEY = new Map<string, string>([
  ...COUNTRIES.map((name) => [key(name), name] as const),
  ...COUNTRY_ALIASES.map(([alias, name]) => [key(alias), name] as const),
]);
const ALL_REGIONS = new Set(Object.values(REGIONS).flat().map(key));
const REGION_CITY_KEYS = new Set(REGION_CITIES.map(key));
const GEORGIA_CITY_KEYS = new Set(GEORGIA_CITIES.map(key));

const ZIP = /(^|\s+)\d{5}(-\d{4})?$/;

/** A state named by its full name or postal code, with any zip code removed. */
function usState(part: string): { code: string; name: string } | null {
  const text = key(part.replace(ZIP, ""));
  const byCode = STATE_BY_CODE.get(text);
  if (byCode !== undefined) return { code: text.toUpperCase(), name: byCode };
  const code = CODE_BY_STATE.get(text);
  if (code === undefined) return null;
  return { code, name: STATE_BY_CODE.get(key(code))! };
}

/** The comma-separated parts, without extra spaces, quotes or empty parts. */
function split(value: string): string[] {
  let text = value.replace(/\s+/g, " ").trim();
  let previous;
  do {
    previous = text;
    text = text
      .replace(/^["“”]+|["“”]+$/g, "")
      .replace(/^['‘’](.*)['‘’]$/, "$1")
      .trim();
  } while (text !== previous);

  return text
    .split(",")
    .map((part) => part.replace(/^["“”\s]+|["“”\s]+$/g, ""))
    .filter((part) => /[\p{L}\p{N}]/u.test(part));
}

/** The city is the first part that is not a street number or a zip code. */
function cityOf(parts: string[]): string | null {
  return parts.find((part) => !/^\d/.test(part)) ?? null;
}

function known(value: string | null): LocationDescription {
  return { value, recognized: true };
}

function asWritten(parts: string[]): LocationDescription {
  return { value: parts.join(", "), recognized: false };
}

/** `rest` is what came before "United States", which is never written out. */
function describeUs(rest: string[]): LocationDescription {
  if (rest.length === 0) return known(null);

  const last = rest[rest.length - 1];
  const state = usState(last);
  if (rest.length === 1) {
    return known(state?.name ?? COUNTRY_BY_KEY.get(key(last)) ?? last);
  }
  if (state !== null) {
    const city = cityOf(rest.slice(0, -1));
    return known(city === null ? state.name : `${city}, ${state.code}`);
  }
  // No state to abbreviate: format what is left without the country.
  return describeParts(rest);
}

function describeCountry(
  parts: string[],
  country: string,
): LocationDescription {
  const city = cityOf(parts.slice(0, -1));
  if (city === null || COUNTRY_BY_KEY.get(key(city)) === country) {
    return known(country);
  }
  const isRegion =
    !REGION_CITY_KEYS.has(key(city)) &&
    (REGIONS[country] ?? []).some((region) => key(region) === key(city));
  return known(isRegion ? country : `${city}, ${country}`);
}

function describeParts(parts: string[]): LocationDescription {
  if (parts.length === 0) return known(null);

  const last = parts[parts.length - 1];
  let before = parts.slice(0, -1);

  // A zip code written as its own part, after a state.
  if (/^\d{5}(-\d{4})?$/.test(last) && before.length > 0) {
    if (
      usState(before[before.length - 1]) !== null ||
      US_KEYS.has(key(before[before.length - 1]))
    ) {
      return describeParts(before);
    }
    return asWritten(parts);
  }

  // "United States" is never written out, wherever it was put.
  before = before.filter((part) => !US_KEYS.has(key(part)));
  if (US_KEYS.has(key(last))) return describeUs(before);
  if (before.length < parts.length - 1) {
    return describeParts([...before, last]);
  }

  if (before.length === 0 && key(last) === "washington dc") {
    return known("Washington, DC");
  }

  const state = usState(last);
  if (state !== null) {
    if (before.length === 0) {
      // A lone code ("CA") or "Georgia" could mean more than one place.
      const isName = CODE_BY_STATE.has(key(last));
      return isName && state.code !== "GA"
        ? known(state.name)
        : asWritten(parts);
    }

    const city = cityOf(before);
    if (city === null) return asWritten(parts);

    if (key(last) === "georgia" && GEORGIA_CITY_KEYS.has(key(city))) {
      return describeCountry(parts, "Georgia");
    }
    // "Toronto, Ontario, CA" means Canada, not California: do not guess.
    if (before.slice(1).some((part) => ALL_REGIONS.has(key(part)))) {
      return asWritten(parts);
    }
    return known(`${city}, ${state.code}`);
  }

  const country = COUNTRY_BY_KEY.get(key(last));
  if (country !== undefined) return describeCountry(parts, country);

  return asWritten(parts);
}

export function describeLocation(
  value: string | null | undefined,
): LocationDescription {
  const described = describeParts(split(value ?? ""));
  // "___ Metropolitan Area" and "___ Area" are formats of their own, as written.
  return /\S area$/i.test(described.value ?? "")
    ? known(described.value)
    : described;
}

export function formatLocation(
  value: string | null | undefined,
): string | null {
  return describeLocation(value).value;
}
