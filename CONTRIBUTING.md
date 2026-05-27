# Contributing to @upgpt/email-classifier

## What to Contribute

The most impactful contributions are improvements to heuristic accuracy:
- New domain patterns (newsletter senders, promotional domains, social networks)
- New subject line patterns
- False positive fixes (things incorrectly classified as PROMOTION, etc.)

## Getting Started

```bash
git clone https://github.com/UpGPT-ai/email-classifier.git
cd email-classifier
npm install
npm test          # runs vitest
npm run build     # tsup → dist/
```

## Adding Heuristic Rules

All rules live in `src/heuristic.ts` in the `RULES` array. Each rule:

```typescript
{
  name: 'rule_name',
  priority: 1-9,    // 1 = highest (runs first, returns immediately on match)
  test: (email: EmailInput) => boolean,
  result: (email: EmailInput) => HeuristicResult,
}
```

When adding a rule, add a test case in `src/__tests__/heuristic.test.ts`.

## Test Data

Use anonymized/synthetic email data only. No real email addresses in tests.

## Pull Request Checklist

- [ ] `npm test` — all tests pass
- [ ] New rules have test coverage
- [ ] No new runtime dependencies (this package is intentionally zero-dep)
- [ ] Accuracy improvement is measurable (show before/after on test corpus)

## License

Contributions are licensed under UAL-1.0.
