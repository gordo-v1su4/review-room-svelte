# Version ratings implementation — issue 42

Tracker: https://github.com/gordo-v1su4/review-room-svelte/issues/42. Source implementation only; not deployed and no production migration performed. Parent issue 43 owns publication/outbox wiring and destination runtime acceptance.

## Public behavior and evidence

- Exact-version integer stars, 0–5, with independent historical values: `tests/version-ratings.test.ts` exercises owner/client feedback reads and mutations, version details and automation changes. Invalid fractional/out-of-range values fail. A captured version edit stays pinned after the current take changes; a foreign asset/version pair and a stale revision are rejected.
- Current-only legacy migration: switching the current version first snapshots the old card value and identity. The original current take retains its stars, unknown historical takes read zero, and new uploads own zero. Repeated migration preserves the recovery record. The same test checks all of these through owner reads/upload/feedback interfaces.
- Shared edits: rating and creative metadata changes increment the exact version's `sourceRevision` atomically with the changed field. Owner details, private client reads, automation metadata and changes expose `rating` and `source_revision` together. Exclusion, workflow status and sibling stars remain independent.
- Existing copy/filing paths: the selected take's rating is copied with its metadata; the new copy starts its own revision counter. Filing a stray take preserves both histories, moves its own rating and retains its legacy recovery snapshot in the existing `removedAssets` record. The filing receipt includes that snapshot. No original bytes or storage identities change.
- Browser: `bun scripts/check-version-ratings.mjs` against `http://127.0.0.1:5277/dev/version-ratings` passed v001/v002 card switching, delayed response after switching takes, a two-card action targeting `a-v1` and `b-v2`, and review/card agreement. Screenshot: `output/playwright/version-ratings.png`. These are development fixture interactions with mocked HTTP responses and unavailable media, not evidence of live persistence or playback.

## Source interface for delivery

`convex/lib/versionRatings.ts` exports:

- `versionFeedback(assetDoc, versionDoc) -> { rating, source_revision }`: a synchronous canonical snapshot for an already-authorized exact take. An absent revision is zero. During legacy migration, only the captured original current take can fall back to the legacy stars.
- `writeVersionRating(ctx, assetId, versionId, rating, expectedSourceRevision?) -> { versionId, rating, source_revision }`: the caller authorizes asset access. This module checks membership, range and an optional captured revision, preserves recovery data, and writes the version atomically. Same-value writes do not increment the counter.
- `ensureVersionRatings(ctx, assetDoc)`: captures `{rating, versionId, capturedAt}` once on `videos.legacyRating`, then materializes only that original current take's stars. It runs before rating overwrites, current-take switches, uploads that replace a current take, and filing/merging takes.

Delivery hook points are the actual changed-version patch in `writeVersionRating`, and the changed-version patch in existing `writeVersionMetadata`. The latter now returns `{updatedAt, source_revision}`. Both are Convex mutation transactions, so delivery can snapshot rating/revision together. This issue adds no publication triggers or delivery jobs.

`personal.updateAssetReview`, `videos.setRating` and `reviewPublic.clientSetRating` accept additive `versionId` and `expectedSourceRevision`. Updated browser callers always supply both. Legacy callers without them retain current-take behavior, resolved atomically at write time. Owner HTTP responses carry the saved version, stars and revision; a revision conflict returns 409.

## Migration operation

The owner-only internal `personal.migrateVersionRatings({assetIds})` accepts at most 50 named assets per transaction, checks ownership and safely repeats. Ordinary owner snapshots include the recovery field. Do not remove `legacyRating` after deployment until the selected batch has been independently verified. A merge moves the deleted stray card's snapshot into its removal tombstone. New uploads start unrated; copying an existing selected take intentionally retains that take's rating.

## Verification receipts

- `bun test`: 368 passing tests across 62 files, zero failures (after the copy/filing changes).
- `bun run check`: zero errors; eight existing warnings in four files (initial captured state, existing banner input and caption warnings).
- `bun run build`: passed with adapter-node.
- Svelte autofixer: new fixture clean; existing workspace/private-review findings concern pre-existing initial state, links, maps/effects. The rating lock Set is intentionally non-reactive because it is an event guard, not displayed state.
- `git diff --check`: passed. `graft build`: refreshed successfully, 272 source files; Svelte files are not indexed by this graph, so their exact source was read directly.

Parent integration must resolve shared-file overlaps, run the integrated checks, deploy each authorized touched surface and verify real private QA data before marking the issue deployed or complete.
