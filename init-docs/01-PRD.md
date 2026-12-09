# PRD — Video Review App

**Companion to:** `00-Creative-Brief.md` (vision, references, tone) and `02-Design-Spec.md` (UI/UX).
**Audience:** engineering / coding agent (Codex, Claude Code).

---

## 1. Users & roles

```ts
type UserRole = "admin" | "client";
```

- **Admin / creator** — creates projects, chooses project visibility, uploads videos and still images, edits status/tags, sets the banner, toggles downloads, manages folders/folder covers, shares review links, reads and handles feedback. Uploaded asset names/codes are stable ingest metadata, not editable fields.
- **Client / reviewer** — opens a share link or a shared signed-in workspace, watches/scrubs video or inspects images, rates, shortlists, comments, approves or requests changes, and can upload reference/media into the shared project (same upload flow as admins, including destination folder). Downloads only if enabled. Clients do not get production controls such as folder rename/move/cover edit, archive, clear media, or destructive actions.

## 2. Scope

**MVP**
- Project create / list / workspace.
- Project date folders for ingest organization, plus metadata-driven collections for type and review groupings.
- Direct-to-storage upload (presigned), drag/drop batch import for video and image files, bounded parallel uploads, per-file progress, auto thumbnail + video scrub sprite.
- Video grid with the card system; hover scrub on every ready card; right-side viewer/details panel.
- Status + tags + 0–5 rating + shortlist (select) + comments (with optional timecode).
- Still-image drawing markup in fullscreen preview: reviewers/admins can draw colored strokes, undo local strokes, clear, and save the markup back to the asset so it appears on thumbnails.
- Metadata-driven smart views (§4) exposed as tabs.
- Client review page via share link (+ optional passcode).
- Per-asset download via signed URL when enabled.
- Filters/sort over status, facets, tags, dates.
- File-type filtering over review media, starting with video and image assets and leaving room for future document-like types.

**Not in MVP**
- Threaded comments, video/frame-accurate drawing annotations, frame-accurate comment sync.
- Transcoding, proxy generation, batch download.
- Teams/orgs, enterprise permissions, outbound email notifications. The app can still provide an in-app feedback Inbox/digest.
- The full freecut editor/timeline/export surface.
- Browser-local AI scene captions/search unless explicitly pulled forward from §8 Phase C.

**Phase 2**
- Port the freecut scrub engine · browser-local scene captions/search · in-browser contact sheets · saved custom views · version stacks / comparison · approval history · feedback export (CSV/JSON/PDF) · expiring links · per-project branding themes · activity log.

## 3. Stack

SvelteKit · Svelte 5 · TypeScript · **Convex** for metadata and state · S3-compatible storage (**RustFS** on homelab). The grid is the primary media surface; the compact table is an operational view of the same assets. **Default infra:** dedicated App VM frontend, personal self-hosted Convex, and private RustFS (see [docs/adr/001-infrastructure.md](../docs/adr/001-infrastructure.md)). Trigger.dev coordinates Stage 2 media ingest; its workers run FFmpeg on VM100. Do not use `*.convex.cloud` or throwaway S3 buckets unless explicitly opted in.

## 4. Organizing model — metadata-driven, drag optional

**This is the core product decision.** Videos are never *required* to be dragged between columns. They surface into smart views automatically as their `status` and facets change. A board-like grouped display is fine visually, but movement is a side effect of metadata, not a manual chore.

Drag exists only as an **optional shortcut**: dropping a card into a smart-view section simply *sets the field that section maps to* (drop into "Approved" → `status = approved`; drop into "Selected" → `isSelect = true`). Sections that map to a computed facet with no settable field (e.g. "Highly Rated") don't accept drops.

## 5. Data model

The single most important modeling rule: **`status` is one workflow field; everything else that drives a view is a separate facet.** Don't collapse "selected", "highly rated", or "has feedback" into status — they're computed/independent and would corrupt the workflow field. Existing code may still call the table/components `videos`; treat records as review media assets and use `mimeType` to distinguish video from still image behavior.

### Workflow status (exactly one at a time)
```ts
type VideoStatus =
  | "not_started"       // production has not begun / placeholder state
  | "in_progress"       // production work in progress, not ready for client decision
  | "awaiting_review"   // default on upload
  | "needs_changes"     // reviewer decision: changes requested
  | "approved"          // reviewer decision: approved
  | "final"             // admin lock / download-ready
  | "omitted"           // intentionally omitted / mark for delete equivalent
  | "archived";         // hidden from default views
```

### Facets (independent; drive smart views + filters)
- `viewed: boolean` — set true on first play/open.
- `commentCount: number` — `> 0` ⇒ "Has Feedback".
- `feedbackNeedsAttention: boolean` — `true` ⇒ "Needs Attention" and Inbox follow-up.
- `rating: 0–5` — `≥ 4` ⇒ "Highly Rated".
- `isSelect: boolean` — shortlist.
- `annotationStrokes` / `annotatedAt` — optional still-image review markup, stored as normalized vector strokes so the original image blob is unchanged.
- `assetClass: "VID" | "IMG" | "CTX" | "STB"` — video, image, contact/context sheet, storyboard.
- `assetNumber: number` / `assetCode: string` — immutable workspace-wide upload identifier, e.g. `VID_20260623_00001`. Numbers are never reused across projects, even after delete/archive. The visible asset title defaults to this upload code and should not be editable in the review UI.
- Media behavior follows `assetClass` plus `mimeType`: `VID` / `video/*` assets use video playback and scrub controls; `IMG`, `CTX`, and `STB` use still-image rendering even when they share the same card/table/panel components.

### Smart views = a query over status + facets
| View (tab) | Rule | Droppable? |
|---|---|---|
| All | — | — |
| Not Started | `status = not_started` | ✓ (sets `status`) |
| In Progress | `status = in_progress` | ✓ (sets `status`) |
| Awaiting Review | `status = awaiting_review` AND `viewed = false` | — |
| In Review | `status = awaiting_review` AND `viewed = true` | — |
| Needs Attention | `feedbackNeedsAttention = true` | — |
| Has Feedback | `commentCount > 0` | — |
| Selected | `isSelect = true` | ✓ (sets `isSelect`) |
| Highly Rated | `rating ≥ 4` | — |
| Needs Changes | `status = needs_changes` | ✓ (sets `status`) |
| Approved | `status = approved` | ✓ (sets `status`) |
| Final | `status = final` | ✓ (sets `status`) |
| Omit | `status = omitted` | ✓ (sets `status`) |

### Convex schema (sketch)
```ts
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

const status = v.union(
  v.literal("not_started"), v.literal("in_progress"),
  v.literal("awaiting_review"), v.literal("needs_changes"),
  v.literal("approved"), v.literal("final"),
  v.literal("omitted"), v.literal("archived"),
);

export default defineSchema({
  projects: defineTable({
    title: v.string(),
    slug: v.string(),
    clientName: v.optional(v.string()),
    description: v.optional(v.string()),       // client-facing intro / instructions
    bannerKey: v.optional(v.string()),
    brandColor: v.optional(v.string()),        // BRAND ONLY — never the status palette
    downloadEnabledByDefault: v.boolean(),
    nextAssetNumber: v.optional(v.number()),   // legacy project counter; workspace owner now reserves numbers
    createdBy: v.id("users"),
    createdAt: v.number(), updatedAt: v.number(),
    archived: v.optional(v.boolean()),
  }).index("by_creator", ["createdBy"]).index("by_slug", ["slug"]),

  projectFolders: defineTable({
    projectId: v.id("projects"),
    title: v.string(),                         // upload-derived display name; not editable in review UI
    coverImageKey: v.optional(v.string()),     // admin-chosen folder tile cover
    order: v.number(),
    createdBy: v.id("users"),
    createdAt: v.number(), updatedAt: v.number(),
  }).index("by_project", ["projectId"]),

  videos: defineTable({
    projectId: v.id("projects"),
    folderId: v.optional(v.id("projectFolders")),
    assetClass: v.optional(v.union(
      v.literal("VID"), v.literal("IMG"), v.literal("CTX"), v.literal("STB"),
    )),
    assetNumber: v.optional(v.number()),
    assetCode: v.optional(v.string()),
    title: v.string(),
    originalFilename: v.string(),
    storageKey: v.string(),                    // object key only — no blobs in Convex
    thumbnailKey: v.optional(v.string()),
    spriteKey: v.optional(v.string()),         // scrub sprite sheet (Phase A)
    analysisStatus: v.optional(v.union(        // Phase C
      v.literal("none"), v.literal("queued"),
      v.literal("processing"), v.literal("ready"), v.literal("error"),
    )),
    mimeType: v.string(),                      // video/* or image/*
    sizeBytes: v.optional(v.number()),
    durationSec: v.optional(v.number()),        // video only
    width: v.optional(v.number()), height: v.optional(v.number()), fps: v.optional(v.number()),
    // workflow
    status,
    // facets
    viewed: v.boolean(),
    rating: v.number(),                        // 0–5, 0 = unrated
    isSelect: v.boolean(),
    commentCount: v.number(),
    feedbackNeedsAttention: v.optional(v.boolean()),
    feedbackAcknowledgedAt: v.optional(v.number()),
    annotationStrokes: v.optional(v.array(v.object({
      id: v.string(),
      color: v.string(),
      width: v.number(),
      points: v.array(v.object({ x: v.number(), y: v.number() })),
    }))),                                   // still-image review markup, normalized 0..1
    annotatedAt: v.optional(v.number()),
    // misc
    tags: v.array(v.string()),
    downloadEnabled: v.boolean(),
    order: v.number(),                         // manual sort within a view
    uploadedBy: v.id("users"),
    uploadedAt: v.number(), updatedAt: v.number(),
    approvedAt: v.optional(v.number()),
  })
    .index("by_project", ["projectId"])
    .index("by_project_folder", ["projectId", "folderId"])
    .index("by_project_status", ["projectId", "status"])
    .index("by_project_uploadedAt", ["projectId", "uploadedAt"]),

  comments: defineTable({
    videoId: v.id("videos"),
    projectId: v.id("projects"),
    authorName: v.string(),
    authorRole: v.union(v.literal("admin"), v.literal("client")),
    body: v.string(),
    timecodeSec: v.optional(v.number()),       // optional pinned playhead
    createdAt: v.number(),
  }).index("by_video", ["videoId"]).index("by_project", ["projectId"]),

  commentReactions: defineTable({
    commentId: v.id("comments"),
    videoId: v.id("videos"),
    projectId: v.id("projects"),
    appUserId: v.id("users"),
    emoji: v.union(v.literal("thumbs_up"), v.literal("thumbs_down"), v.literal("fire"), v.literal("heart")),
    createdAt: v.number(),
  }).index("by_comment", ["commentId"]).index("by_project", ["projectId"]),

  videoScenes: defineTable({                   // Phase C: browser-local Analyze output
    videoId: v.id("videos"),
    projectId: v.id("projects"),
    startSec: v.number(),
    endSec: v.optional(v.number()),
    caption: v.string(),
    thumbnailKey: v.optional(v.string()),
    embeddingKey: v.optional(v.string()),      // optional sidecar if stored outside Convex
    createdAt: v.number(),
  }).index("by_video", ["videoId"]).index("by_project", ["projectId"]),

  reviewLinks: defineTable({
    projectId: v.id("projects"),
    token: v.string(),                         // unguessable
    passcodeHash: v.optional(v.string()),
    canDownload: v.boolean(),
    expiresAt: v.optional(v.number()),
    createdAt: v.number(),
  }).index("by_token", ["token"]).index("by_project", ["projectId"]),

  users: defineTable({ name: v.string(), role: v.union(v.literal("admin"), v.literal("client")) }),
});
```
Function surface is the obvious CRUD over these tables (`projects.*`, `videos.*`, `comments.*`, `reviewLinks.*`) plus the transitions in §6 — no need to enumerate each.

## 6. Interaction logic (auto-transitions)

Keep status changes tied to *decisions*; let facets carry everything else. On reviewer action:

- **First play / open** → `viewed = true`. No status change.
- **Comment added** → insert comment, `commentCount++`, set `feedbackNeedsAttention = true`. No forced workflow status change; comments surface in "Needs Attention", "Has Feedback", and the in-app Inbox.
- **Comment completed** → admin can mark individual comments complete, Frame.io-style. When all comments on an asset are complete, set `feedbackNeedsAttention = false`; reactions remain a small fixed emoji set for quick acknowledgement.
- **Table note display** → the table is an action board, not a raw chat log. Prefer open notes from the other side; collapse extra history behind an "N more notes" affordance when expanded behavior is added. Status and shortlist are editable in the table; a change on a multi-selected row applies to every selected item. Feedback remains read-only here.
- **Rating set** → store `rating` (surfaces in "Highly Rated" at ≥4).
- **Shortlist toggled** → `isSelect = !isSelect`.
- **Still-image markup saved** → store normalized vector `annotationStrokes`, set `annotatedAt` when non-empty, and render the saved marks on fullscreen preview plus image thumbnails. This does not alter the original image blob.
- **Approve** → `status = approved`, `approvedAt = now`. Set from the card status control.
- **Request Changes** → `status = needs_changes`. Set from the card status control.
- **Omit** → `status = omitted`, `markedForDeletion = true`. Admin extra; replaces a separate mark-for-delete control. Leaving Omit clears the flag.
- **Delete selected** → owner permanently deletes checked assets from Actions after a confirmation that names the selection. Cancel retains them. Delete removes all versions, feedback and publications; published links stop working and showcase references are removed. RustFS originals and derivatives are cleaned through a durable retry queue. Processing/replacement uploads must finish before deletion; mixed-project selections are rejected atomically. Archive remains the recoverable alternative. Distinct from Clear media (archive all project media).
- **Admin override** → may set any `status`, or drag a card into a droppable section (§4) to set the mapped field.

Defaults on upload: `status: "awaiting_review"`, `viewed: false`, `rating: 0`, `isSelect: false`, `commentCount: 0`, `feedbackNeedsAttention: false`, `downloadEnabled: project.downloadEnabledByDefault`.

Folders: `projectFolders` supports a nested hierarchy through optional `parentFolderId`, separate from asset versions and blob identity. Uploads use the selected real folder or project root; dates remain metadata and an immutable asset-code component. Dailies/date folders are explicit admin choices. `VID` / `IMG` / `CTX` / `STB` drive Videos, Images, Contact Sheets, and Storyboards views scoped to each folder. Browsing a real folder includes media stored directly in it and in all descendant folders in the same project; folder badges and media-type counts use that same scope. Project root continues to include the whole project. Uploads still target only the selected folder; browsing never moves or copies media.

### Show naming, versions and destination delivery — agreed design, implementation pending

Projects and real folders can explicitly represent a Show or remain ordinary organizational containers. A show's location in the hierarchy does not determine its abbreviation. Creating a new Show must automatically assign a three-letter uppercase show abbreviation that is not assigned to a different show anywhere in the workspace. Specimen uses `SPE` when available. The creator supplies the show name; the application assigns the abbreviation. Another project/folder representing the same show retains that show's identity and abbreviation.

The Trailer Feed project is an organizational container for multiple shows and contributes no prefix to their production codes. Blood Rush can be represented by a top-level show project; Specimen can be represented by a show folder inside the Trailer Feed project. Both use the same show-based naming rule.

Dropping videos into a show folder must confirm their production naming before ingest creates the named deliverable. The folder supplies the show abbreviation. For a new manually uploaded whole-work video, first ask "Is this a trailer?" with Yes/No: Yes selects Trailer, No selects Episode. Generate a proposed name, then ask "Use this name?"; Yes confirms, while No permits editing the proposal or cancelling. Trailer naming uses a trailer identifier and trailer deliverable number: the agreed Specimen example is asset code `SPE_TR100_TRL01`, with version `v001` displayed separately. Episode naming uses season/episode identity and the episode-cut deliverable code, for example `SPE_EP101_EPC` for season 1, episode 01, with version `v001` displayed separately.

The show abbreviation alone does not identify the production kind or trailer/episode context. A destination or organizational container named Trailer Feed must not silently classify every uploaded video as a trailer or invent `TR100`. Inherit the explicit show identity and any already-declared production context; the trailer Yes/No answer selects the name generator. Missing identifiers are proposed as editable defaults in the name-confirmation step. This is one naming flow across show locations, independent of the eventual destination app. The two-choice manual whole-work prompt does not replace imported shot/reference naming or the generic version behavior of existing cards. Approved defaults: initial trailer context `TR100`, next unused deliverable number `TRL01`, `TRL02`, etc.; Episode season 1 and the next unused episode number beginning at 01. Batch drops preview each file's name and target before upload; new-asset versus sequential-version assignment and order are explicit.

The drop prompt distinguishes a new asset from a new version of an existing asset. A new version targets the existing asset, retains its asset code and card, and receives the next version number in that card's version menu. A new asset has its own code and card, starting at `v001`. Dropping a file directly onto a card must offer confirmation naming the target asset and next version, for example: "Add this file as version 2 of SPE_TR100_TRL01?" On confirmation, the take identifier becomes `SPE_TR100_TRL01_v002`; `TR100` and `TRL01` do not change. This uses the neutral term version for shots, scenes, sequences, trailers and other production kinds. Cancelling the confirmation leaves the existing asset unchanged and does not silently import the file elsewhere.

Review Room holds canonical media and metadata regardless of review stage. A destination references the selected canonical asset/version; publishing must not re-upload the same media to another app's storage or require a duplicate asset in an intermediate Review Room folder. The Trailer Feed project in Review Room organizes source media; it is not a required staging destination for material already held in a movie/show project. Show identity, production code and source-version identity remain stable across destination references.

Trailer Feed is the owner's portfolio/presentation app. Review Room owns the decision about which exact takes represent the owner's work online. The owner may publish several acceptable versions while keeping other usable or unfinished takes private. A take need not be excluded, poorly rated or deleted to stay out of the portfolio. Publishing is independent of rating and review approval; a high rating or a ready media file never opts a version into publication.

Provide controls in Review Room to publish/sync selected exact versions and to remove a selected published version from Trailer Feed while retaining its usable source take, rating and metadata. Publication intent and delivery progress are distinct: pending/failed sends or withdrawals must not be shown as completed. Automatic metadata/rating refresh applies only to versions still selected for publication; an edit must not republish a deliberately withdrawn take.

Trailer Feed presents the selected work, supports browsing/sorting and reliable video playback, and includes its Ideas section. Its Upload action opens Review Room. The owner manages source uploads, review metadata, ratings, exclusions and portfolio selection primarily in Review Room; Trailer Feed consumes the resulting selection and shared metadata.

The user-selected entry point is the existing Publish & share → Destinations → Trailer Feed flow, with an explicit send/sync confirmation. Add a Send to shortcut for selected cards and folder actions that opens this same workflow with the source scope/versions preselected. Preserve create/connect target and saved-delivery behavior. The system automates delivery after confirmation; show assignment, uploads and approval alone do not initiate publication.

Each asset version has its own integer rating from 0 to 5; 0 is unrated. Switching versions on a card displays and edits the selected version's rating; rating one take must not change another take's stars. Multi-selected rating actions capture the versions displayed when the action begins. Edits retain that exact version identity and reject a stale revision instead of overwriting newer feedback. New versions start unrated. A take's rating and its don't-use/exclusion choice are separate signals, independent of asset workflow status and canonical source media. The owner-approved migration copies an existing card's rating to its current version only; older versions start unrated. Retain the legacy rating and the original current-version identity for recovery until migration is verified. Migration is repeatable and must capture that record before a current-version change or another take replaces the card projection.

Exclusion marks an unusable/bad take, such as one with broken continuity; a merely less-preferred take remains available and receives its own subjective rating. An excluded take is ineligible for Trailer Feed entirely, regardless of its rating. Block sending an excluded version and omit it from destination take lists, thumbnails, hover previews and all playback. Excluding an already-synced version automatically delivers its withdrawal to Trailer Feed and recomputes the default take/poster from the remaining eligible synced versions. Remaining take numbers stay stable: excluding takes 3 and 4 leaves 1, 2, 5, 6, 7 rather than renumbering the survivors. Preserve the canonical version, rating and history in Review Room until an explicit deletion; exclusion alone does not delete media. Source delivery controls show that the version is excluded and cannot be synced, and must distinguish pending/failed withdrawal from confirmed destination removal.

Restore makes an excluded take eligible again; Sync again returns it to Trailer Feed under its original take number and in its original relative position. It must not create a new take number or append a duplicate. If a show has no eligible synced takes left, hide its tile from Trailer Feed while preserving the show and source media in Review Room. A restored/resynced eligible take makes that show visible again.

Destination delivery must carry the shared metadata and the exact selected version's rating. After initial publication, edits to those shared fields and that version's rating automatically update the destination; this includes changes to populated fields, not only filling blanks. Preserve existing exact-image consent: newly linked reference images remain private until an explicit reference-publication confirmation, while automatic updates reuse already-granted references. Sending a new media version remains an explicit Publish/Sync action. Review Room is the primary editing surface for this workflow, while source-app-managed metadata from Creative Studio Pro must retain a clear ownership policy.

In Trailer Feed, use the highest-rated available synced, non-excluded take as a show's default/main playing video. Ratings are metadata for choosing that default; Trailer Feed does not need visible star controls. The small numbered take thumbnails across the top of the hovered/open video retain their existing order and numbering; rating changes must not reorder that strip. For example, take 4 may be the default playing video while the thumbnail strip remains 1, 2, 3, 4, 5. Rating updates must recompute the default take. This rule is independent of Review Room's manually chosen current version. For tied highest-rated takes, preserve the existing default-selection behavior within that tied group. If all ratings are equal or no takes have ratings, preserve the existing default across the whole group. Do not introduce a new earliest/latest preference or change the thumbnail order to break ties. Whether to also rank shows on the main feed remains an open choice.

Playback loops the selected take; reaching its end does not advance to another take. A viewer can select a numbered thumbnail to switch takes, and that chosen take then loops. Ratings determine the initial/default selection, not a sequential autoplay order. Keep a viewer's active selection stable during that player session; updated ratings affect the default for a subsequent opening rather than interrupting or replacing the currently playing take.

The same default take supplies the show's main-feed tile thumbnail/poster and its initial hover/open playback. A rating-driven change of the default take must keep that tile image and default playback matched to the same version. This does not reorder or renumber the small take thumbnails inside the player.

Expose delivery status for the exact selected asset version outside the publishing dialog, with an easy Sync action for eligible unsynced versions and Retry for failures. Distinguish unsynced, pending/syncing, synced, failed and disconnected states. A folder's connection indicator describes its destination relationship; it does not certify that every asset/version is synced. Showing an older synced version must not mark an unsynced newer version as synced.

The owner approved the naming/batch defaults, current-take-only legacy rating migration and upload, feedback/publication and receiver/player test seams. Implementation is tracked by GitHub umbrella review-room-svelte#40 and its four child issues; independent work runs in isolated checkouts. Preserve existing wall tile order, imported codes, source-app structural locks and private/raw metadata. Direct delivery authorization is separate from folder management. Existing unclassified scopes keep their current behavior until explicitly designated as shows; the feature does not bulk rename existing assets or migrate Blood Rush. Runtime verification and authorized production release remain required before describing these planned behaviors as live.

### Creative metadata

Creative metadata belongs to an exact `assetVersions` record: model, prompt, production notes, source label/creation timestamp, release fields and typed custom fields. Owner edits use explicit Save with revision conflict protection; another session observes saved data on reload. A model dropdown preserves imported names and permits custom names. Grid and reference attachments identify exact image versions in the same authorized project; previews never float to a replacement image. Version selection retains session drafts separately. Imported metadata is backfilled once into this normal model while retaining the private raw import archive and preserving deliberate empty edits. Originals remain immutable. Scoped agent metadata reads expose version identity and creative fields without storage keys or signed URLs.

Collections / bundles: folders are not the only way to gather assets. Type collections are automatic from `assetClass`; later custom bundles/playlists can be saved metadata views based on tags, selected assets, reviewer, client cut, or delivery purpose. An asset can appear in many collections without moving out of its assigned real folder.

Folder removal: deleting a real `projectFolders` entry must force an admin choice for its contents. **Move media to Project root** clears `folderId` and keeps the assets visible in root plus smart folders. **Archive media** clears `folderId`, sets `status = archived`, and removes those assets from the default workspace, client review, and smart-folder counts. Smart folders themselves are metadata views and cannot be deleted, renamed, or used as physical destinations. A folder containing subfolders must have those subfolders moved or removed first; removal never orphans children.

## 7. Storage

S3-compatible behind a thin abstraction so RustFS today swaps to R2/S3/MinIO later. Presigned URLs for up/download; **secret keys stay server-side** (Next.js route handler), never in client or Convex calls. Convex stores only keys + metadata. Path-style addressing for RustFS.

```
S3_ENDPOINT=
S3_REGION=
S3_BUCKET=
S3_ACCESS_KEY_ID=
S3_SECRET_ACCESS_KEY=
S3_FORCE_PATH_STYLE=true
```
Helpers: `createPresignedUploadUrl`, `createPresignedDownloadUrl`, `getSignedUrl`, `deleteObject`.

### Stage 2 automation contract

The owner can issue and revoke HTTP credentials. Each credential carries an
allowed action list and an optional project scope. Convex stores its digest,
expiry, revocation state and per-command audit attribution; the plaintext key
is shown only when issued. Project/folder write requests require an
`Idempotency-Key`. Reusing a key with the same request returns the same ID;
reusing it with different content is an error. The signed-in UI and HTTP
commands call the same Convex project, folder and upload helpers.

The HTTP client can create/edit projects and folders, start an upload session,
PUT the original and JPEG poster directly to RustFS with short-lived URLs,
complete the session after server verification, and read a job's status. The
session binds a scoped credential, project and optional folder. Completion
returns stable asset and job IDs; the asset stays private and defaults to
`awaiting_review`. Only an explicit owner publication can expose an approved
version. If Trigger is unavailable, completed upload state and a queued job
remain in Convex for retry.

## 8. Media ingest, playback, and analysis

This is the strongest FreeCut influence, but only the parts that serve review. The review app needs instant browsing, hover scrub, and responsive playback; it does **not** need a timeline, compositing surface, edit tools, or export pipeline.

### Phase A — MVP review media path
- Upload supports drag/drop and file picker, accepts many videos or still images at once, and runs bounded parallel uploads so a 20–30 asset batch starts populating quickly.
- Current live transport is a single direct PUT per original and preview, capped at 90 MiB per original; multipart upload is not supported. Storage authorization lasts 15 minutes within a one-hour upload session. Retrying renews authorization for the same captured project/folder/asset session and replays a completed receipt instead of creating another version or job. Expired/cancelled sessions must be confirmed terminal before starting that file again.
- Live upload batches and video replacements share the Imports queue, with at most two active preparations/transfers. One failure leaves successful files and remaining work intact; Retry targets only the failed/cancelled file. Cancellation aborts transfer and closes the pending session; once server verification begins, await its authoritative receipt. Upload receipts enter the current workspace without reloading, retaining active review and comment drafts while worker readiness updates normally. Uploading never grants destination publication or synchronization.
- Create Convex metadata as soon as upload completes; set `processingStatus = processing`; the grid should show useful progress/processing states instead of waiting for all media work.
- Full playback uses native HTML5 `<video>` through the authorized private media proxy (delivery and revocation policy: ADR 001). Media remains gated until both asset and current version are ready.
- Still images use the same asset card, review, rating, shortlist, comment, approval, and download paths. They render as signed `<img>` previews, have no duration/sprite/timeline, and skip ffmpeg preview refresh.
- Current card hover scrub uses the native original and a bounded browser frame cache. The visible poster uses the current version’s `posterKey`; generated sprite sheets are not consumed by the current owner UI. Sprite-based scrubbing remains future work.
- If local object URLs are available during the upload session, use them for immediate admin-side preview while the RustFS upload/worker finishes. Persist only object keys and metadata.

### Phase B — FreeCut-style review preview engine
Port the FreeCut preview stack behind `VideoPlayer` / `VideoCard` interfaces:
- pooled native `<video>` elements by source URL (`VideoSourcePool`) for fast reuse;
- `requestVideoFrameCallback` where available for playback/drift correction;
- Mediabunny / WebCodecs workers for decoder prewarm, filmstrip/contact-sheet extraction, and frame extraction;
- OPFS/browser cache for generated previews and analysis sidecars;
- WebGPU upload/render path where it helps (`copyExternalImageToTexture` style), with graceful fallback to native video/canvas.

Keep this as a review-media module. Do not vendor the whole FreeCut editor.

### Phase C — Browser-local Analyze / scene captions
Optional but highly desirable: adapt FreeCut's Analyze flow for review search and smart browsing.
- Sample frames every few seconds, run a local VLM in a worker, and create `videoScenes` with time ranges, captions, and optional thumbnails.
- Keep Analyze separate from preview rendering: frame capture can use video seek + `OffscreenCanvas` + image blob → model worker; preview rendering can stay sprite/native/WebGPU.
- Prefer public model assets and local browser compute so reviewers/admins do not need a Hugging Face API key.
- UI output: a Scenes tab/list with caption rows, thumbnails, timecodes, search, and click-to-seek. It supports review, not editing.

## 9. Access & sharing

Dashboard access is account-gated first: only users allowed to sign in can reach projects. Project visibility then controls which signed-in users can open a dashboard project:
- **Private** — default. Only the owner can open, edit, upload, share, archive, or delete.
- **Shared** — owner plus explicit project members or access rules can open it. Rules can target an exact email (`person@example.com`) or a domain (`*@studio.com`). Shared signed-in clients can review, rate, shortlist, comment, and upload media (including into a references folder or any existing destination folder) using the same upload flow as admins. Folder create/rename/move/cover, archive, clear media, and destructive production controls remain admin-role only even if a project is broadly shared.
- **Workspace** — every signed-in app user can open, review, and upload into the project. Owners still control access settings, review links, archive, and destructive actions; non-owner viewers do not get folder management or destructive edit/delete controls.

Clients without dashboard accounts still reach a project through `reviewLinks.token` (optionally passcode-gated, optionally expiring). Capture the reviewer's display name when they first act. Review links are separate from workspace visibility and remain owner-managed.

## 10. Routes

```
/                                      → redirect to /dashboard
/dashboard                             → admin project list
/dashboard/projects/new                → create project
/dashboard/projects/[projectId]        → admin workspace
/review/[token]                        → client review page
/api/storage/presign-upload            → presigned PUT
/api/storage/presign-download          → presigned GET
```

## 11. Build order (for the agent)

1. **Inspect reference repos** (`freecut`, `pindeck`, `project-stack-structure`) for folder structure, conventions, and reusable playback/upload utilities. Don't over-integrate.
2. **Scaffold** — Next.js + TS + Tailwind + shadcn + Convex; app shell; env loading.
3. **Convex data model** (§5) + CRUD + the transitions in §6.
4. **Storage** — abstraction + presign routes; test against local RustFS.
5. **Admin workspace** — project header/banner, drag/drop upload dropzone, video grid + hover-scrub card, filters, right-side panel shell.
6. **Player + details panel** — center viewer for playback; inspector is comments + fields. Rating, shortlist, and status live on the card.
7. **Comments** — composer + list + optional timecode capture.
8. **Client review page** — `/review/[token]`, simplified panel, card status (Needs review / In progress / Needs changes / Approved).
9. **Smart views** — tab bar with counts (§5 table); optional grouped (stacked) display reusing the card; optional drag-to-set on droppable sections.
10. **Polish** — responsive, loading/empty/error states, upload progress, panel transitions.
11. **Phase B/C ports when ready** — FreeCut preview engine first, then browser-local Analyze scenes/search.

Build A→B per phase; each step should run before the next.

## 12. Acceptance criteria

MVP is done when:
1. Admin creates a project and uploads videos/images to RustFS via presigned URLs; metadata lands in Convex.
2. Admin can drag/drop a batch of media files; each file shows progress and appears in the workspace as soon as its metadata is ready.
3. Uploaded assets appear as polished cards in a grid; images show thumbnails and videos show thumbnail + hover scrub preview.
4. Selecting a card opens the right-side viewer; playback and scrubbing feel instant (Phase A).
5. Client (link only, no account) can rate, shortlist, comment (with optional timecode), and set card status (Needs review / In progress / Needs changes / Approved).
6. `status` and facets update per §6; smart-view tabs reflect the changes live across sessions.
7. Filtering/sorting over status, facets, tags, and dates works and matches the grid.
8. Download works when enabled (signed URL).
9. The interface reads as a presentable client portal — not a spreadsheet or a drag-required Kanban board.
