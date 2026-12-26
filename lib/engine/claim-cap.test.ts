import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

/** The SQL cannot run here, so this guards the latest definition's text. */
describe("claim_due_message daily cap", () => {
  const dir = path.resolve(__dirname, "../../supabase/migrations");
  const latest = readdirSync(dir)
    .sort()
    .map((file) => readFileSync(path.join(dir, file), "utf8"))
    .filter((sql) => /create or replace function public\.claim_due_message\(/.test(sql))
    .at(-1)!;

  it("counts in-flight sends as well as sent ones", () => {
    expect(latest).toContain("sm.status in ('sent', 'sending')");
    expect(latest).toContain("then sm.sent_at else sm.claimed_at");
  });

  it("stays service_role only", () => {
    expect(latest).toMatch(/revoke all on function public\.claim_due_message\(\)\s+from public, anon, authenticated;/);
    expect(latest).toContain("grant execute on function public.claim_due_message() to service_role;");
  });
});
