import "server-only";

import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

import { isSafeLogoSiteUrl } from "./logo";

const MAX_REDIRECTS = 3;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/** IPv4 ranges that are not the public internet. */
const BLOCKED_V4 = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10], // carrier-grade NAT
  ["127.0.0.0", 8],
  ["169.254.0.0", 16], // link-local, cloud metadata
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  BLOCKED_V4.addSubnet(network, prefix, "ipv4");
}

/**
 * Only global unicast IPv6 is allowed, which leaves out loopback, link-local,
 * ULA, multicast, IPv4-mapped and NAT64 addresses.
 */
const GLOBAL_V6 = new BlockList();
GLOBAL_V6.addSubnet("2000::", 3, "ipv6");

/** Ranges inside global unicast that can wrap an internal IPv4 address. */
const BLOCKED_V6 = new BlockList();
BLOCKED_V6.addSubnet("2001::", 32, "ipv6"); // Teredo
BLOCKED_V6.addSubnet("2002::", 16, "ipv6"); // 6to4

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !BLOCKED_V4.check(address, "ipv4");
  if (family === 6) {
    return (
      GLOBAL_V6.check(address, "ipv6") && !BLOCKED_V6.check(address, "ipv6")
    );
  }
  return false;
}

/** The URL to request, or null when its host may not be contacted. */
async function checkedUrl(value: string): Promise<string | null> {
  let url: URL;
  try {
    url = new URL(value);
    url.hostname = url.hostname.replace(/\.+$/, "");
  } catch {
    return null;
  }
  if (!isSafeLogoSiteUrl(url.toString())) return null;

  const addresses = await lookup(url.hostname, { all: true });
  if (addresses.length === 0) return null;
  if (!addresses.every(({ address }) => isPublicAddress(address))) return null;

  return url.toString();
}

/**
 * `fetch` for addresses that came from outside the app. Redirects are followed
 * by hand so that every hop's host is checked and resolved before it is
 * contacted. Returns null for a refused address or too many redirects; network
 * errors throw, as with `fetch`.
 *
 * `fetch` resolves the name again itself, so this does not stop a DNS server
 * that changes its answer between the two lookups.
 */
export async function safeFetch(
  url: string,
  init: Omit<RequestInit, "redirect">,
): Promise<{ response: Response; url: string } | null> {
  let next = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const target = await checkedUrl(next);
    if (target === null) return null;

    const response = await fetch(target, { ...init, redirect: "manual" });
    if (!REDIRECT_STATUSES.has(response.status)) {
      return { response, url: target };
    }

    await response.body?.cancel().catch(() => {});
    const location = response.headers.get("location");
    if (location === null) return null;
    try {
      next = new URL(location, target).toString();
    } catch {
      return null;
    }
  }
  return null;
}

/** Reads at most `limit` bytes of a response body as text. */
export async function readTextCapped(
  response: Response,
  limit: number,
): Promise<string> {
  if (response.body === null) return "";

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;

  try {
    while (bytes < limit) {
      const { value, done } = await reader.read();
      if (done) break;
      const chunk = value.subarray(0, limit - bytes);
      bytes += chunk.byteLength;
      text += decoder.decode(chunk, { stream: true });
    }
    text += decoder.decode();
    return text;
  } finally {
    await reader.cancel().catch(() => {
      // The body is already being discarded; a cancel failure changes nothing.
    });
  }
}

/** The whole body, or null as soon as it proves longer than `limit` bytes. */
export async function readBytesCapped(
  response: Response,
  limit: number,
): Promise<Uint8Array | null> {
  if (response.body === null) return new Uint8Array();

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) return null;
      chunks.push(value);
    }
    return new Uint8Array(Buffer.concat(chunks));
  } finally {
    await reader.cancel().catch(() => {});
  }
}
