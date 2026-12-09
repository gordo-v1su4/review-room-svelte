# Show naming and portfolio delivery

Status: Numbering/batch defaults, legacy rating migration and all three TDD seams approved by the owner. Parallel implementation authorized.

Umbrella: https://github.com/gordo-v1su4/review-room-svelte/issues/40.

## Sources of truth

- Product behavior: [PRD section 6](../../init-docs/01-PRD.md#show-naming-versions-and-destination-delivery--agreed-design-implementation-pending).
- Visual behavior: [Design Spec](../../init-docs/02-Design-Spec.md), planned upload, version-star, Send to and portfolio-selection paragraphs.
- Vocabulary: [CONTEXT](../../CONTEXT.md).
- Shared transport proposal: [contract.md](contract.md).
- GitHub issues are the implementation tracker for this feature, as requested by the owner. Local issue files are bounded handoffs with links and evidence; do not create a competing Linear queue.

## One feature, four implementation scopes

1. Review Room: show identity, confirmed new-asset naming and confirmed drop-on-card versions.
2. Review Room: independent per-version ratings and compatible reads/writes/migration.
3. Review Room: explicit portfolio selection, Send to, delivery visibility, automatic shared-field updates and exclusion withdrawal/restore.
4. Trailer Feed: only the receiver/default-selection/stable-number compatibility changes needed to consume that contract. Preserve the existing player, loop behavior, take strip and portfolio design.

An umbrella issue owns cross-app acceptance. Feature completion requires both sides and real end-to-end evidence; passing one app's tests does not prove delivery.

## Approved implementation defaults

- New whole-work trailer: initial context `TR100`, then the next unused trailer deliverable number `TRL01`, `TRL02`, etc. Adding a version changes only `vN`; the final name remains editable before confirmation.
- New episode: initial season 1, next unused episode number starting at 01; inherit declared context where available and preview before confirmation.
- Batch folder drop: per-file rows showing proposed name and target, defaulting to separate new assets. Selecting an existing card/asset as target explicitly turns rows into versions with a confirmed order. Declining or cancelling a card drop never falls through to ordinary upload.
- Legacy ratings: preserve each asset's existing rating on its current version only; historical versions start unrated. Retain legacy data for recovery until migration is verified.

The owner explicitly approved these defaults in the request_user_input_async reply after issue publication.

## Confirmed test seams

The repository's [TDD skill](../../.agents/skills/tdd/SKILL.md) requires pre-agreed seams; the owner explicitly approved all three below.

1. **Upload interface and browser flow:** show identity/name proposal, Yes/No confirmations, cancelled accidental drops, preserved asset code, next version, safe batch assignment and unique allocation.
2. **Version feedback and portfolio interfaces:** exact-version ratings, publication intent independent of rating, shared metadata update/clear, automatic withdrawal, explicit restore, idempotent retries and unchanged canonical originals.
3. **Destination receiver/catalog/player interface:** exact-version metadata/rating updates, highest-rated published default and poster, existing ties/unrated fallback, stable numbered thumbnails after remove/restore, and selected-take looping.

Tests exercise those public interfaces, not private helpers or a duplicate implementation. Add one failing behavior and its implementation at a time. Documentation-only changes need no new behavioral tests.

## Parallel execution

Owner requested parallel work. Use isolated worktrees and one writer per checkout. Suggested first wave after decisions/contract confirmation: naming, version ratings and the independent Trailer Feed compatibility scope. Source delivery/UI follows the version-feedback interface and integrates the compatible target. Naming and feedback touch shared files; one coordinator owns integration and conflict resolution.

Every ticket owns its criterion-specific evidence and commit. A fresh implementation context owns each bounded issue. Verify the source and target together before closing the umbrella. Keep pending product decisions visible; do not close issues on fixture evidence alone.

## Protected state and release limits

- Existing Blood Rush imports, locked folder structure, asset codes, source media and unrelated owner edits are protected; use separate private QA records for runtime verification.
- Trailer Feed's dirty `codex/video-transitions` work is protected. Establish a recoverable base before any target writer starts; do not replace it with an older main or commit unrelated owner changes.
- Temporary-wall media and the canonical Review Room catalog are separate. This feature does not authorize migrating/deleting temporary media or replacing the current wall dataset.
- Show ordering across the wall is not part of the initial change; rating selects the take/poster without changing tile order.
- Preserve intentional custom title-card covers; rating controls the generated take poster/default.
- Imported production codes are consumed as declared, not recomputed from folder spelling. Source-app-owned metadata/locks require explicit field ownership and separate delivery authorization.
- Implementation, draft PRs and local verification are distinct from production release. Record actual touched deploy surfaces and obtain the applicable release authorization; never call an undeployed feature live.
