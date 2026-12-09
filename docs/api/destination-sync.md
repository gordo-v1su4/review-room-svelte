# Selected-version destination synchronization

The owner-only `/api/owner-sync` interface connects a Review project or real folder to Trailer Feed, confirms exact selected versions and retries saved failures. Uploading never publishes. Connections retain verified IDs through renames; a name collision requires an explicit create/connect choice. Whole source-date-ordered batches reserve target Vn before individual delivery.

Confirmation freezes exact metadata, revision and image versions under an immutable nonce. A lost response can replay that nonce without duplicate selection or grants. Convex persists batch/item state and schedules leased recovery; retry sends failed items without replacing successes. Authorization is checked before reservation, delivery and acknowledgment, including selected reference-image readiness. Owner reload reconciles target removal. A status outage leaves saved statuses intact and visibly warns that they may be stale.

Explicit `sync-again` confirms one verified suppressed source version, rotates its grant and saves a new durable operation. A separate immutable target reactivation ID precedes batch reservation. Retrying a lost reactivation response does not rotate consent again. Old resolver URLs, deliveries and removals cannot act on newer consent. Same-target reactivation preserves Vn; newer source uploads remain unselected.

## Delivery and deletion flow

```mermaid
%%{init: {'theme': 'neutral'}}%%
flowchart TD
  A[Owner confirms exact versions] --> B[Save batch and consent]
  B --> C[Claim fenced lease]
  C --> D[Prepare up to three versions]
  D --> E[Save progress and release lease]
  E --> C
  C --> F[All preparations saved]
  F --> G[Reserve complete batch]
  G --> H[Deliver each selected version]
  H --> I[Save exact destination receipt]
  J[Source deletion] --> K[Save removal identity and revoke access]
  K --> L[Retry destination removal]
  K --> M[Clean references in bounded pages]
```

## Source deletion

Normal owner deletion and archived-project purge invoke destination removal in the same transaction as source deletion. Published root grants are revoked immediately and their sync items become `source_deleted`. The independent `destinationRemovals` ledger stores scalar source identity/generation, survives deletion of project/version rows, and retries server-only removal with capped backoff and fenced leases. A verified exact terminal acknowledgment completes it; network or configuration errors retain it for retry. UI distinguishes immediate source deletion from pending or confirmed target removal.

Deleting a linked image contracts the surviving root grant's reference allowlist and removes the exact image from source metadata and saved publication payloads. It preserves the video and increments its metadata revision so stale edits cannot restore the deleted reference. The image gets its own durable terminal removal event. Trailer Feed removes only matching external attachments and drops their grid/reference links while preserving populated target edits. Its tombstones also prevent delayed initial delivery from recreating deleted images.

No destination removal calls source storage. Canonical Review originals are handled only by Review's existing scoped deletion worker. The partner contract lives in Trailer Feed's `docs/review-external-versions.md`.

Remove from Trailer Feed (the existing `unsync` operation) revokes access immediately and queues durable suppression; Sync again requires fresh exact-version consent after confirmed suppression and retains the same target artifact and number. Restore alone never republishes an excluded take. Exclusion disables original/poster/reference access immediately and uses that same durable withdrawal path, including source-app-authorized exclusions and queued-send races. Pending or retrying withdrawal is distinct from confirmed removal.

Initial delivery snapshots the exact version's top-level `rating` and `source_revision`. Shared creative metadata and version-rating writes automatically save `intent: "refresh-source"` snapshots for active published versions only. Snapshots replace source-owned fields, including clears, and include the complete current `poster_url` (empty when absent). Source revision and consent generation prevent stale updates from superseding newer consent; saved retries retain their operation ID and payload. Edits made while the initial publication is queued are refreshed after successful registration. The bounded owner rating migration also refreshes already-published legacy ratings without publishing private versions.

New reference image versions retain the existing explicit-consent requirement. Automatic edits include only previously authorized ready image versions. The owner's canonical Refresh confirmation grants the displayed exact images and advances the source revision, so an earlier text-only update cannot consume the new image snapshot's revision. Legacy callers omitting `intent` retain the old `refresh-empty` behavior.

Selected cards and folder actions expose Send to, opening the existing destination workflow with exact versions preselected. Cards show the displayed version's delivery state, eligible Sync/Retry/Remove, and exclusion withdrawal progress; a connected folder never implies every version is published. Locked source folders use a project-root connection and exact-version consent without copies or structural changes. The lock on creating a folder-specific connection remains intact.

Replace removed target retains retired connection history, creates or connects the explicitly chosen replacement, and publishes nothing until fresh selected-version consent. Source code and fixture verification are distinct from deployment. Deployed browser acceptance, receiver compatibility, runtime service configuration and current-head review remain separate release gates.
