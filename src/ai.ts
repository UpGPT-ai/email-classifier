/**
 * @upgpt/email-classifier — AI Classification Layer
 *
 * Provider-agnostic prompt builder and response parser.
 * Implement the AIProvider interface to connect any LLM backend.
 *
 * Design goals:
 *   - Minimal token footprint (compact email representation)
 *   - Graceful degradation across 4 parsing strategies
 *   - Support for custom categories alongside built-in ones
 */

import { CATEGORIES, type Category, type ClassificationResult, type CustomCategory, type EmailBatch } from "./types.js";

// ---------------------------------------------------------------------------
// Prompt builder
// ---------------------------------------------------------------------------

/**
 * Build a compact classification prompt for a batch of emails.
 *
 * The prompt instructs the model to respond ONLY with a JSON array to
 * minimize token usage and make parsing reliable.
 *
 * @param emails - Batch of emails to classify
 * @param customCategories - Optional user-defined categories (Pro/Premium tier)
 *
 * @example
 * ```ts
 * import { buildClassificationPrompt } from '@upgpt/email-classifier';
 *
 * const prompt = buildClassificationPrompt(emails);
 * const rawResponse = await myLLM.complete(prompt);
 * const results = parseClassificationResponse(rawResponse);
 * ```
 */
export function buildClassificationPrompt(
  emails: EmailBatch[],
  customCategories?: CustomCategory[]
): string {
  const emailList = emails
    .map(
      (e, i) =>
        `${i + 1}. id="${e.id}" from="${e.from}" subject="${e.subject}" snippet="${e.snippet}"`
    )
    .join("\n");

  let categoryBlock =
    "Categories: ACTION_REQUIRED, FYI, NEWSLETTER, PROMOTION, RECEIPT, EXPIRED, SOCIAL, AUTOMATED";

  if (customCategories && customCategories.length > 0) {
    const customIds = customCategories.map((c) => c.id).join(", ");
    categoryBlock += `, ${customIds}`;
    categoryBlock +=
      "\n\nCustom Categories (use these when they match better than built-in ones):";
    for (const c of customCategories) {
      categoryBlock += `\n- ${c.id}: ${c.description}`;
      if (c.senderHints && c.senderHints.length > 0) {
        categoryBlock += ` (common senders: ${c.senderHints.join(", ")})`;
      }
    }
  }

  return `Classify these emails into categories. Respond with ONLY a JSON array.

${categoryBlock}

Emails:
${emailList}

Respond ONLY with JSON: [{"id": "msg_id", "cat": "CATEGORY"}, ...]`;
}

// ---------------------------------------------------------------------------
// Response parser
// ---------------------------------------------------------------------------

/**
 * Parse a raw AI response string into ClassificationResult[].
 *
 * Handles multiple failure modes in order:
 *   1. Direct JSON.parse of the full response
 *   2. Regex extraction of the first `[...]` block
 *   3. Regex extraction of individual `{id, cat}` objects
 *   4. Returns empty array on total failure (caller should fall back to heuristics)
 *
 * @param raw - Raw string response from the AI model
 * @param validCustomIds - Optional set of custom category IDs to accept as valid
 *
 * @example
 * ```ts
 * const results = parseClassificationResponse(rawResponse);
 * // [ { id: 'msg_abc', category: 'NEWSLETTER', confidence: 0.8 }, ... ]
 * ```
 */
export function parseClassificationResponse(
  raw: string,
  validCustomIds?: Set<string>
): ClassificationResult[] {
  // Strategy 1: Direct JSON.parse
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return normalizeResults(parsed, validCustomIds);
    }
    // Some models wrap the array: { "results": [...] }
    if (parsed && typeof parsed === "object") {
      const arrayVal = Object.values(parsed).find(Array.isArray);
      if (arrayVal) {
        return normalizeResults(arrayVal as unknown[], validCustomIds);
      }
    }
  } catch {
    // Continue to Strategy 2
  }

  // Strategy 2: Extract first [...] block via regex
  try {
    const arrayMatch = raw.match(/\[[\s\S]*?\]/);
    if (arrayMatch) {
      const parsed = JSON.parse(arrayMatch[0]);
      if (Array.isArray(parsed)) {
        return normalizeResults(parsed, validCustomIds);
      }
    }
  } catch {
    // Continue to Strategy 3
  }

  // Strategy 3: Extract individual objects via regex
  try {
    const objectMatches = raw.match(/\{[^{}]*"id"[^{}]*"cat"[^{}]*\}/g);
    if (objectMatches && objectMatches.length > 0) {
      const results: unknown[] = [];
      for (const match of objectMatches) {
        try {
          results.push(JSON.parse(match));
        } catch {
          // Skip malformed individual objects
        }
      }
      if (results.length > 0) {
        return normalizeResults(results, validCustomIds);
      }
    }
  } catch {
    // Continue to Strategy 4
  }

  // Strategy 4: Total failure — caller should fall back to heuristics
  return [];
}

// ---------------------------------------------------------------------------
// Internal normalization
// ---------------------------------------------------------------------------

/**
 * Normalize raw parsed objects into ClassificationResult[].
 * Accepts both built-in categories and optional custom category IDs.
 * Unknown categories default to FYI rather than throwing.
 */
function normalizeResults(
  items: unknown[],
  validCustomIds?: Set<string>
): ClassificationResult[] {
  const results: ClassificationResult[] = [];

  for (const item of items) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;

    const id = obj.id as string;
    const category = (obj.cat || obj.category) as string;

    if (!id || !category) continue;

    const upperCat = category.toUpperCase();
    const isBuiltIn = CATEGORIES.includes(upperCat as Category);
    const isCustom = validCustomIds?.has(upperCat) ?? false;
    const validCategory = isBuiltIn || isCustom ? upperCat : "FYI";

    results.push({
      id,
      category: validCategory,
      confidence: typeof obj.confidence === "number" ? obj.confidence : 0.8,
    });
  }

  return results;
}
