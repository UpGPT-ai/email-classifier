/**
 * Shared types for @upgpt/email-classifier.
 *
 * All public interfaces and enums live here so consumers can import
 * types without pulling in implementation code.
 */

// ---------------------------------------------------------------------------
// Email input
// ---------------------------------------------------------------------------

/**
 * The minimum email fields required for classification.
 * All fields are plain strings/primitives — no SDK dependencies.
 */
export interface EmailInput {
  /** Sender field: "Name <email@example.com>" or just "email@example.com" */
  from: string;
  /** Subject line */
  subject: string;
  /** First ~100 characters of the email body (snippet/preview text) */
  snippet: string;
  /** Date the email was sent/received */
  date: Date;
  /** Whether the email has a List-Unsubscribe header */
  hasUnsubscribe: boolean;
  /** Whether the email has been read */
  isRead: boolean;
  /** Existing labels on the email (e.g. Gmail category labels) */
  labels: string[];
}

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

/**
 * The 8 built-in email categories.
 *
 * | Category        | Description                                           |
 * |-----------------|-------------------------------------------------------|
 * | ACTION_REQUIRED | Needs a reply, approval, signature, or action         |
 * | FYI             | Informational — read, no response needed              |
 * | NEWSLETTER      | Subscribed editorial content, digests, roundups       |
 * | PROMOTION       | Marketing, sales, discounts, offers                   |
 * | RECEIPT         | Order confirmations, invoices, shipping notifications |
 * | EXPIRED         | Event invites or offers that have already passed      |
 * | SOCIAL          | Notifications from social networks                    |
 * | AUTOMATED       | System-generated: password resets, 2FA, alerts        |
 */
export type Category =
  | "ACTION_REQUIRED"
  | "FYI"
  | "NEWSLETTER"
  | "PROMOTION"
  | "RECEIPT"
  | "EXPIRED"
  | "SOCIAL"
  | "AUTOMATED";

export const CATEGORIES: readonly Category[] = [
  "ACTION_REQUIRED",
  "FYI",
  "NEWSLETTER",
  "PROMOTION",
  "RECEIPT",
  "EXPIRED",
  "SOCIAL",
  "AUTOMATED",
] as const;

// ---------------------------------------------------------------------------
// Heuristic result
// ---------------------------------------------------------------------------

/**
 * Result from the heuristic (rule-based) classifier.
 */
export interface HeuristicResult {
  /** Predicted category */
  category: Category;
  /** Confidence score from 0 to 1 */
  confidence: number;
  /**
   * The rule that matched (e.g. "NEWSLETTER:unsubscribe_header+domain:substack.com").
   * Useful for debugging and building test fixtures.
   */
  matchedRule: string;
}

// ---------------------------------------------------------------------------
// AI classification
// ---------------------------------------------------------------------------

/**
 * A minimal email representation for AI batch classification.
 * Smaller than EmailInput to keep token counts low.
 */
export interface EmailBatch {
  /** Stable message identifier — returned unchanged in ClassificationResult */
  id: string;
  from: string;
  subject: string;
  snippet: string;
}

/**
 * Result from the AI classifier, keyed by email ID.
 */
export interface ClassificationResult {
  /** The same ID that was passed in EmailBatch */
  id: string;
  /** Predicted category */
  category: string;
  /** Confidence score from 0 to 1 (default 0.8 when not provided by model) */
  confidence: number;
}

/**
 * Options for AI classification calls.
 */
export interface ClassifyOptions {
  /** Optional custom categories to extend the built-in set */
  customCategories?: CustomCategory[];
}

/**
 * A user-defined classification category, passed to the AI prompt.
 */
export interface CustomCategory {
  /** Unique identifier used in the JSON response (e.g. "INTERNAL_UPDATES") */
  id: string;
  /** Human-readable description sent to the AI */
  description: string;
  /** Optional sender hints to improve accuracy */
  senderHints?: string[];
}

// ---------------------------------------------------------------------------
// AI Provider interface
// ---------------------------------------------------------------------------

/**
 * Implement this interface to add any AI provider to the classifier.
 *
 * @example
 * ```ts
 * import { AIProvider, EmailBatch, ClassificationResult } from '@upgpt/email-classifier';
 *
 * export class MyProvider implements AIProvider {
 *   name = 'my-provider';
 *   displayName = 'My Provider';
 *   keyUrl = 'https://example.com/api-keys';
 *
 *   async validateKey(apiKey: string): Promise<boolean> {
 *     // ping the API with the key
 *     return true;
 *   }
 *
 *   async classify(emails: EmailBatch[], apiKey: string): Promise<ClassificationResult[]> {
 *     const prompt = buildClassificationPrompt(emails);
 *     const raw = await callMyAPI(prompt, apiKey);
 *     return parseClassificationResponse(raw);
 *   }
 * }
 * ```
 */
export interface AIProvider {
  /** Machine identifier (e.g. "openai", "anthropic") */
  name: string;
  /** Display name shown in UIs */
  displayName: string;
  /** URL where users obtain an API key */
  keyUrl: string;
  /** Return true if the API key is valid and has sufficient permissions */
  validateKey(apiKey: string): Promise<boolean>;
  /**
   * Classify a batch of emails.
   * Must return one ClassificationResult per EmailBatch, in any order.
   */
  classify(
    emails: EmailBatch[],
    apiKey: string,
    options?: ClassifyOptions
  ): Promise<ClassificationResult[]>;
}

// ---------------------------------------------------------------------------
// Self-learning
// ---------------------------------------------------------------------------

/**
 * A learned rule that overrides heuristic results for a specific sender or domain.
 * Derived from AI corrections stored externally (e.g. a database or local file).
 */
export interface LearnedRuleOverride {
  type: "domain" | "sender";
  value: string;
  category: Category;
  confidence: number;
}
