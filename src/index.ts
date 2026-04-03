/**
 * @upgpt/email-classifier
 *
 * Classify emails into 8 categories using heuristics alone (zero API calls)
 * or combine with any AI provider for ~95% accuracy.
 *
 * Zero dependencies. Full TypeScript.
 *
 * @example
 * ```ts
 * import { classifyEmail } from '@upgpt/email-classifier';
 *
 * const result = classifyEmail({
 *   from: 'Weekly Digest <digest@substack.com>',
 *   subject: 'Your weekly roundup — Issue #42',
 *   snippet: 'This week in tech: AI, hardware, and more.',
 *   date: new Date(),
 *   hasUnsubscribe: true,
 *   isRead: false,
 *   labels: [],
 * });
 *
 * console.log(result.category);    // 'NEWSLETTER'
 * console.log(result.confidence);  // 0.95
 * console.log(result.matchedRule); // 'NEWSLETTER:unsubscribe_header+domain:substack.com'
 * ```
 *
 * @see https://github.com/upgpt-ai/email-classifier
 * @see https://upinbox.ai
 */

// Types
export type {
  AIProvider,
  Category,
  ClassificationResult,
  ClassifyOptions,
  CustomCategory,
  EmailBatch,
  EmailInput,
  HeuristicResult,
  LearnedRuleOverride,
} from "./types.js";

export { CATEGORIES } from "./types.js";

// Heuristic classifier
export {
  classifyEmail,
  classifyEmails,
  setLearnedRules,
  clearLearnedRules,
  setEngagementData,
  clearEngagementData,
  RULES,
  SOCIAL_DOMAINS,
  AUTOMATED_PREFIXES,
  AUTOMATED_SUBJECT_PATTERNS,
  RECEIPT_SUBJECT_PATTERNS,
  NEWSLETTER_DOMAINS,
  NEWSLETTER_SUBJECT_PATTERNS,
  PROMOTION_PREFIXES,
  PROMOTION_SUBJECT_PATTERNS,
  PROMOTION_DOMAIN_PATTERNS,
  ACTION_REQUIRED_PATTERNS,
  EXPIRED_CONTEXT_PATTERNS,
} from "./heuristic.js";

// AI classification layer
export {
  buildClassificationPrompt,
  parseClassificationResponse,
} from "./ai.js";

// Async batch wrapper
export { classifyEmailsAsync } from "./async.js";
