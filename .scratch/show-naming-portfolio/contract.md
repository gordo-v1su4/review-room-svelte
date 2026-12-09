# Minimal portfolio contract proposal

Status: Initial additive wire contract frozen by the coordinator for parallel implementation. Changes require both source and receiver owners to agree before depending on them.

Extend the existing Review Room external-version and metadata-refresh contract; reuse current connection, consent generation, batch reservation, revoke/reactivate, grant and durable outbox machinery. Avoid a parallel uploader or a replacement protocol.

## Identity and numbering

- Existing source project, asset and version IDs identify the canonical Review Room version. The production asset code has no version suffix.
- Destination target/run, artifact and `version_number` identify the portfolio entry. Retain that assigned target number on same-target reactivation.
- Source `v001` is not necessarily destination take 1: two source assets can both have source version 1 while occupying different destination take numbers.
- The player's visible/accessibility labels use the persisted destination take number, not the filtered array index. Filtering out 3 and 4 leaves 1, 2, 5, 6.
- Destination data points to controlled Review Room media URLs; no second original upload or intermediate copy is required.

## Additive shared fields

- Add optional top-level `rating`: integer 0 through 5 for the exact source version; 0 is unrated. Old records/payloads without a rating remain compatible and use existing default selection.
- Add optional top-level `source_revision`: non-negative integer, monotonically increasing per source version for externally visible shared snapshots. Shared metadata/rating edits advance it; explicit consent that adds reference images after an automatic filtered snapshot also advances it. Registration and canonical refresh snapshot the rating and revision together. Legacy absent revisions retain old behavior; an explicitly ordered stale update cannot overwrite a newer one in the same consent generation.
- Continue the existing `metadata` structure. Use `intent: "refresh-source"` on the existing metadata-refresh operation for canonical updates; replace only source-owned shared fields, including intentional clears. Preserve legacy `refresh-empty` behavior for old callers. Keep existing operation IDs and consent generations for idempotency/lifetime; no new endpoint family is needed.
- Private/raw import metadata and destination-owned presentation overrides are outside automatic source-field replacement.

## Publication and lifetime

- Publish/resync requires explicit exact-version owner selection and consent. A rating change or new upload cannot publish a private version.
- Source updates automatically refresh active published entries only. Stale generations/revisions cannot resurrect a deliberately removed/excluded version.
- Preserve the existing explicit consent for newly linked reference-image versions. Automatic updates can reuse already-granted images; they do not silently grant a new image. Explicit additional-reference confirmation produces a newer canonical snapshot so it cannot be dropped as a same-revision replay. This retains the existing rule; the owner has not requested broader automatic image publication.
- Exclusion immediately makes source access ineligible and delivers a durable target withdrawal. Record pending/retrying/confirmed delivery truthfully.
- Restore clears exclusion; explicit Sync again reactivates the same mapping/number for the same target. It cannot append a new numbered duplicate.
- If no eligible published versions remain, hide the target show tile while retaining Review Room source/history.

## Presentation ownership

- Review Room owns portfolio membership, version ratings and shared metadata.
- Trailer Feed owns presentation. Select the highest-rated available published take through the existing featured/default interface; apply the current fallback within tied candidates, or across all candidates when unrated.
- Preserve version-strip order/numbers and the user's active take. The selected take loops; no sequential take autoplay.
- Use the selected default take's generated poster for the tile/preview; preserve intentional custom title-card covers.
- No star-rating UI or portfolio redesign is needed. Do not silently alter the temporary-wall dataset/default route as part of this contract.

## Verification and rollout

Old sender/receiver payloads remain compatible. Deploy receiver support before a sender depends on new semantics, then prove publish, update/clear, exclusion, retry, restore, fixed numbering and default/poster selection on private QA source records. Source/receiver deployment success is not playback acceptance. Runtime acceptance must verify that original storage objects were reused and existing unrelated records were preserved.
