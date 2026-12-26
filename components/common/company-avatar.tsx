"use client";

import { createContext, useContext, useEffect, useState } from "react";

import {
  ContactAvatar,
  type ContactAvatarProps,
} from "@/components/common/contact-avatar";
import { logoKey } from "@/lib/companies/logo-key";
import type {
  CompanyLogo,
  CompanyLogos,
  CompanyRow,
} from "@/lib/companies/types";

/** The logos a page was rendered with, so they show on first paint. */
const StoredLogos = createContext<CompanyLogos>({});

export function CompanyLogosProvider({
  logos = {},
  children,
}: {
  logos?: CompanyLogos;
  children: React.ReactNode;
}) {
  return <StoredLogos value={logos}>{children}</StoredLogos>;
}

/** A table page can name a hundred new companies; only a few run at once. */
const MAX_RUNNING = 4;
let running = 0;
const waiting: (() => void)[] = [];
const lookups = new Map<string, Promise<CompanyLogo | null>>();
const found = new Map<string, CompanyLogo>();

async function requestLogo(body: string): Promise<CompanyLogo | null> {
  if (running >= MAX_RUNNING) {
    await new Promise<void>((resolve) => waiting.push(resolve));
  } else {
    running += 1;
  }
  try {
    const response = await fetch("/api/companies/logo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    });
    if (!response.ok) throw new Error("No logo");
    const { logo } = (await response.json()) as { logo: CompanyLogo };
    found.set(body, logo);
    return logo;
  } catch {
    lookups.delete(body);
    return null;
  } finally {
    const next = waiting.shift();
    if (next === undefined) running -= 1;
    else next();
  }
}

/**
 * A company's stored logo, or its initials. A company never looked up is
 * looked up once, here.
 */
export function CompanyAvatar({
  company,
  className,
}: {
  company: CompanyRow;
  className?: ContactAvatarProps["className"];
}) {
  const stored = useContext(StoredLogos)[logoKey(company.name)];
  const body = JSON.stringify({
    name: company.name,
    website: company.website || null,
    saved: company.id !== "",
  });
  const [looked, setLooked] = useState<{ body: string; logo: CompanyLogo }>();
  const missing = stored === undefined;

  useEffect(() => {
    if (!missing) return;
    let current = true;
    let lookup = lookups.get(body);
    if (lookup === undefined) {
      lookup = requestLogo(body);
      lookups.set(body, lookup);
    }
    void lookup.then((logo) => {
      if (current && logo !== null) setLooked({ body, logo });
    });
    return () => {
      current = false;
    };
  }, [body, missing]);

  const logo =
    stored ?? (looked?.body === body ? looked.logo : found.get(body));

  return (
    <ContactAvatar
      name={company.name}
      seed={company.id || company.name}
      kind="company"
      // Until looked up, a saved company shows the icon from its own website.
      imageUrl={logo === undefined ? company.logo_url : logo.src}
      imageBackground={logo?.background}
      className={className}
    />
  );
}
