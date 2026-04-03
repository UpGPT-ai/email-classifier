# @upgpt/email-classifier

[![npm](https://img.shields.io/npm/v/@upgpt/email-classifier)](https://www.npmjs.com/package/@upgpt/email-classifier)
[![bundle size](https://img.shields.io/bundlephobia/minzip/@upgpt/email-classifier)](https://bundlephobia.com/package/@upgpt/email-classifier)
[![zero dependencies](https://img.shields.io/badge/dependencies-0-brightgreen)](https://www.npmjs.com/package/@upgpt/email-classifier)
[![license](https://img.shields.io/badge/license-UAL--1.0-blue)](./LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.0+-blue)](https://www.typescriptlang.org/)

Classify emails into 8 categories using heuristics alone (zero API calls) or combine with any AI provider for 95%+ accuracy.

Zero dependencies. Full TypeScript. Works in Node.js, browsers, and edge runtimes.

---

## Quick Start

```bash
npm install @upgpt/email-classifier
```

```ts
import { classifyEmail } from '@upgpt/email-classifier';

const result = classifyEmail({
  from: 'Weekly Digest <digest@substack.com>',
  subject: 'Your weekly roundup — Issue #42',
  snippet: 'This week in tech: AI, hardware, and more.',
  date: new Date(),
  hasUnsubscribe: true,
  isRead: false,
  labels: [],
});

console.log(result.category);    // 'NEWSLETTER'
console.log(result.confidence);  // 0.95
console.log(result.matchedRule); // 'NEWSLETTER:unsubscribe_header+domain:substack.com'
```

That is the entire API for the common case. No config, no keys, no network.

---

## Categories

| Category | Description |
|---|---|
| `ACTION_REQUIRED` | Needs a reply, approval, signature, or decision |
| `FYI` | Informational — read it, no response needed |
| `NEWSLETTER` | Subscribed editorial content, digests, roundups |
| `PROMOTION` | Marketing, sales, discounts, offers |
| `RECEIPT` | Order confirmations, invoices, shipping notifications |
| `EXPIRED` | Event invites or time-bound offers that have already passed |
| `SOCIAL` | Notifications from LinkedIn, Twitter/X, Instagram, etc. |
| `AUTOMATED` | System-generated: password resets, 2FA codes, security alerts |

---

## Accuracy

| Mode | Accuracy | API Calls | Cost |
|---|---|---|---|
| Heuristic only | ~70% | 0 | Free |
| Heuristic + AI | ~95% | 1 per batch | Model cost |

Heuristic accuracy varies by inbox type. Tech inboxes with newsletter/promo heavy traffic score higher. Personal inboxes with ambiguous FYI/ACTION emails score lower.

---

## AI Provider Integration

The library ships a prompt builder and response parser. Connect any LLM by implementing the `AIProvider` interface:

```ts
import {
  buildClassificationPrompt,
  parseClassificationResponse,
  type AIProvider,
  type EmailBatch,
  type ClassificationResult,
} from '@upgpt/email-classifier';

// OpenAI example
const openaiProvider: AIProvider = {
  name: 'openai',
  displayName: 'OpenAI',
  keyUrl: 'https://platform.openai.com/api-keys',

  async validateKey(apiKey: string): Promise<boolean> {
    const res = await fetch('https://api.openai.com/v1/models', {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    return res.ok;
  },

  async classify(emails: EmailBatch[], apiKey: string): Promise<ClassificationResult[]> {
    const prompt = buildClassificationPrompt(emails);
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: prompt }],
        temperature: 0,
      }),
    });
    const data = await res.json();
    return parseClassificationResponse(data.choices[0].message.content);
  },
};
```

```ts
// Anthropic example
async classify(emails: EmailBatch[], apiKey: string) {
  const prompt = buildClassificationPrompt(emails);
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'claude-haiku-20240307',
      max_tokens: 1024,
      messages: [{ role: 'user', content: prompt }],
    }),
  });
  const data = await res.json();
  return parseClassificationResponse(data.content[0].text);
}
```

---

## Large Batches (async)

For batches over 100 emails, use the async wrapper to avoid blocking the event loop:

```ts
import { classifyEmailsAsync } from '@upgpt/email-classifier';

const results = await classifyEmailsAsync(emails, (done, total) => {
  updateProgressBar(done / total);
});
```

Processes 50 emails per tick, yielding between chunks.

---

## Self-Learning Rules

If you collect AI corrections, you can feed them back as learned rules that take highest priority:

```ts
import { setLearnedRules, classifyEmail } from '@upgpt/email-classifier';

// Load from your database / local storage before classifying
setLearnedRules([
  { type: 'domain', value: 'updates.myvendor.com', category: 'RECEIPT', confidence: 0.96 },
  { type: 'sender', value: 'alice@mycompany.com', category: 'ACTION_REQUIRED', confidence: 0.99 },
]);

const result = classifyEmail(email);
```

---

## Custom Categories

Pass custom categories to the AI prompt for domain-specific classification:

```ts
import { buildClassificationPrompt, parseClassificationResponse } from '@upgpt/email-classifier';

const prompt = buildClassificationPrompt(emails, [
  {
    id: 'INTERNAL_HR',
    description: 'Internal HR communications: benefits, PTO, org changes',
    senderHints: ['hr@company.com', 'people@company.com'],
  },
  {
    id: 'CLIENT_DELIVERABLE',
    description: 'Emails from clients requesting or reviewing deliverables',
  },
]);
```

---

## Architecture: The 7-Rule Cascade

Rules are evaluated in priority order — first match wins.

```
1. LEARNED RULES    — AI-validated sender/domain overrides (highest priority)
2. GMAIL LABELS     — Gmail's own CATEGORY_ labels mapped to our types
3. SOCIAL           — Exact domain match against 11 social networks
4. AUTOMATED        — No-reply prefix OR subject pattern (2FA, password reset)
5. RECEIPT          — Order/shipping/invoice subject patterns
6. NEWSLETTER       — Unsubscribe header + known domain/subject combos
7. PROMOTION        — Prefix + subject + domain pattern combinations
8. EXPIRED          — Date extraction + context keyword (invitation, deadline, expires)
9. ACTION/FYI       — Reply pattern, urgency keywords, read status + engagement signal
```

Confidence scores reflect how many signals aligned. A newsletter email with both `List-Unsubscribe` header and a Substack sending domain scores 0.95. The same email with only a subject keyword scores 0.7.

---

## API Reference

### `classifyEmail(email: EmailInput): HeuristicResult`

Classify a single email. Synchronous, instant.

### `classifyEmails(emails: EmailInput[]): HeuristicResult[]`

Classify a batch synchronously. Order preserved.

### `classifyEmailsAsync(emails, onProgress?): Promise<HeuristicResult[]>`

Classify a large batch asynchronously, yielding between 50-email chunks.

### `buildClassificationPrompt(emails, customCategories?): string`

Build an LLM prompt for AI classification.

### `parseClassificationResponse(raw, validCustomIds?): ClassificationResult[]`

Parse a raw AI response into ClassificationResult[]. Uses 4 fallback strategies.

### `setLearnedRules(rules: LearnedRuleOverride[]): void`

Set AI-validated sender/domain overrides for the current session.

### `setEngagementData(data: Map<string, 'high' | 'medium' | 'low'>): void`

Set sender engagement tiers for confidence refinement.

### `RULES`

Exported object containing all rule arrays for inspection and testing.

---

## Types

```ts
interface EmailInput {
  from: string;          // "Name <email>" or "email"
  subject: string;
  snippet: string;       // First ~100 chars of body
  date: Date;
  hasUnsubscribe: boolean;
  isRead: boolean;
  labels: string[];      // e.g. ['CATEGORY_PROMOTIONS']
}

interface HeuristicResult {
  category: Category;
  confidence: number;    // 0–1
  matchedRule: string;   // e.g. 'NEWSLETTER:unsubscribe_header+domain:substack.com'
}

type Category =
  | 'ACTION_REQUIRED'
  | 'FYI'
  | 'NEWSLETTER'
  | 'PROMOTION'
  | 'RECEIPT'
  | 'EXPIRED'
  | 'SOCIAL'
  | 'AUTOMATED';
```

---

## License

This library is released under the **UpGPT Attribution License (UAL-1.0)**.

**Free use:** You may use this library in any project for free. User-facing products that incorporate this library must display "Powered by [UpGPT.ai](https://upgpt.ai)" somewhere visible (e.g., footer, About page, or settings screen).

**Commercial license:** To remove the attribution requirement or embed the library in a product you resell, contact [hello@upgpt.ai](mailto:hello@upgpt.ai) for commercial licensing.

See [LICENSE](./LICENSE) for full terms.

---

## Built for UpInbox

This library powers [UpInbox](https://upinbox.ai) — the AI email cleanup extension that declutters your Gmail in minutes.

If you want the full classification experience (AI provider integration, self-learning, custom rules, browser extension), try UpInbox free.

---

*Powered by [UpGPT.ai](https://upgpt.ai)*
