/**
 * A stand-in for the demo's own database on a developer's machine, so the demo
 * runs locally with no second Supabase project. Counts live in memory and reset
 * with the server. Never used by a production build.
 */

export const LOCAL_CREDIT_USD = 1;

export function isLocalDemoStore(): boolean {
  return (
    process.env.NODE_ENV === "development" &&
    !process.env.DEMO_SUPABASE_URL &&
    !process.env.DEMO_SUPABASE_SERVICE_ROLE_KEY
  );
}

const charges = new Map<string, number>();
const searches = new Map<string, number>();

function spent(): number {
  return [...charges.values()].reduce((sum, amount) => sum + amount, 0);
}

export function localReserve(amountUsd: number) {
  if (spent() + amountUsd > LOCAL_CREDIT_USD) {
    return { status: "exhausted" as const };
  }
  const id = crypto.randomUUID();
  charges.set(id, amountUsd);
  return { status: "ok" as const, charge_id: id };
}

export function localSettle(chargeId: string, actualUsd: number): void {
  charges.set(chargeId, actualUsd);
}

export function localTakeSearch(
  visitor: string,
  cap: number,
): "ok" | "exhausted" {
  const used = searches.get(visitor) ?? 0;
  if (used >= cap) return "exhausted";
  searches.set(visitor, used + 1);
  return "ok";
}

export function localCredit() {
  return {
    limit_usd: LOCAL_CREDIT_USD,
    spent_usd: spent(),
    remaining_usd: Math.max(LOCAL_CREDIT_USD - spent(), 0),
  };
}
