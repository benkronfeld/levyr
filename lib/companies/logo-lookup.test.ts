import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const row = vi.hoisted(() => ({
  name_key: "acme",
  website: "https://acme.com",
  logo_url: null,
  logo_data: "data:image/png;base64,checked",
  background: null,
  checked_at: "2100-01-01T00:00:00.000Z",
}));
const upsert = vi.hoisted(() => vi.fn(async () => ({ error: null })));

vi.mock("@/lib/supabase/admin", () => ({
  supabaseAdmin: () => ({
    from: () => ({
      select: () => ({ in: async () => ({ data: [row], error: null }) }),
      upsert,
    }),
  }),
}));

import { logoForSite, lookupCompanyLogo } from "./logo-lookup";

describe("lookupCompanyLogo", () => {
  it("never replaces a logo chosen by hand, even when forced", async () => {
    const logo = await lookupCompanyLogo({
      name: "Acme",
      website: "https://acme.com",
      saved: true,
      force: true,
    });

    expect(logo.src).toBe(row.logo_data);
    expect(upsert).not.toHaveBeenCalled();
  });
});

describe("logoForSite", () => {
  it("uses the checked logo for a site whose own icon is unclear", async () => {
    const logo = await logoForSite("https://www.ey.com/en_us");

    expect(logo?.url).toContain("ey-logo-footer");
  });
});
