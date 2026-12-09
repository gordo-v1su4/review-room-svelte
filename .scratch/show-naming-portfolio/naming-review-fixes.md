# Naming integration review fixes

The coordinator integrated naming candidate `33de8d9` as `dbaae64` alongside rating candidate `aa4d92f` / `2120f05`. The only source merge conflict was the owner snapshot: it now retains both `shows` and per-version feedback projections.

## Review disposition

- Standards P2: failed Show designation no longer labels every error as a managed/imported-location problem. The inline retryable form retains the actual network/HTTP cause and uses a human label rather than the action identifier.
- Standards heuristic: `wholeWorkContext` now owns the context-title decision for both local and Convex adapters. Their separate ancestor loading remains in the adapters.
- Spec partial requirement: the organization guide now explains explicit Show creation/linking, organizational containers, the Trailer Yes/No and generated-name confirmations, whole trailer/episode asset codes and exact-card next versions.

## Candidate evidence

- Integrated naming plus ratings: `bun test` passed 379 tests / 1,982 assertions; Svelte check passed with 0 errors / 8 existing warnings.
- Context refactor: 17 public naming/intake/queue tests passed, 83 assertions.
- `scripts/check-show-designation-error.mjs`: with a mocked 503, the old handler failed to keep a retryable visible error; restored fixed handler passes and preserves the form. This is fixture/browser error-flow evidence, not a backend or production persistence claim.
- Organization-guide autofixer: no issues/suggestions. Workspace advisories match the existing initial-state/link/effect baseline; no broad unrelated refactor was applied.
- Artifacts: `output/playwright/show-designation-error.png` and existing naming/ratings worktree receipts. Public docs and the new confirmations still require final combined candidate/release checks.

## Themed control verification

Follow-up `039979c` uses the existing themed selection control for Show designation and upload targets, respects the 80dvh modal limit, and keeps phone text inputs at 16px. The browser script now verifies both desktop 1440px and phone 390px: organizational container versus Show selection, retained 503 error/retry, exact existing-asset target versus new asset, and cancellation without starting upload. Both pass. Svelte check remains 0 errors / 8 existing warnings. Screenshots: `show-designation-error-1440.png`, `show-designation-error-390.png`, `upload-target-1440.png`, `upload-target-390.png` under ignored `output/playwright`.
