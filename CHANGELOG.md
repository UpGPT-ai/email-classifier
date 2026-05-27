# Changelog

## [0.1.0] — 2026-04-03

### Added
- Initial release
- `classifyEmail()` — synchronous heuristic classification into 8 categories
- `classifyEmails()` — batch heuristic classification
- `classifyEmailsAsync()` — async batch with progress callback (50/tick, non-blocking)
- `buildClassificationPrompt()` — AI-ready prompt builder for any LLM provider
- `parseClassificationResponse()` — robust AI response parser with 4 fallback strategies
- `setLearnedRules()` — inject per-user learned overrides at Priority 0
- `setEngagementData()` — weight classification by sender engagement history
- TypeScript strict mode, zero runtime dependencies
- CJS + ESM + type declarations via `tsup`

### Categories
`ACTION_REQUIRED` | `FYI` | `NEWSLETTER` | `PROMOTION` | `RECEIPT` | `EXPIRED` | `SOCIAL` | `AUTOMATED`

### Heuristic Rules (9-rule cascade, priority order)
1. Learned rules (user feedback overrides)
2. Gmail labels (if available)
3. Social network senders
4. Automated sender patterns (noreply, postmaster, etc.)
5. Receipt/transaction detection
6. Newsletter detection (List-Unsubscribe, Mailchimp/Substack domains)
7. Promotional patterns (discount keywords, marketing domains)
8. Expired content (old newsletters, promotions)
9. Action required / FYI (question marks, deadlines, acknowledgments)
