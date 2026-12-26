import "server-only";

import type { EnrollmentStatus } from "@/lib/leads/status";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { markSequenceCompletedIfDone } from "@/lib/supabase/sequences";

const ENROLLMENT_COLUMNS =
  "id,sequence_id,lead_id,status,current_step,created_at";
const LEAD_COLUMNS = "id,full_name,email,company,job_title";

/** A status that can end a sequence once no active enrollment remains. */
const TERMINAL_STATUSES: ReadonlySet<EnrollmentStatus> = new Set<EnrollmentStatus>([
  "replied",
  "bounced",
  "completed",
  "stopped",
]);

export interface EnrollmentRow {
  id: string;
  sequence_id: string;
  lead_id: string;
  status: EnrollmentStatus;
  current_step: number;
  created_at: string | null;
}

export interface EnrollmentLead {
  id: string;
  full_name: string;
  email: string | null;
  company: string | null;
  job_title: string | null;
}

/** An enrollment with the lead fields preflight and rendering need. */
export interface EnrollmentWithLead extends EnrollmentRow {
  lead: EnrollmentLead;
}

function repositoryError(operation: string, message: string): Error {
  return new Error(`${operation} failed: ${message}`);
}

/** One enrollment row, or null when the id does not exist. */
export async function getEnrollment(id: string): Promise<EnrollmentRow | null> {
  const { data, error } = await supabaseAdmin()
    .from("enrollments")
    .select(ENROLLMENT_COLUMNS)
    .eq("id", id)
    .maybeSingle();

  if (error) throw repositoryError("getEnrollment", error.message);
  return (data as unknown as EnrollmentRow | null) ?? null;
}

export async function setEnrollmentStatus(
  id: string,
  status: EnrollmentStatus,
  sequenceId?: string,
): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("enrollments")
    .update({ status })
    .eq("id", id);

  if (error) throw repositoryError("setEnrollmentStatus", error.message);

  // Centralized completion: any terminal write can close its sequence once no
  // active enrollment remains. Best effort — never hide the status write.
  if (!TERMINAL_STATUSES.has(status)) return;

  try {
    let resolvedSequenceId = sequenceId;

    if (resolvedSequenceId === undefined) {
      const { data, error: lookupError } = await supabaseAdmin()
        .from("enrollments")
        .select("sequence_id")
        .eq("id", id)
        .maybeSingle();

      if (lookupError) {
        throw repositoryError("setEnrollmentStatus", lookupError.message);
      }
      resolvedSequenceId =
        (data as unknown as { sequence_id: string } | null)?.sequence_id ??
        undefined;
    }

    if (resolvedSequenceId !== undefined) {
      await markSequenceCompletedIfDone(resolvedSequenceId);
    }
  } catch (completionError) {
    console.error(
      "setEnrollmentStatus sequence completion failed:",
      completionError instanceof Error ? completionError.name : "unknown error",
    );
  }
}

/**
 * Stops an enrollment only while it is still `active`, so a reconcile that
 * races a reply, bounce, or completion cannot relabel a terminal status.
 */
export async function stopEnrollmentIfActive(id: string): Promise<boolean> {
  return endEnrollmentIfActive(id, "stopped");
}

/** Gives an enrollment a terminal status only while it is still `active`. */
export async function endEnrollmentIfActive(
  id: string,
  status: Exclude<EnrollmentStatus, "active">,
): Promise<boolean> {
  const { data, error } = await supabaseAdmin()
    .from("enrollments")
    .update({ status })
    .eq("id", id)
    .eq("status", "active")
    .select("sequence_id");

  if (error) throw repositoryError("endEnrollmentIfActive", error.message);

  let sequenceId: string | undefined = (
    (data ?? []) as unknown as { sequence_id: string }[]
  )[0]?.sequence_id;
  const ended = sequenceId !== undefined;

  if (sequenceId === undefined) {
    // The status was already terminal. Look up the sequence anyway so a
    // completion that failed on an earlier visit is retried.
    const { data: row, error: lookupError } = await supabaseAdmin()
      .from("enrollments")
      .select("sequence_id")
      .eq("id", id)
      .maybeSingle();

    if (lookupError) {
      throw repositoryError("endEnrollmentIfActive", lookupError.message);
    }
    sequenceId = (row as unknown as { sequence_id: string } | null)
      ?.sequence_id;
  }

  if (sequenceId === undefined) return ended;

  // Propagate failure: the caller keeps the message `sending` and retries, and
  // the next pass retries completion without needing another status change.
  await markSequenceCompletedIfDone(sequenceId);
  return ended;
}

export async function setCurrentStep(
  id: string,
  step: number,
): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("enrollments")
    .update({ current_step: step })
    .eq("id", id);

  if (error) throw repositoryError("setCurrentStep", error.message);
}

/**
 * The single active enrollment for a lead email, or null. `leads.email` is
 * citext, so the match is case-insensitive. The partial unique index
 * `one_active_enrollment_per_lead` guarantees at most one.
 */
export async function getActiveEnrollmentForLeadEmail(
  email: string,
): Promise<EnrollmentRow | null> {
  const { data: lead, error: leadError } = await supabaseAdmin()
    .from("leads")
    .select("id")
    .eq("email", email.trim())
    .maybeSingle();

  if (leadError) {
    throw repositoryError("getActiveEnrollmentForLeadEmail", leadError.message);
  }
  if (lead === null) return null;

  const leadId = (lead as unknown as { id: string }).id;

  const { data, error } = await supabaseAdmin()
    .from("enrollments")
    .select(ENROLLMENT_COLUMNS)
    .eq("lead_id", leadId)
    .eq("status", "active")
    .limit(1)
    .maybeSingle();

  if (error) {
    throw repositoryError("getActiveEnrollmentForLeadEmail", error.message);
  }
  return (data as unknown as EnrollmentRow | null) ?? null;
}

/** An enrollment with its lead attached, or null when either row is missing. */
export async function getEnrollmentWithLead(
  id: string,
): Promise<EnrollmentWithLead | null> {
  const enrollment = await getEnrollment(id);
  if (enrollment === null) return null;

  const { data, error } = await supabaseAdmin()
    .from("leads")
    .select(LEAD_COLUMNS)
    .eq("id", enrollment.lead_id)
    .maybeSingle();

  if (error) throw repositoryError("getEnrollmentWithLead", error.message);
  if (data === null) return null;

  return {
    ...enrollment,
    lead: data as unknown as EnrollmentLead,
  };
}
