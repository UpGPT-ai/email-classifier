/**
 * @upgpt/email-classifier — Heuristic Engine
 *
 * Pure rule-based pattern matching. Zero AI, zero network calls, zero dependencies.
 * Target accuracy: ~70% on general inboxes. Combine with an AI provider for ~95%.
 *
 * Rule evaluation order (first match wins):
 *   1. Learned rules (AI-validated sender/domain overrides)
 *   2. Gmail category labels
 *   3. Social network domains
 *   4. Automated sender patterns
 *   5. Receipt subject patterns
 *   6. Newsletter signals
 *   7. Promotion signals
 *   8. Expired date detection
 *   9. ACTION_REQUIRED vs FYI fallback (+ engagement refinement)
 */

import type {
  Category,
  EmailInput,
  HeuristicResult,
  LearnedRuleOverride,
} from "./types.js";

// ---------------------------------------------------------------------------
// Rule definitions (exported for inspection / testing)
// ---------------------------------------------------------------------------

/** Social network sending domains */
export const SOCIAL_DOMAINS: readonly string[] = [
  "linkedin.com",
  "facebookmail.com",
  "twitter.com",
  "x.com",
  "instagram.com",
  "tiktok.com",
  "pinterest.com",
  "reddit.com",
  "quora.com",
  "nextdoor.com",
  "meetup.com",
] as const;

/** No-reply / postmaster sender address prefixes */
export const AUTOMATED_PREFIXES: readonly string[] = [
  "noreply@",
  "no-reply@",
  "donotreply@",
  "mailer-daemon@",
  "postmaster@",
] as const;

/** Automated transactional email subject patterns (2FA, resets, alerts) */
export const AUTOMATED_SUBJECT_PATTERNS: readonly RegExp[] = [
  /password reset/i,
  /verify your email/i,
  /security alert/i,
  /login attempt/i,
  /two[- ]?factor/i,
  /\b2fa\b/i,
  /verification code/i,
  /account confirmation/i,
] as const;

/** Order, shipping, and payment confirmation subject patterns */
export const RECEIPT_SUBJECT_PATTERNS: readonly RegExp[] = [
  /order confirm/i,
  /shipping confirm/i,
  /your receipt/i,
  /payment received/i,
  /invoice\s*#/i,
  /booking confirm/i,
  /has shipped/i,
  /delivery notification/i,
  /payment confirmation/i,
  /order\s*#/i,
  /tracking number/i,
] as const;

/** Known newsletter / email marketing sending domains */
export const NEWSLETTER_DOMAINS: readonly string[] = [
  "substack.com",
  "mailchimp.com",
  "convertkit.com",
  "buttondown.email",
  "beehiiv.com",
  "revue.email",
  "list-manage.com",
  "campaign-archive.com",
  "constantcontact.com",
  "sendgrid.net",
  "mailgun.org",
] as const;

/** Newsletter subject line patterns */
export const NEWSLETTER_SUBJECT_PATTERNS: readonly RegExp[] = [
  /newsletter/i,
  /weekly digest/i,
  /issue\s*#\d+/i,
  /monthly roundup/i,
  /\bedition\b/i,
  /weekly update/i,
] as const;

/** Marketing / promotional sender address prefixes */
export const PROMOTION_PREFIXES: readonly string[] = [
  "marketing@",
  "promo@",
  "deals@",
  "offers@",
  "sales@",
  "store@",
  "shop@",
] as const;

/** Promotional / discount subject line patterns */
export const PROMOTION_SUBJECT_PATTERNS: readonly RegExp[] = [
  /\d+%\s*off/i,
  /\bsale\b/i,
  /\bdiscount\b/i,
  /limited time/i,
  /flash deal/i,
  /\bcoupon\b/i,
  /free shipping/i,
  /exclusive offer/i,
  /save\s*\$/i,
  /deal of the day/i,
  /\bclearance\b/i,
  /black friday/i,
  /cyber monday/i,
  /buy one get one/i,
] as const;

/** Promotional sending domain patterns */
export const PROMOTION_DOMAIN_PATTERNS: readonly RegExp[] = [
  /\.store$/i,
  /\.shop$/i,
  /shopify/i,
] as const;

/** Action-required signal patterns matched against subject + snippet */
export const ACTION_REQUIRED_PATTERNS: readonly RegExp[] = [
  /\?/,
  /\bplease\b/i,
  /\burgent\b/i,
  /\basap\b/i,
  /\bdeadline\b/i,
  /\bby\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|end of day|eod|cob)\b/i,
  /action required/i,
  /\brespond\b/i,
  /reply needed/i,
  /follow\s*up/i,
  /approval needed/i,
  /\bsign\b/i,
  /\breview\b/i,
  /\bconfirm\b/i,
] as const;

/** Context patterns that must appear before a date triggers EXPIRED */
export const EXPIRED_CONTEXT_PATTERNS: readonly RegExp[] = [
  /invitation\s+for/i,
  /event\s+on/i,
  /expires?\s/i,
  /deadline\s/i,
  /valid\s+until/i,
] as const;

/** Bundled rule export for inspection and testing */
export const RULES = {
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
} as const;

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

const MONTH_NAMES: Record<string, number> = {
  january: 0, february: 1, march: 2, april: 3, may: 4, june: 5,
  july: 6, august: 7, september: 8, october: 9, november: 10, december: 11,
  jan: 0, feb: 1, mar: 2, apr: 3, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};

// "January 15", "Jan 15", "January 15, 2025", etc.
const DATE_PATTERN_MONTH_FIRST =
  /\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec)\s+(\d{1,2})(?:[,\s]+(\d{4}))?\b/i;

// "12/25", "12/25/2025", "12-25-2025"
const DATE_PATTERN_NUMERIC = /\b(\d{1,2})[/\-](\d{1,2})(?:[/\-](\d{2,4}))?\b/;

/** Extract the bare email address from "Name <email>" or "email" */
function extractEmail(from: string): string {
  if (!from || typeof from !== "string") return "";
  const match = from.match(/<([^>]+)>/);
  return (match ? match[1] : from).trim().toLowerCase();
}

/** Extract the domain portion of a from field */
function extractDomain(from: string): string {
  if (!from || typeof from !== "string") return "";
  const email = extractEmail(from);
  const atIndex = email.lastIndexOf("@");
  return atIndex >= 0 ? email.slice(atIndex + 1) : email;
}

/** Return the first matching RegExp or null */
function matchesAny(text: string, patterns: readonly RegExp[]): RegExp | null {
  if (!text || typeof text !== "string") return null;
  for (const p of patterns) {
    if (p.test(text)) return p;
  }
  return null;
}

/** Return the first matching prefix string or null */
function startsWithAny(email: string, prefixes: readonly string[]): string | null {
  if (!email || typeof email !== "string") return null;
  const lower = email.toLowerCase();
  for (const p of prefixes) {
    if (lower.startsWith(p)) return p;
  }
  return null;
}

/** Return the matched domain string, or null (supports subdomains) */
function domainMatchesAny(domain: string, domains: readonly string[]): string | null {
  const lower = domain.toLowerCase();
  for (const d of domains) {
    if (lower === d || lower.endsWith("." + d)) return d;
  }
  return null;
}

/** Try to parse a date from the subject line relative to a reference date */
function parseDateFromSubject(subject: string, referenceDate: Date): Date | null {
  const monthMatch = subject.match(DATE_PATTERN_MONTH_FIRST);
  if (monthMatch) {
    const monthStr = monthMatch[1].toLowerCase();
    const month = MONTH_NAMES[monthStr];
    if (month === undefined) return null;
    const day = parseInt(monthMatch[2], 10);
    const year = monthMatch[3]
      ? parseInt(monthMatch[3], 10)
      : referenceDate.getFullYear();
    return new Date(year, month, day);
  }

  const numMatch = subject.match(DATE_PATTERN_NUMERIC);
  if (numMatch) {
    const month = parseInt(numMatch[1], 10) - 1;
    const day = parseInt(numMatch[2], 10);
    let year = numMatch[3]
      ? parseInt(numMatch[3], 10)
      : referenceDate.getFullYear();
    if (year < 100) year += 2000;
    if (month >= 0 && month <= 11 && day >= 1 && day <= 31) {
      return new Date(year, month, day);
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// Gmail label pre-classification
// ---------------------------------------------------------------------------

/**
 * Gmail's built-in category labels mapped to classifier categories.
 * Confidence is capped below 0.85 so the AI Safety Check can still correct
 * edge cases where Gmail's own categorization is wrong.
 */
const GMAIL_LABEL_MAP: Record<string, { category: Category; confidence: number }> = {
  CATEGORY_PROMOTIONS: { category: "PROMOTION", confidence: 0.78 },
  CATEGORY_SOCIAL: { category: "SOCIAL", confidence: 0.85 },
  CATEGORY_UPDATES: { category: "FYI", confidence: 0.72 },
  CATEGORY_FORUMS: { category: "NEWSLETTER", confidence: 0.75 },
};

function checkGmailLabels(email: EmailInput): HeuristicResult | null {
  if (!email.labels || email.labels.length === 0) return null;
  for (const label of email.labels) {
    const mapping = GMAIL_LABEL_MAP[label];
    if (mapping) {
      return {
        category: mapping.category,
        confidence: mapping.confidence,
        matchedRule: `GMAIL_LABEL:${label}`,
      };
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Rule checkers
// ---------------------------------------------------------------------------

function checkSocial(email: EmailInput): HeuristicResult | null {
  const domain = extractDomain(email.from);
  const matched = domainMatchesAny(domain, SOCIAL_DOMAINS);
  if (matched) {
    return { category: "SOCIAL", confidence: 0.9, matchedRule: `SOCIAL:sender_domain:${matched}` };
  }
  return null;
}

function checkAutomated(email: EmailInput): HeuristicResult | null {
  const addr = extractEmail(email.from);
  const prefixMatch = startsWithAny(addr, AUTOMATED_PREFIXES);
  if (prefixMatch) {
    return { category: "AUTOMATED", confidence: 0.85, matchedRule: `AUTOMATED:sender_prefix:${prefixMatch}` };
  }
  const subjectMatch = matchesAny(email.subject, AUTOMATED_SUBJECT_PATTERNS);
  if (subjectMatch) {
    return { category: "AUTOMATED", confidence: 0.8, matchedRule: `AUTOMATED:subject_pattern:${subjectMatch.source}` };
  }
  return null;
}

function checkReceipt(email: EmailInput): HeuristicResult | null {
  const subjectMatch = matchesAny(email.subject, RECEIPT_SUBJECT_PATTERNS);
  if (subjectMatch) {
    return { category: "RECEIPT", confidence: 0.85, matchedRule: `RECEIPT:subject_pattern:${subjectMatch.source}` };
  }
  const snippetMatch = matchesAny(email.snippet, RECEIPT_SUBJECT_PATTERNS);
  if (snippetMatch) {
    return { category: "RECEIPT", confidence: 0.65, matchedRule: `RECEIPT:snippet_pattern:${snippetMatch.source}` };
  }
  return null;
}

function checkNewsletter(email: EmailInput): HeuristicResult | null {
  const domain = extractDomain(email.from);
  const domainMatch = domainMatchesAny(domain, NEWSLETTER_DOMAINS);
  const subjectMatch = matchesAny(email.subject, NEWSLETTER_SUBJECT_PATTERNS);

  // Unsubscribe header + known domain → very high confidence
  if (email.hasUnsubscribe && domainMatch) {
    return { category: "NEWSLETTER", confidence: 0.95, matchedRule: `NEWSLETTER:unsubscribe_header+domain:${domainMatch}` };
  }
  // Unsubscribe header + subject pattern
  if (email.hasUnsubscribe && subjectMatch) {
    return { category: "NEWSLETTER", confidence: 0.9, matchedRule: `NEWSLETTER:unsubscribe_header+subject:${subjectMatch.source}` };
  }
  // Known domain alone
  if (domainMatch) {
    return { category: "NEWSLETTER", confidence: 0.75, matchedRule: `NEWSLETTER:domain:${domainMatch}` };
  }
  // Subject pattern alone
  if (subjectMatch) {
    return { category: "NEWSLETTER", confidence: 0.7, matchedRule: `NEWSLETTER:subject_pattern:${subjectMatch.source}` };
  }
  return null;
}

function checkPromotion(email: EmailInput): HeuristicResult | null {
  const addr = extractEmail(email.from);
  const domain = extractDomain(email.from);

  const prefixMatch = startsWithAny(addr, PROMOTION_PREFIXES);
  const subjectMatch = matchesAny(email.subject, PROMOTION_SUBJECT_PATTERNS);
  const domainPatternMatch = matchesAny(domain, PROMOTION_DOMAIN_PATTERNS);

  if (prefixMatch && subjectMatch) {
    return { category: "PROMOTION", confidence: 0.9, matchedRule: `PROMOTION:prefix:${prefixMatch}+subject:${subjectMatch.source}` };
  }
  if (domainPatternMatch && subjectMatch) {
    return { category: "PROMOTION", confidence: 0.85, matchedRule: `PROMOTION:domain:${domainPatternMatch.source}+subject:${subjectMatch.source}` };
  }
  if (subjectMatch && email.hasUnsubscribe) {
    return { category: "PROMOTION", confidence: 0.8, matchedRule: `PROMOTION:subject:${subjectMatch.source}+unsubscribe_header` };
  }
  if (prefixMatch) {
    return { category: "PROMOTION", confidence: 0.7, matchedRule: `PROMOTION:prefix:${prefixMatch}` };
  }
  if (subjectMatch) {
    return { category: "PROMOTION", confidence: 0.65, matchedRule: `PROMOTION:subject_pattern:${subjectMatch.source}` };
  }
  if (domainPatternMatch) {
    return { category: "PROMOTION", confidence: 0.6, matchedRule: `PROMOTION:domain_pattern:${domainPatternMatch.source}` };
  }
  return null;
}

function checkExpired(email: EmailInput): HeuristicResult | null {
  const contextMatch = matchesAny(email.subject, EXPIRED_CONTEXT_PATTERNS);
  if (!contextMatch) return null;

  const now = new Date();
  const parsedDate = parseDateFromSubject(email.subject, email.date);

  if (parsedDate) {
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (parsedDate < todayStart) {
      return {
        category: "EXPIRED",
        confidence: 0.75,
        matchedRule: `EXPIRED:date_in_past:${contextMatch.source}:${parsedDate.toISOString().slice(0, 10)}`,
      };
    }
  }
  return null;
}

function checkActionOrFyi(email: EmailInput): HeuristicResult {
  const combined = email.subject + " " + email.snippet;
  const actionMatch = matchesAny(combined, ACTION_REQUIRED_PATTERNS);
  const isReply = /^re:/i.test(email.subject.trim());

  let confidence = 0.5;
  const reasons: string[] = [];

  if (actionMatch) {
    confidence += 0.2;
    reasons.push(`pattern:${actionMatch.source}`);
  }
  if (isReply) {
    confidence += 0.15;
    reasons.push("is_reply");
  }
  if (!email.isRead && !email.hasUnsubscribe) {
    confidence += 0.05;
    reasons.push("unread_personal");
  }

  if (confidence >= 0.6) {
    return {
      category: "ACTION_REQUIRED",
      confidence: Math.min(confidence, 0.85),
      matchedRule: `ACTION_REQUIRED:${reasons.join("+")}`,
    };
  }

  return { category: "FYI", confidence: 0.5, matchedRule: "FYI:default_fallback" };
}

// ---------------------------------------------------------------------------
// Session-scoped state
// ---------------------------------------------------------------------------

/**
 * Cache of learned rules for the current classification session.
 * Set once before classifying a batch; cleared after.
 * Not module-level state in server environments — use setLearnedRules() per request.
 */
let _learnedRulesCache: LearnedRuleOverride[] | null = null;

/**
 * Set learned rules for the current classification session.
 * These take highest priority — they are AI-validated patterns.
 *
 * @example
 * ```ts
 * setLearnedRules([
 *   { type: 'domain', value: 'acme.com', category: 'FYI', confidence: 0.92 }
 * ]);
 * ```
 */
export function setLearnedRules(rules: LearnedRuleOverride[]): void {
  _learnedRulesCache = rules;
}

/** Clear the learned rules cache */
export function clearLearnedRules(): void {
  _learnedRulesCache = null;
}

/** Engagement tier cache: sender email → tier */
let _engagementCache: Map<string, "high" | "medium" | "low"> | null = null;

/**
 * Set sender engagement data for the current classification session.
 * High-engagement senders classified as bulk email get a confidence boost toward FYI.
 * Low-engagement senders classified as FYI get a boost toward NEWSLETTER.
 *
 * @example
 * ```ts
 * setEngagementData(new Map([
 *   ['boss@acme.com', 'high'],
 *   ['weekly@newsletter.com', 'low'],
 * ]));
 * ```
 */
export function setEngagementData(data: Map<string, "high" | "medium" | "low">): void {
  _engagementCache = data;
}

/** Clear the engagement data cache */
export function clearEngagementData(): void {
  _engagementCache = null;
}

function checkLearnedRules(email: EmailInput): HeuristicResult | null {
  if (!_learnedRulesCache || _learnedRulesCache.length === 0) return null;

  const emailMatch =
    email.from.match(/<([^>]+)>/) || email.from.match(/([^\s]+@[^\s]+)/);
  if (!emailMatch) return null;

  const senderEmail = emailMatch[1].toLowerCase();
  const senderDomain = senderEmail.split("@").pop() ?? "";

  for (const rule of _learnedRulesCache) {
    if (rule.type === "sender" && senderEmail === rule.value) {
      return { category: rule.category, confidence: rule.confidence, matchedRule: `LEARNED:sender:${rule.value}` };
    }
    if (rule.type === "domain" && senderDomain === rule.value) {
      return { category: rule.category, confidence: rule.confidence, matchedRule: `LEARNED:domain:${rule.value}` };
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Classify a single email using the heuristic rule cascade.
 *
 * Pipeline: learned rules → Gmail labels → social → automated → receipt
 *           → newsletter → promotion → expired → action/FYI + engagement
 *
 * @example
 * ```ts
 * import { classifyEmail } from '@upgpt/email-classifier';
 *
 * const result = classifyEmail({
 *   from: 'deals@shop.example.com',
 *   subject: '50% off this weekend only',
 *   snippet: 'Use code SAVE50 at checkout.',
 *   date: new Date(),
 *   hasUnsubscribe: true,
 *   isRead: false,
 *   labels: [],
 * });
 * // { category: 'PROMOTION', confidence: 0.8, matchedRule: '...' }
 * ```
 */
export function classifyEmail(email: EmailInput): HeuristicResult {
  // Priority 1: learned rules
  const learned = checkLearnedRules(email);
  if (learned) return learned;

  // Priority 2: Gmail category labels
  const gmailLabel = checkGmailLabels(email);
  if (gmailLabel) return gmailLabel;

  // Priority 3–8: standard rule cascade
  const checks = [
    checkSocial,
    checkAutomated,
    checkReceipt,
    checkNewsletter,
    checkPromotion,
    checkExpired,
  ];

  let result: HeuristicResult | null = null;
  for (const check of checks) {
    result = check(email);
    if (result) break;
  }

  // Priority 9: ACTION_REQUIRED vs FYI fallback
  if (!result) {
    result = checkActionOrFyi(email);
  }

  // Engagement refinement — adjust low-confidence bulk classifications
  if (_engagementCache && result.confidence < 0.8) {
    const emailMatch =
      email.from.match(/<([^>]+)>/) || email.from.match(/([^\s]+@[^\s]+)/);
    if (emailMatch) {
      const senderEmail = emailMatch[1].toLowerCase();
      const tier = _engagementCache.get(senderEmail);

      if (tier === "high") {
        // High engagement sender shouldn't be bulk — boost toward FYI
        if (
          (result.category === "NEWSLETTER" || result.category === "PROMOTION") &&
          result.confidence < 0.75
        ) {
          return {
            category: "FYI",
            confidence: result.confidence + 0.1,
            matchedRule: `${result.matchedRule}+ENGAGEMENT:high→FYI`,
          };
        }
      } else if (tier === "low") {
        // Low engagement FYI sender is probably ignored newsletter
        if (result.category === "FYI" && result.confidence < 0.6) {
          return {
            category: "NEWSLETTER",
            confidence: result.confidence + 0.1,
            matchedRule: `${result.matchedRule}+ENGAGEMENT:low→NEWSLETTER`,
          };
        }
      }
    }
  }

  return result;
}

/**
 * Classify a batch of emails synchronously. Order is preserved.
 * For large batches (>100 emails) consider classifyEmailsAsync() instead.
 *
 * @example
 * ```ts
 * const results = classifyEmails(emails);
 * results.forEach((r, i) => console.log(emails[i].subject, '→', r.category));
 * ```
 */
export function classifyEmails(emails: EmailInput[]): HeuristicResult[] {
  return emails.map(classifyEmail);
}
