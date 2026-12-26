/**
 * M17: checks the SQL half of the send engine against a LOCAL Supabase only.
 *   1. concurrent claim_due_message calls never return the same row
 *   2. the per-mailbox daily cap holds
 * It seeds its own rows and removes them afterwards. It never reads .env.
 *
 *   npx supabase start            (yourself; this script starts nothing)
 *   npx supabase status -o env    (copy SERVICE_ROLE_KEY)
 *   LOCAL_SUPABASE_SERVICE_ROLE_KEY=... node scripts/check-claim-concurrency.mjs
 *
 * LOCAL_SUPABASE_URL defaults to http://127.0.0.1:54321.
 */
import { randomUUID } from "node:crypto";

import { createClient } from "@supabase/supabase-js";

const url = process.env.LOCAL_SUPABASE_URL ?? "http://127.0.0.1:54321";
const key = process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY;

if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname)) {
  console.error("Refusing to run: the Supabase URL is not local.");
  process.exit(1);
}
if (!key) {
  console.error("Set LOCAL_SUPABASE_SERVICE_ROLE_KEY (npx supabase status -o env).");
  process.exit(1);
}

const db = createClient(url, key, { auth: { persistSession: false } });

async function run(query) {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data;
}

const tag = `claim-check-${randomUUID().slice(0, 8)}`;
const mailboxes = [];
const sequences = [];
const leads = [];
let originalSettings = null;
let failures = 0;

function check(name, ok, detail = "") {
  if (!ok) failures += 1;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`);
}

/** One mailbox with its own active sequence and `count` due messages. */
async function seed(label, count, dailyCap) {
  const mailbox = await run(
    db.from("mailboxes")
      .insert({ address: `${tag}-${label}@example.test`, refresh_token_enc: "none", daily_cap: dailyCap })
      .select("id").single(),
  );
  mailboxes.push(mailbox.id);
  const sequence = await run(
    db.from("sequences")
      .insert({
        name: `${tag}-${label}`,
        status: "active",
        mailbox_id: mailbox.id,
        timezone: "UTC",
        window_days: [1, 2, 3, 4, 5, 6, 7],
        window_start: "00:00",
        window_end: "23:59:59",
      })
      .select("id").single(),
  );
  sequences.push(sequence.id);
  const step = await run(
    db.from("sequence_steps")
      .insert({ sequence_id: sequence.id, position: 0, subject_override: "s", body_override: "b" })
      .select("id").single(),
  );
  const due = new Date(Date.now() - 600_000).toISOString();
  for (let i = 0; i < count; i += 1) {
    const lead = await run(
      db.from("leads")
        .insert({ full_name: tag, email: `${tag}-${label}-${i}@example.test` })
        .select("id").single(),
    );
    leads.push(lead.id);
    const enrollment = await run(
      db.from("enrollments")
        .insert({ sequence_id: sequence.id, lead_id: lead.id })
        .select("id").single(),
    );
    await run(
      db.from("messages").insert({
        enrollment_id: enrollment.id,
        step_id: step.id,
        mailbox_id: mailbox.id,
        scheduled_at: due,
      }),
    );
  }
  return mailbox.id;
}

const claim = async () => (await run(db.rpc("claim_due_message")))[0] ?? null;

const markSent = (id) =>
  run(
    db.from("messages")
      .update({ status: "sent", sent_at: new Date().toISOString() })
      .eq("id", id),
  );

async function cleanup() {
  // Sequences cascade to steps, enrollments, and messages.
  if (sequences.length) await run(db.from("sequences").delete().in("id", sequences));
  if (leads.length) await run(db.from("leads").delete().in("id", leads));
  if (mailboxes.length) await run(db.from("mailboxes").delete().in("id", mailboxes));
  if (originalSettings) await run(db.from("settings").update(originalSettings).eq("id", 1));
}

async function main() {
  // The claim is global, so other due rows would be claimed and changed.
  const others = await run(db.from("messages").select("id").eq("status", "scheduled").limit(1));
  if (others.length > 0) {
    throw new Error("The local database already has scheduled messages; use an empty one.");
  }

  originalSettings = await run(
    db.from("settings").select("timezone,min_gap_seconds,max_gap_seconds").eq("id", 1).single(),
  );
  // No gap between sends, so only the locks and the cap limit the claims.
  await run(
    db.from("settings")
      .update({ timezone: "UTC", min_gap_seconds: 0, max_gap_seconds: 0 })
      .eq("id", 1),
  );

  // 1. Concurrent claims across several mailboxes never share a row.
  for (let box = 0; box < 4; box += 1) await seed(`race${box}`, 10, 100);
  const claimedIds = [];
  for (let round = 0; round < 60 && claimedIds.length < 40; round += 1) {
    const results = await Promise.all(Array.from({ length: 6 }, claim));
    claimedIds.push(...results.filter(Boolean).map((row) => row.message_id));
  }
  const unique = new Set(claimedIds).size;
  check("concurrent claims never return the same row", unique === claimedIds.length, `${claimedIds.length} claims`);
  check("every due message was claimed", unique === 40, `${unique}/40`);

  // 2. The cap holds when each claim is recorded as sent before the next.
  const capped = await seed("cap", 6, 3);
  let sent = 0;
  for (let i = 0; i < 6; i += 1) {
    const row = await claim();
    if (row?.mailbox_id !== capped) continue;
    await markSent(row.message_id);
    sent += 1;
  }
  check("daily cap holds for sequential ticks", sent === 3, `${sent} sent, cap 3`);

  // 3. The cap also has to count sends still in flight (`sending`).
  const inflight = await seed("inflight", 4, 1);
  let claims = 0;
  for (let i = 0; i < 4; i += 1) {
    if ((await claim())?.mailbox_id === inflight) claims += 1;
  }
  check("daily cap holds while a send is still in flight", claims === 1, `${claims} claimed, cap 1`);
}

try {
  await main();
} catch (error) {
  failures += 1;
  console.error(error instanceof Error ? error.message : error);
} finally {
  await cleanup();
}
process.exit(failures === 0 ? 0 : 1);
