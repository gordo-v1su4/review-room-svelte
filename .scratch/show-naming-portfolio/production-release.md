# Show naming and portfolio publication — production acceptance

Verified December 9, 2026. Owner explicitly approved merging and deploying both reviewed PRs.

## Released surfaces

- Review Room [PR44](https://github.com/gordo-v1su4/review-room-svelte/pull/44) merged as `4519f2e34c3498392d735ea172989be6fd9752b8`. Dedicated Convex schema/functions and App VM frontend deployed successfully in [workflow48331063785](https://github.com/gordo-v1su4/review-room-svelte/actions/runs/48331063785). The workflow passed 407 tests / 2,106 assertions, Svelte check (zero errors/eight existing warnings), build and activation checks. The healthy frontend image digest is `sha256:37d72d186c5d284af195db561f1d18c19bcc4e6f2e96bde1e0eecfb4c8148f3b`; public/origin build `1796828705095` matches.
- Trailer Feed [PR10](https://github.com/gordo-v1su4/trailer-feed/pull/10) merged as `8b97f5d0e8f95eab073a4ae539fd444c0decadcc`; the API is healthy on that exact revision. Vercel deployment `dpl_52TQ1oPXYfjEeaeqPdzCyGF5dDwH` is promoted at https://www.trailerfeed.video/, combining the accepted owner player/temp-wall UI with the compatibility patch. [Permanent target release/rollback receipt](https://github.com/gordo-v1su4/trailer-feed/blob/19e5391fc6d4118fa9946be2b11e0f1868795310/docs/verification/portfolio-production-release-20261209.md).
- Updated public organization guide returns 200 and contains the implemented Show/type/name/version instructions. Local production-built 1440px/390px guide checks passed without overflow/page errors. Source frontend and Convex are distinct verified deployment surfaces; target frontend and API are also both verified.

## Live private acceptance

The actual owner UI created an ordinary QA project with a Show folder. Its first proposal/upload was `POR_TR100_TRL01`; the original object sealed and processed successfully. Dropping another file onto the card and cancelling retained one version; confirming added v002 on the same asset/code, before review approval. Original filenames remain per version.

Actual version stars persisted independently and automatically reached published target versions. A third private take was rated five without Sync and remained absent from the public target. Source shared metadata filled-field changes and intentional clears reached the target through automatic ordered refresh. Replaying the exact initial confirmation twice and retrying its completed saved batch created no duplicate source jobs or target entries.

Independent public Trailer Feed browser checks used no interception or writes: older take 1 (five stars) became the default hover/open video and exact teal generated poster ahead of newer take 2 (two stars). Labels stayed Take 1/Take 2. Manually selected purple take 2 remained selected and crossed its actual loop. Six captured QA video range requests returned 206; no page errors in that pass. Existing public default wall, canonical 30-second looping playback and 390px posters also passed separately.

A primed exact public QA URL returned 206 with matching www Origin CORS and ETag. Excluding take 2 denied the same URL with 404, including If-None-Match, and durable withdrawal removed it from the target. Restore alone kept the old grant 404 and target entry absent. Explicit Sync again returned 206 through a fresh grant while restoring the same target artifact and take 2 number, with identical original bytes. The old grant stayed404. One initial exclusion request received a transient Cloudflare520 without an origin exception; exact-state readback proved it had not committed, and one captured-version explicit retry returned 200. No blind toggle was used.

All synthetic public entries were then withdrawn and withdrawals completed. The target QA catalog is empty and its tile hidden. The private source QA project is archived, retaining one asset/three versions and its original keys for audit; nothing was purged. Browser/context and temporary auth state were removed. [Sanitized live receipt](production-release.json).

## Original Specimen and ratings migration

The one ordinary Specimen folder under Trailer Feed is now explicitly linked to Show identity `SPE`. The canonical allocator verified no Show, imported asset or declared legacy prefix conflict. A read-only proposal returns `SPE_TR100_TRL01`; no upload or name reservation was made there. The only folder changes are showId/updatedAt. Its existing asset names, codes, filenames and media are unchanged.

All 489 approved eligible baseline assets were migrated in ten batches (nine of 50, one of 39), with fresh raw-data stability checks before each batch. Their current take identities and ratings were retained, including 12 nonzero current ratings;44 unknown historical takes remain unrated. Legacy recovery records remain. All 345 excluded/protected assets, including 327 Blood Rush/BLR assets and 18 archived/missing-current assets, stayed exactly unchanged.

Raw baseline comparisons preserved all 11 original projects,834 assets,1,008 versions and341 folders, apart from the approved rating materialization/recovery fields and the sole Specimen folder metadata delta. All1,008 original storage keys are unchanged. The personal snapshot's added computed feedback fields were distinguished from raw data by comparing the pre-release export with live raw tables.

## Cold storage-range fix and operational safeguards

Fresh QA media exposed a pre-existing Cloudflare cold-cache transformation: signed Range reached the SDK transport but was removed before RustFS, yielding SignatureDoesNotMatch. A unique signed storage query made the probe red on every public range. The same deployed Node requests succeeded through certificate-validated direct Caddy and direct RustFS.

An API-dry-run-validated cache bypass was appended only for the private Review Room bucket on `s3.v1su4.dev`. Existing Stack metadata policy remained byte-for-byte identical; public Trailer Feed/temporary-wall and other buckets are outside the selector. Fresh signed public ranges now pass206; anonymous private-object access remains403/DYNAMIC. TLS, signatures, app code/env, credentials and storage policy are unchanged. [Definition and repeatable operator probe](https://github.com/gordo-v1su4/proxmox-home/commit/b5c1512). The temporary probe copies were removed from the server/container.

Verified backups and previous frontend/API images/deployment IDs are retained. The Review catalog export is root-private mode0600 under `/var/backups/review-room-svelte/pre-show-naming-20261209/catalog.zip`; SHA256 `82eb078f42127fba52f6b3e3bece7dc269538d6a318e136212305f0bf866141d`. Frontend rollback does not roll back Convex/data. Scope, artifact IDs and rollback procedures are captured in `proxmox-home/docs/trailer-feed-service.md` and the vault.

Canonical BWS configuration names `TRAILER_FEED_VERCEL_AUTO_ASSIGN_CUSTOM_DOMAINS` and `REVIEW_ROOM_S3_EDGE_CACHE_MODE` each have one live record with consumer/runbook pointers. Both three-place audits pass (BWS, proxmox-home and vault). No new API token or application credential was needed. Target automatic promotion remains held to protect the owner's uncommitted player work; [TF issue11](https://github.com/gordo-v1su4/trailer-feed/issues/11) owns its future Git integration and restoration. The existing backend updater timer remains inactive/disabled. This does not block the current verified release.

Standards and Spec independent rechecks have zero remaining material findings, including the additional scoped cache-policy/operator-probe change. Local fixtures, real production HTTPS/storage checks and mobile emulation are distinguished above; no physical-device claim is made.
