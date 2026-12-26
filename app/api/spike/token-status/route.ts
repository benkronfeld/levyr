import { NextResponse } from "next/server";

import { apiOwnerGate } from "@/lib/api/owner";
import { TokenCipherError } from "@/lib/crypto/token-cipher";
import { isInvalidGrant } from "@/lib/gmail/errors";
import { forceMailboxRefresh } from "@/lib/spike/access";
import { isSpikeUnlocked, lockedResponse } from "@/lib/spike/guard";
import { mailboxIdSchema } from "@/lib/spike/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "cache-control": "no-store" } as const;
const DAY_MS = 86_400_000;

function tokenAgeDays(issuedAt: string, now: number): number {
  const issued = Date.parse(issuedAt);
  if (Number.isNaN(issued)) return 0;
  return Math.round(((now - issued) / DAY_MS) * 10) / 10;
}

export async function POST(request: Request): Promise<Response> {
  const denied = await apiOwnerGate();
  if (denied !== null) return denied;

  if (!(await isSpikeUnlocked())) return lockedResponse();

  const url = new URL(request.url);

  let body: unknown = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }

  const fromBody =
    body !== null && typeof body === "object" && "mailbox_id" in body
      ? (body as { mailbox_id?: unknown }).mailbox_id
      : undefined;
  const candidate = fromBody ?? url.searchParams.get("mailbox_id") ?? "";

  const parsed = mailboxIdSchema.safeParse({ mailbox_id: candidate });
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400, headers: NO_STORE });
  }

  let refreshed: Awaited<ReturnType<typeof forceMailboxRefresh>>;
  try {
    refreshed = await forceMailboxRefresh(parsed.data.mailbox_id);
  } catch (error) {
    if (error instanceof TokenCipherError) {
      return NextResponse.json(
        { refresh_ok: false, paused: true, error: "token_unreadable" },
        { status: 409, headers: NO_STORE },
      );
    }
    if (isInvalidGrant(error)) {
      return NextResponse.json(
        { refresh_ok: false, paused: true, error: "invalid_grant" },
        { status: 409, headers: NO_STORE },
      );
    }
    if (error instanceof Error && error.message === "mailbox_not_found") {
      return NextResponse.json({ error: "mailbox_not_found" }, { status: 404, headers: NO_STORE });
    }
    console.error(
      "POST /api/spike/token-status failed:",
      error instanceof Error ? error.name : "unknown error",
    );
    return NextResponse.json({ error: "internal_error" }, { status: 500, headers: NO_STORE });
  }

  const { mailbox, expiresAt } = refreshed;
  const now = Date.now();

  return NextResponse.json(
    {
      mailbox_id: mailbox.id,
      address: mailbox.address,
      refresh_ok: true,
      age_days: Math.max(0, tokenAgeDays(mailbox.token_issued_at, now)),
      expires_at: expiresAt === null ? null : new Date(expiresAt).toISOString(),
      checked_at: new Date(now).toISOString(),
    },
    { headers: NO_STORE },
  );
}
