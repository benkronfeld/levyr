/**
 * Pure open-rate aggregation shared by the template repository.
 * Client-safe: no server-only imports.
 *
 * Semantics:
 * - denominator: distinct sent messages attributed to a template;
 * - numerator: those messages with at least one open event;
 * - duplicate open ids count once, and open ids from other templates are
 *   ignored;
 * - a template with no sent messages has `rate: null`, not 0.
 */

import type { TemplateOpenRate } from "./types";

/**
 * Computes one open rate per requested template id. Every requested id is
 * present in the result, even when it never appears in `sentMessages`.
 */
export function computeOpenRates(
  templateIds: readonly string[],
  sentMessages: readonly { id: string; template_id: string }[],
  openMessageIds: ReadonlySet<string>,
): Map<string, TemplateOpenRate> {
  // Message ids per template, so a duplicated sent row or open event can never
  // inflate either side of the fraction.
  const sentByTemplate = new Map<string, Set<string>>();
  for (const templateId of templateIds) {
    if (!sentByTemplate.has(templateId)) {
      sentByTemplate.set(templateId, new Set<string>());
    }
  }

  for (const message of sentMessages) {
    const sent = sentByTemplate.get(message.template_id);
    if (sent !== undefined) sent.add(message.id);
  }

  const rates = new Map<string, TemplateOpenRate>();
  for (const [templateId, sentIds] of sentByTemplate) {
    let opened = 0;
    for (const messageId of sentIds) {
      if (openMessageIds.has(messageId)) opened += 1;
    }

    const sent = sentIds.size;
    rates.set(templateId, {
      sent,
      opened,
      rate: sent === 0 ? null : opened / sent,
    });
  }

  return rates;
}
