import "server-only";

import type { RecoveryActionName } from "@/lib/health/types";
import { supabaseAdmin } from "@/lib/supabase/admin";

export async function insertRecoveryAction(input: {
  action: RecoveryActionName;
  targetId: string | null;
  outcome: "done" | "refused" | "error";
  detail: string;
}): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("recovery_actions")
    .insert({
      action: input.action,
      target_id: input.targetId,
      outcome: input.outcome,
      detail: input.detail.slice(0, 300),
    });
  if (error) throw new Error(`insertRecoveryAction failed: ${error.message}`);
}
