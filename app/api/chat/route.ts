import { AiProviderError, type AiErrorKind } from "@/lib/ai/engine";
import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { chatRequestSchema } from "@/lib/chat/schema";
import { answerChat, ChatUnavailableError } from "@/lib/chat/service";
import { saveExchange } from "@/lib/supabase/chats";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const AI_ERRORS: Record<AiErrorKind, { code: string; status: number }> = {
  unavailable: { code: "chat_unavailable", status: 503 },
  network: { code: "chat_unreachable", status: 503 },
  auth: { code: "chat_key_rejected", status: 503 },
  rate_limited: { code: "chat_rate_limited", status: 429 },
  timeout: { code: "chat_timeout", status: 504 },
  invalid_response: { code: "chat_failed", status: 502 },
};

export async function POST(request: Request): Promise<Response> {
  const denied = await apiOwnerGate();
  if (denied !== null) return denied;

  const body = await parseJson(request);
  if (body === null) {
    return apiError("invalid_request", 400, {
      field_errors: { body: "Enter a valid JSON object." },
    });
  }

  const parsed = chatRequestSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const { held, ...result } = await answerChat(parsed.data, {
      signal: request.signal,
    });
    // A failed save must not lose the answer or hide changes already made.
    let chat = null;
    try {
      chat = await saveExchange({
        chatId: parsed.data.chat_id ?? null,
        question: parsed.data.messages[parsed.data.messages.length - 1].content,
        answer: result.answer,
        actions: result.actions,
        proposal: result.proposal,
        held,
      });
    } catch (error) {
      console.error(
        "POST /api/chat could not save the chat:",
        error instanceof Error ? error.name : "unknown error",
      );
    }
    // Approval needs the saved chat, so unsaved changes are not offered.
    if (chat === null && result.proposal) {
      return apiError("chat_failed", 500);
    }
    return json({ ...result, chat });
  } catch (error) {
    if (error instanceof ChatUnavailableError) {
      return apiError("chat_not_configured", 503);
    }
    console.error(
      "POST /api/chat failed:",
      error instanceof Error ? error.name : "unknown error",
    );
    if (error instanceof AiProviderError) {
      const { code, status } = AI_ERRORS[error.kind];
      return apiError(code, status);
    }
    return apiError("internal_error", 500);
  }
}
