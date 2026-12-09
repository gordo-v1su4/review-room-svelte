# Exact-version portfolio delivery candidate

Tracker: https://github.com/gordo-v1su4/review-room-svelte/issues/43. Branch `codex/rr-portfolio-delivery`, base `2120f05`. Source implementation and local fixture evidence only: no deployment, real portfolio publication, production migration or real Blood Rush mutation. Keep #43 open for independent review and integrated acceptance under #40.

## Send to on selected cards/folder actions opens the existing destination workflow with exact source scope/versions preselected

SelectionBar and FolderActions open the existing DestinationSyncDialog with captured exact versions. Create/connect and public consent remain explicit. Empty/unavailable explicit selections stay empty. `bun scripts/check-portfolio-delivery.mjs` checks selected/folder scope, no send before consent and exact confirmation payload using a real browser with mocked source transport. Phone code uses that same dialog; phone browser acceptance remains with the coordinator.

## Publication intent is independent of stars, review status, upload readiness and exclusion

`rating edits automatically deliver exact-version canonical snapshots and never publish private takes` rates a private new version five stars and observes no publication. Existing grant tests preserve publication without approval. Processing gates readiness but supplies no publication intent.

## A usable published version can be removed from Trailer Feed without excluding/deleting the Review Room take

Card Remove opens exact-version removal consent. Existing Unsync tests retain source versions/metadata while immediately revoking access and durably retrying suppression. Remove and Exclude remain separate actions.

## Shared metadata edits/clears and version-rating changes automatically deliver to active published exact versions only

`writeVersionRating` and `writeVersionMetadata` call `refreshPublishedVersion` within authorized source writes. Snapshots include rating/revision together, complete current poster URL (`null` when absent), shared creative metadata including clears and previously consented ready references. Private, revoked, excluded, disconnected, archived or replaced publications are ineligible. The delivery-adapter test observes the actual outgoing refresh and exact acknowledgment, then verifies removal blocks a saved refresh.

The queued-publication test preserves the frozen initial payload and observes the latest refresh after registration. Bounded owner rating migration backfills active legacy publications once, including revision-zero feedback, without changing stars or publishing private versions. Receiver stale-revision ordering is a separate target/integration gate.

Newly linked reference images retain existing explicit consent. The canonical Refresh test proves an automatic text snapshot omits the new image and denies access; explicit consent produces a strictly newer revision and exact auxiliary grant. Operation replay is idempotent. Callers omitting intent retain legacy `refresh-empty`. The owner did not explicitly answer the optional preference to broaden image publication; no broader consent was inferred.

## An excluded version cannot be published/accessed through the portfolio

Grant issuance/resolution, selection, reservation/delivery and refresh authorization reject exclusion. The shared trusted `withdrawPublication` helper revokes immediately, fences queued work and saves durable Unsync. Tests cover immediate media denial, exclusion before consent, a queued-reservation race, pending withdrawal, restore without publication and a scoped source-app exclusion without an interactive owner lookup.

## Restore plus explicit Sync again reuses the original mapping and target number

Restore changes eligibility only. The exclusion test observes no refresh while the grant remains revoked. Confirmed suppression enables explicit new-generation `sync-again` with the prior expected generation. Existing lifecycle tests preserve same-target reactivation identity and fence retries. Actual receiver numbering remains part of integrated acceptance.

## Cards expose accurate selected-version delivery and exclusion/withdrawal states

Card state is projected from the exact displayed version, active connection and consent generation. Eligible controls are Sync, Retry, Remove and Sync again. Refresh failures retry the saved refresh. Withdrawal distinguishes pending/retrying/confirmed. Lightweight card polling reads saved source status; opening Destinations retains authoritative target reconciliation and the existing stale-status warning.

## Canonical originals and metadata are referenced without a second original upload or intermediate project copy

The managed-root source test resolves selected IDs to `canonical/managed-original` and compares folders, assets and versions before/after publication. No copy is made. The browser fixture proves managed-folder Send to selects Whole project while Rename stays disabled. Existing folder-lock tests remain unchanged and pass; locked folders still cannot create folder-specific connections.

## Source documentation explains portfolio selection versus exclusion, shared storage, automatic updates and explicit new-version publication

Updated `/docs/review`, `docs/api/destination-sync.md`, `docs/agent-api.md` and `docs/media-flow-overview.md`. These distinguish usable-private drafts, publication, automatic shared fields, new-image consent, Remove, Exclude and explicit restore/resync.

## Verification and handoff

- `bun test`: 378 pass, 0 fail, 1982 assertions across 62 files.
- `bun run check`: 0 errors, 8 pre-existing warnings in 4 files.
- `bun run build`: passed with adapter-node.
- Browser fixture: selected/folder Send to, confirmation, states/retry/remove, managed locks and empty selection. Local screenshots: ignored `output/playwright/portfolio-*.png`; no real persistence claim. Optional phone extension attempts encountered the fixture's automatic review navigation and connection-scope mismatch; phone acceptance is inconclusive and is not claimed.
- Subsequent bounded phone acceptance against integrated `e18b86b` passed at 390x844: Back to folder, exact folder and selected version, cancel with zero POSTs, then explicit consent sent only version-a to the existing connection. The dialog fit the viewport and consent/confirm remained reachable by scrolling. Artifacts are in the delivery worktree's ignored `output/playwright/phone-send-selection.png` and `phone-send-confirmed.png`. Browser closed; mocked transport only.
- Svelte autofixer checked all touched components. Existing workspace initial-prop/effect guidance remains; new components/fixture have no issues.
- `git diff --check`: passed. `graft build`: 276 files refreshed. Graft does not index Svelte component symbols; component references were checked directly after the unavailable-symbol result.

## Coordinator integration and review corrections

Integrated as `6d4f1f4` with naming and per-version ratings. Resolved shared workspace/FolderActions/fixture conflicts by preserving Show controls, local version history and exact-version delivery shortcuts. Integrated type check: 0 errors / 8 existing warnings. Full suite: 389 tests / 2,025 assertions; production build passed.

Independent Standards review found two P2 defects, and Spec review confirmed the poster defect plus misleading refresh-success copy. All are corrected in the coordinator candidate: absent poster is null (real local receiver returns 200, versus 400 for empty string); Retry catches transport failures and preserves actionable cause/saved operation; Refresh success describes retained destination presentation overrides and media URLs. Poster regression was red in two public source-interface assertions, then 14 tests / 69 assertions passed. The browser transport-abort regression first failed to show a retry message, then the full delivery fixture passed, with a subsequent Retry reusing the original batch and no unhandled page error. These checks are local candidate evidence, not a production release.

Naming #41 also changes `src/routes/+page.svelte`; integrate event/prop changes deliberately. No schema/generated API edits. Frontend and dedicated Convex are touched deployment surfaces; neither was deployed. The receiver must support the pinned canonical refresh/rating/revision contract before source release. Target numbering, playback, image rendering, deployment and owner acceptance remain separate gates.
