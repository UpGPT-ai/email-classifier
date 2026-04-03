/**
 * @upgpt/email-classifier — Async Batch Wrapper
 *
 * Classify large email batches without blocking the event loop.
 * Processes emails in chunks, yielding between each chunk so UI renders
 * and other async work can complete.
 *
 * When to use this vs classifyEmails():
 *   - Use classifyEmailsAsync() for batches > 100 emails (avoids UI jank)
 *   - Use classifyEmails() for small batches (faster, no setTimeout overhead)
 */

import { classifyEmail } from "./heuristic.js";
import type { EmailInput, HeuristicResult } from "./types.js";

/** Number of emails classified per microtask tick */
const CHUNK_SIZE = 50;

/**
 * Classify emails in async chunks, yielding to the event loop between each chunk.
 *
 * @param emails - Array of emails to classify
 * @param onProgress - Optional progress callback (completedCount, totalCount)
 * @returns Promise resolving to HeuristicResult[] in input order
 *
 * @example
 * ```ts
 * import { classifyEmailsAsync } from '@upgpt/email-classifier';
 *
 * const results = await classifyEmailsAsync(emails, (done, total) => {
 *   console.log(`${done}/${total} classified`);
 * });
 * ```
 */
export async function classifyEmailsAsync(
  emails: EmailInput[],
  onProgress?: (completed: number, total: number) => void
): Promise<HeuristicResult[]> {
  const results: HeuristicResult[] = [];

  for (let i = 0; i < emails.length; i += CHUNK_SIZE) {
    const chunk = emails.slice(i, i + CHUNK_SIZE);
    for (const email of chunk) {
      results.push(classifyEmail(email));
    }
    onProgress?.(Math.min(i + CHUNK_SIZE, emails.length), emails.length);
    // Yield to the event loop so UI updates and other async work can run
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }

  return results;
}
