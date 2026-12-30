# Design Spec — Video Review App

**Companion to:** `00-Creative-Brief.md` (north star, references, tone) and `01-PRD.md` (data model, logic).
**Audience:** senior product designer. Vision and tone live in the brief; this doc is screens, behavior, and the visual system.

---

## 1. Screens

### A. Admin dashboard — project list
Top nav, "Projects" title, "New project" CTA, and a grid of project cards. Each card: banner/thumbnail, title, client name, media count, count awaiting review, count with feedback, last updated, visibility status (Private, Shared, Workspace, or Shared with you). Each card reads as a client-facing collection, not a task-list row. Clean, premium, not dense.

### A1. Admin inbox — feedback digest
Sidebar Inbox shows a simple in-app digest of review notes grouped by project and day. Each digest item shows the project, date, asset code, reviewer, comment body, optional timecode, and whether the related asset still needs attention. It is not a chat app and does not create one noisy message per note; it summarizes feedback and links back to the project.

### B. Admin workspace — the most important screen
- **Release version** — show a muted VER label immediately below the V1su4 workspace switcher. The number matches the GitHub release tag. Hover reveals the complete build identifier.
- **Status changes** — show the owner's choice immediately. Rapid updates to one asset keep the latest choice. If saving fails, restore the confirmed status and show an error.
- **Space to play** — selecting a video leaves it paused. Space toggles playback from its selected card, name, table entry or viewer. Text entry and other controls retain their normal keyboard behavior.
- **Project header / banner** — banner image, title, client name/description, "Access," "Share review link," "Upload." Makes the page feel like a portal. Owners use Access to choose Private, Shared, or Workspace visibility and to add exact email or domain rules; non-owners see view/edit affordances based on role.
- **Smart-view tab bar** (§4) directly under the header, with live counts.
- **Stable filter navigation** — switching All media, Videos, Images and Shortlist keeps the title, filter row and media toolbar at the same vertical positions. Omit the generic folder-selection hint. A supplied client name/description retains its layout space in filtered views, and the project banner frame stays consistent across these views.
- **Destinations** — an owner-only sidebar section opens Trailer Feed independently of the media filters. Choose project or folder scope and explicitly create or connect a target; a name collision offers the existing target or a changed name. Show exact version IDs/numbers, source metadata, ordered image/grid references and public-publication consent before confirmation. Save and display durable Syncing, Synced, Failed and Disconnected delivery states; retry failed batches without losing their original selection. Uploading media never confirms publication. A verified target removal exposes Sync again for that exact source version; show its image/metadata preview and require fresh public-publication consent before reactivating it. Unverified disconnection and deleted sources cannot be reactivated. After source deletion, distinguish immediate source revocation from durable target-removal delivery: show pending/retrying versus confirmed completion for deleted videos and image references, including a controlled delivery error.
- **Toolbar** — search, filter, sort, thumbnail-size toggle, optional "Selected only." Light, never cluttered. Do not put destructive or bulk status-reset actions in this toolbar.
- **Content** — opening a project or folder shows its scoped media grid directly. Immediate subfolders and media-type choices occupy at most one compact, horizontally scrolling navigation row above the media; do not render a wrapping grid of oversized folder artwork.
- **Folder navigation** — the existing app sidebar shows the project root plus expandable nested project folders.
- **Right-side viewer/details panel** (§5) — opens on card select.

### C. Client review page (`/review/[token]`)
A calmer, stripped subset of the workspace. Header with banner, title, a one-line instruction, optional client name / due note. A clean grid showing thumbnail, title, rating control, comment count, and a card status control (Needs review / In progress / Needs changes / Approved) — no admin metadata. Same viewer panel, simplified to: player, comments, and fields. Rating and shortlist live on the card (and in Fields); status lives on the card. The client never sees the workflow extras (Final, Omit) — only the review statuses.

## 2. Admin vs client

Same components, different surface. **Admin** adds: edit status/tags (status on the card, including admin extras), share link, download settings, folder create/rename/move/cover controls, delete/archive, advanced filters, internal metadata. Uploaded filenames/asset codes are read-only ingest metadata. **Client** sees: watch, rate, shortlist, comment, set card status (Needs review / In progress / Needs changes / Approved), upload media into the project (same destination-folder upload flow), table/grid/review views, download-if-allowed. Clients cannot permanently delete and do not see Omit. Client UI is quieter and uses human labels, never internal status strings.

## 3. Views — trimmed for MVP

Don't design four heavyweight layouts. The card and the right-side panel carry the product; views are arrangements of the same cards.

- **Grid (default, MVP)** — responsive cards, small/medium/large sizing, hover scrub affordance, clear selected state, good empty/loading states. Most-used view.
- **Review / focus (MVP)** — large player with prev/next, metadata, comments, actions; implemented as the *expanded state of the right-side panel*, not a separate screen. Optional filmstrip of nearby videos.
- **Image fullscreen markup (MVP)** — double-clicking a still image opens a fullscreen review surface with compact drawing controls. Keep it minimal: color swatches, brush size, undo, clear, save, rating, shortlist, and close. Saved strokes render over the image and appear on its grid thumbnail with a red pen indicator.
- **Focused review (MVP)** — double-clicking a media card gives the asset the main workspace, hiding the explorer and project navigation. Keep the same player mounted so playback and position survive expansion. Project → folder → asset breadcrumbs provide a return to the unchanged folder selection and filters. An explicit Expand review control supports keyboard and touch users. Notes & info toggles the feedback inspector; Return to folder or Escape restores browsing.
- **Grouped (optional, low cost)** — the smart views rendered as stacked sections (each a wrapping row of the *same* cards). Communicates "generated from metadata," not a board. Avoid column-and-drag as the primary metaphor; drag is the optional override from PRD §4.
- **Table (MVP / operational)** — compact ShotGrid/FTrack-style production view powered by TanStack Table. Shows thumbnail/latest visual, asset code/name, asset class, a status dropdown (same card statuses, including admin extras), shortlist bookmark, review attention state (read-only), rating, note count, and latest note. Changing status or the bookmark on a multi-selected row applies to every selected item. Feedback is not edited here. At project root, Table is the all-project action board; folder and smart-folder selections narrow it. Prefer fitting the working columns in the available width over a wide spreadsheet scroll.

## 4. Smart-view tabs

A horizontal tab bar under the header, each with a count badge, filtering the grid. These are saved views, not project-management columns.

```
All 42 │ Awaiting Review 18 │ In Review 6 │ Has Feedback 7 │ Selected 5 │ Highly Rated 9 │ Needs Changes 2 │ Approved 3 │ Final 1
```
Tab definitions and which ones accept drops are in PRD §4–5.

## 5. Right-side viewer / details panel

The second-most-important component after the card. Collapsible, integrated into the dark workspace — **not** a white modal.
- **Contents:** Comments and Fields only. The player lives in the center viewer. In desktop side-by-side layouts, the viewer follows page scrolling with 16px of space above it, so previews remain visible while browsing long collections or metadata. Taller viewers scroll within the available viewport height. Comments is the thread and composer. Fields holds metadata, rating, and shortlist. File metadata displays the uploaded filename as a read-only **Original filename** field. Status, stars, and bookmark stay on the card (and rating/shortlist also appear in Fields). Do not put Approve / Request Changes, Mark for delete, or Delete video in this panel. Omit is a status (red). Permanent delete is **Actions → Delete selected** after multi-select, distinct from Clear media (wipe all). Do not duplicate the uploaded asset name in a form field.
- **Selected asset deletion:** the selected-assets bar exposes Actions → Delete selected to the owner, including when one clip is checked. The confirmation lists the captured clip names, explains permanent removal and publication impact, and offers Cancel and Delete permanently. Keep it open with an error when deletion fails, disable repeated submission while pending, and remove only successfully deleted assets while retaining the current project and collection.
- **Selection toolbar:** keep one row at every explorer width. Hide text labels below 620px of pane width, retaining named icons and desktop tooltips. Selection count remains announced to assistive technology; checked cards carry the visible state. Show Select all once, not both above and below selected actions. Shortlist is one bookmark toggle: remove when every checked asset is shortlisted, otherwise add the whole selection. Status and rating share a bounded, scrollable Review menu with neutral highlights; tags use a compact 32px field. Phone layouts keep 44px toolbar targets. Selection and shortlist accents use teal. Card selection uses a compact square teal checkbox with a check mark; the shortlist overlay matches the 16px Shortlist toolbar icon. Table checkboxes use teal as well.
- **Review navigation:** playback mode (Once / Loop / Order) sits alongside Previous / Next below the player, outside the video's native transport and title. Narrow players move frame stepping and restart into a More playback controls menu to keep transport on one row. Desktop pane dividers have 4px visible grips and 14px pointer targets. Hovering anywhere along a boundary moves the grip to the pointer height; dragging locks its height until release. Both dividers retain keyboard resizing, and focused review can resize viewer / feedback independently without changing the browsing layout.
- **States:** closed (grid full width) · open (grid left, panel right) · expanded (player dominant) · optional fullscreen playback.
- **Volume:** keep a compact 0–100% slider beside Mute in the video transport, including narrow and fullscreen players. Support pointer, touch, and native slider keyboard controls. Mute preserves the selected level; unmuting after zero restores the last audible level.
- **Review controls:** desktop action buttons use the same 28px height, 11px medium-weight text, restrained surface, and 6px gaps. The desktop viewer stops resizing at 660px; layouts stack when the library/viewer/inspector minimum widths cannot fit. At phone widths (760px and below), use consistent 44px controls: shortlist/rating row, equal-width decision buttons, then full-width playback/navigation. Version numbers use a borderless dropdown trigger with a chevron; retain the teal current-take indication. Compact headers group Exclude/Restore and Copy in Actions.
- **Expanded sizing:** expanding the panel uses the same centered 75%-of-viewport footprint as the video quick preview. The complete player, timeline, and playback controls must fit inside the visible panel before metadata scrolling begins; preserve the media aspect ratio with letterboxing when necessary instead of making the user scroll to see the top or bottom of the frame.
- Smooth, fast open/close. Prefer this panel and drawers/popovers over blocking modals everywhere.

## 6. Video card — the core object

**Priority hierarchy:** thumbnail → title → status/review state → rating/select/approved → tags/comments → secondary metadata. Small cards show less; large cards show more. Never overcrowd.

**Shows:** thumbnail or scrub frame; optional duration/type label; title; a Status footer with the current review state as a colored badge (Needs review / In progress / Needs changes / Approved); tags; rating; comment count; selected indicator; optional download icon. Clicking Status on the card changes the decision in place. Approved is a status, not a second control.

**Hover scrub:** horizontal pointer movement uses the prepared ten-frame thumbnail sprite immediately. Hover never loads or seeks the original video; missing or failed sprites retain the poster until the prepared preview is available. It should feel like FreeCut's media grid: no popover, no heavy player chrome, just quick visual inspection. Still images do not show a scrub cursor. If the preview is still processing, keep the thumbnail/processing state stable.

**Image markup:** still-image cards render saved drawing strokes over the thumbnail and show a small red pen indicator when markup exists. The pen opens the fullscreen markup view; the original image remains unchanged.

**Video review:** single-click opens the side viewer. Double-click opens focused review; the folder breadcrumb returns to browsing without clearing its selection or filters.

**Planned version-drop and delivery controls:** dropping a file onto an existing card opens a confirmation naming the target asset and its next version; use wording that works for every production kind. Near the selected version, show a small labelled destination-state marker and an eligible Sync/Retry action using existing control and semantic-color tokens. Keep selection highlighting separate from delivery state. The product rules and outstanding choices are in PRD §6, Show naming, versions and destination delivery.

**Version-specific stars:** selecting another version changes the rating shown by the card and review controls to that version's own rating. Editing those stars targets that selected take, including when a save finishes after the user switches versions. Multi-selected rating actions capture each checked card's displayed version. See rating rules and the approved migration in PRD §6.

**States to design:** default · hover · selected · viewed · commented · approved · needs-changes · uploading · processing-thumbnail · error/missing.

**Scrim treatment (important):** thumbnails vary wildly in brightness and hue, so a grid of them can read as chaotic against neutral chrome. Apply a consistent subtle bottom gradient scrim behind on-thumbnail text/pills and keep pill styling uniform, so the grid stays calm no matter what's in the frames.

## 7. Review actions — a deliberate hierarchy

Four signals exist, but they are **not** peers. Show the hierarchy in the UI so the client always knows which action "counts":
- **Rating (0–5)** — a quiet preference signal. Minimal: clean stars, dots, or a small segmented control. Not playful hearts.
- **Shortlist / Select** — a quiet "this is a pick" toggle.
- **Status on the card** — *the* decision. Needs review, In progress, Needs changes, and Approved share one dropdown on the card. Admin extras (Not started, Final, Omit) sit under More. Omit is red and replaces mark-for-delete. The inspector is comments and fields.

A heart/favorite may exist as an internal admin marker, but client-facing language stays professional.

## 8. Comments

Simple and fast: a box, an "Add comment" button, and an optional "use current time" toggle for video that pins the comment to the playhead and seeks back on click. Still images hide the time toggle. List below with author initials, name, production/reviewer color, and time when applicable. Comment count appears on the card; an asset with comments visually reads as "feedback received." New comments also mark the asset as needing attention until an admin reviews it. Admins can react with a tiny fixed emoji set (thumbs up, thumbs down, fire, heart) or mark comments handled instead of replying when acknowledgement is enough. In table view, favor open notes from the other side and collapse extra history behind "N more notes" rather than turning the row into a full transcript. No threading in MVP.

Publish & share is the shared publishing hub, with Upload, Private review, Video embeds, Showcase, and owner-only Destinations tabs. Keep the existing compact typography, smoked surface, small control corners and 28px square borderless close button. The desktop hub is slightly wider and taller (480px by 650px, bounded by the viewport); tabs wrap on narrow screens. Destinations includes an app selector (currently Trailer Feed) and a source-project selector. A project or folder can publish all current unsynced video versions in one confirmation; Choose versions is the alternative for individual selection. Future uploads remain private. Work project by project. All input and dropdown triggers match the 28px desktop tabs; menu rows stay compact. Destination sync and upload controls reuse the same dark dropdown menu. Media-type filter buttons are borderless; selection uses a quiet filled surface.

**Planned Send to shortcut:** expose Send to from the checked-card selection toolbar and folder actions. Open the existing Destinations workflow with that source preselected. Keep target creation/connection and saved delivery in that same workflow, following PRD §6. Review Room remains the media source for connected apps.

**Planned portfolio selection:** provide exact-version Publish/Sync and Remove from Trailer Feed controls in Review Room. Label portfolio visibility separately from Exclude take and star ratings, so keeping a usable draft private does not require rejecting it. Show the chosen versions and their delivery progress together, following PRD §6.

**Planned show upload confirmations:** for a new whole-work video in a show scope, ask "Is this a trailer?" with Yes/No, then show the proposed complete name with "Use this name?". A declined name opens editing or cancellation. Dropping onto an existing card instead asks to add the displayed next version of that named asset. See PRD §6 for naming rules and pending automatic-numbering defaults.

## 9. Upload

Sleek, no per-asset form. Drag-drop area, multi-file video and image uploads, bounded parallel uploads, per-file progress; states for success / failed / processing-thumbnail / ready. The upload page shows the destination folder before files are chosen: opening upload from inside a real folder preselects that folder, while project-root uploads remain at the project root. Admins can change the destination before dropping or choosing files through a restrained dark destination menu whose selected and hover states use the teal accent, not the browser/OS default blue. Assets appear in the grid quickly after upload, and admin-side local previews may appear before remote derivatives finish when the browser still has the dropped files.

The existing Imports popover shows live per-file stages/progress, Cancel during preparation/transfer, Retry on failed/cancelled files, and Uploaded after an accepted receipt. Disable Cancel during server verification; an already-committed receipt takes precedence over a late cancellation. Clear finished removes completed/cancelled rows while preserving failed work. Processing continues in Activity. Successful uploads and new video versions retain the current selection and note draft without a page reload.

## 10. Scenes / Analyze (Phase 2)

A FreeCut-inspired Scenes view can sit beside Media when Phase C lands. It is a review/search surface: caption rows with small thumbnails, source filename, timecode, search, and click-to-seek. It should resemble the attached FreeCut references in spirit — dense, useful, calm — but remove editor controls, track controls, and timeline authority. Captions are aids for finding moments, not decisions.

## 11. Filtering & sorting

Available but visually light — file-type toggles in the main toolbar, a filter popover, active-filter chips, and "clear all," plus the smart-view tabs as the fast path. Dropdown menus use the shared dark popover treatment with subtle teal selected and hover states, never the browser/OS default blue. **Filters:** media type (video/image first, extensible later), status, review state/facets, tags, rating, selected, has-comments, uploaded/updated date. **Sorts:** newest, oldest, status, rating high→low, title, recently reviewed, most comments.

## 11a. Folders

Folders are nested project organization, not a replacement for smart views. Uploads use the current real folder or project root. Dailies/date folders are created explicitly, and dates remain filter/sort metadata. Do not create nested Videos/Images/Contact Sheets folders inside a date folder; use `VID`, `IMG`, `CTX`, and `STB` asset-class filters instead. The sidebar can show master collections such as Videos, Images, Contact Sheets, and Storyboards as automatic metadata views. These smart folders must look distinct from real folders, auto-count their contents, and not accept drag/drop, rename, delete, or manual placement. Later client bundles/playlists can use the same pattern for saved groupings without moving files. Real subfolders use compact labelled navigation controls, never the same oversized artwork cards as smart views. Opening a folder scopes the grid and smart-view counts to that folder; All media at project level includes only the current project. Admins can create and rename root folders and subfolders, upload/reset a folder cover image from the folder edit control, and drag media cards onto the existing app sidebar folder entries to move assets. Folder covers fall back to the newest image asset inside the folder when no custom cover is set. The sidebar root entry accepts drops to move assets back out of a folder. Clients see folder names but do not get folder edit or drag/drop management controls. Client review links can remain grid-first unless folder navigation is explicitly enabled later.

## 12. Visual direction & token system

**Dark mode first; make it excellent.** Light mode is optional and deferred; if built later it stays neutral white/gray, never bright SaaS.

**Mood:** dark · minimal · editorial · premium · calm · cinematic · media-forward. **Not:** bright SaaS · colorful dashboard · playful social app · admin panel · spreadsheet.

### Neutral ramp — zinc or neutral, never slate
Build the black-and-white field from Tailwind **zinc** (preferred) or **neutral**. Avoid slate (it skews blue). Use layered dark surfaces for depth — not flat pure-black.

| Token | Suggested (zinc) | Role |
|---|---|---|
| `background` | `zinc-950` / near-black | app canvas |
| `surface` | `zinc-900` | main surfaces |
| `surfaceElevated` | `zinc-900`→`zinc-800` | cards, panel |
| `border` | `zinc-800` | default borders |
| `borderSubtle` | `zinc-800/60` | hairlines |
| `textPrimary` | `zinc-50` | primary text |
| `textSecondary` | `zinc-300` | secondary |
| `textMuted` | `zinc-400` | metadata |
| `hover` | `zinc-800` | hover surface |

### Color discipline — brand ≠ semantic
Two separate, non-overlapping color sources (this avoids the clash where a per-project accent fights the status pills):
- **Brand accent** (`project.brandColor`) — carries through the banner, upload CTA, selected project/folder navigation, active workspace controls, and a restrained tint in the smoked folder artwork. Selected sidebar destinations share one borderless, dark gradient. Controls have a faint brighter top edge and quieter sides/bottom; never a uniform saturated outline. Papers and uploaded covers retain their own colors. Never recolor review status or approval actions.
- **Semantic palette** (fixed, restrained, brand-independent): `success` (approved), `warning` (needs changes), `info`/`selected`, `danger` (error), plus neutral pills for in-progress states. Status pills always draw from here.

The media thumbnails provide essentially all the saturated color on screen; chrome stays neutral. Define tokens: `background, surface, surfaceElevated, border, borderSubtle, textPrimary, textSecondary, textMuted, brandAccent, success, warning, info, danger, selected, approved`.

### Card / grid style
Dark cards on dark canvas, soft borders, subtle hover, thumbnail-first, minimal metadata, small status pills, off-white type, muted gray secondary. Polished media tiles, not database rows.

## 13. Component inventory (align names with dev)

`ProjectHeader` · `ProjectBanner` · `ProjectViewSwitcher` (smart-view tabs) · `ProjectFilters` · `VideoGrid` · `VideoCard` · `VideoHoverScrubPreview` · `VideoGroupedView` · `VideoTableView` · `VideoDetailsPanel` · `VideoPlayer` · `ReviewMediaEngine` (Phase B adapter) · `SceneAnalysisPanel` (Phase C) · `VideoRatingControl` · `VideoStatusPill` · `VideoTagList` · `VideoActionsMenu` · `UploadDropzone` · `MediaIngestQueue` · `CommentList` · `CommentComposer` · `TimecodeCommentButton` · `AppShell`.

## 14. Interaction states & motion

States to specify across components: hover · selected · focus · disabled · uploading · error · reviewed · approved. Motion is smooth and quiet — panel open/close, card hover, tab switches. Optimistic UI where safe. Skeleton thumbnails on load. Persistent playback controls. Minimal blocking modals.

The review toolbar groups a bookmark Shortlist control beside the rating stars. Both fill with teal when selected. Request changes, Approve, playback mode, and asset navigation sit together on the right, wrapping as a group on narrow screens. All controls and their wrappers align to the same top edge, including the stars and shortlist; different heights are allowed. Icon controls retain 44px touch targets on coarse-pointer devices.

## 15. Responsive intent

Use the same routes and functionality on desktop, tablet, and phone; no separate mobile site. Preserve the calm desktop visual system while changing the arrangement to fit the available space.

The phone refresh applies at viewport widths of 640px and below. Wider and intermediate layouts keep their existing arrangement. Phone navigation, folders, filters, breadcrumbs, and asset tables require no horizontal scrolling. The drawer refresh is also phone-only; above 640px preserve the published sidebar, drawer, footer and layout. The explicit cross-size exception is themed dropdowns replacing browser-native blue lists.

On phones, keep a sticky header with Menu, the current location or a labelled Back to folder action, Tools, and Add media. Tools groups secondary project, folder, publishing and account controls. Browse folders as vertical rows in an initially expanded Folders disclosure; show media-type and shortlist filters in their own wrapping group. Breadcrumbs wrap. Opening an asset presents a dedicated review screen with Media and Notes & info sections, preserving the selected version and note draft. Back to folder closes the review and restores focus to its asset where possible.

Phone dialogs sit inset from all screen edges and use at most 80% of the dynamic viewport height. Keep each dialog's heading and close action available while its contents scroll vertically. Publish & share uses a labelled Section chooser instead of tabs, with its header outside the scrolling content. The phone Fields sheet keeps a fixed 80dvh height. Its heading, centered group filters/search, and Save footer stay anchored; only the field content scrolls. All, Essentials, Review, File, Tags and Creative keep the same typography, centered labels and popup selection styling. Phone table view uses expandable asset rows containing selection, review status, rating, shortlist and note count. Wider table layouts retain their existing columns and scrolling behavior.

Workspace menus share a dark 80% opaque blurred surface, a subtle outer border, and small corner radii. Options use flat fills without individual outlines, consistent row heights and gaps, and white text over muted brand teal for selected non-status options. Status choices use the same semantic colors as media status badges. Appearance switches use the Upload CTA's brand teal; the layout switcher is a single segmented surface without outlined segments. Review-link readiness uses a distinct green indicator.

Notes & info uses this same themed dropdown for metadata completeness, class,
model, custom fields, image grid and reference-image selection at every size. Product dropdowns use themed lists rather than browser-native blue menus, including filters, table status/rating, folder/collection destinations, access roles, markup width and legacy review controls. Wider layouts retain surrounding geometry and existing model choices.
Menus stay within the viewport and wrap long labels. Asset class shows Video,
Image, Contact sheet and Storyboard; incompatible source-file families stay visible
but disabled with a short explanation. Image models include the workspace's
requested labels GPT Imagen 2.6, Nano Banana Pro, Nano Banana 2.1 and Seedream 5.0,
alongside existing video choices, saved model names and Custom model.

The mobile project gradient continues behind the menu button, without a separate brand label or bottom header divider. The phone navigation drawer slides in from the left with a 70% opaque blurred background and the supplied geometric R logo at its top left, rendered in black with a diagonal fade to transparency toward the bottom right, without a visible wordmark. Desktop collapse controls sit at the right of the geometric R logo, using a restrained sidebar icon with no idle background or border and a subtle hover highlight. Collapsing removes the sidebar width and leaves a slim 28×82px Menu tab on the workspace’s left edge to reopen it, with a faint outline, a short accent line using the existing workspace-checkmark teal, and an upward-reading label. The notification bell sits at the far right beside Account; the live account popover reports the authenticated workspace-owner state. Icon controls carry descriptive hover titles; account actions have bottom breathing room on both layouts. Sign-in screens center the same geometric R above the form at 55px wide in muted gray at 65% opacity, with a diagonal fade toward the bottom right and no visible wordmark. The full section sits 24px below its baseline top spacing. The Sign in heading is 22px; field labels retain the normal ink color, while entered and autofilled text uses teal at 12px. Fields keep a dark charcoal background (#141819), including browser autofill. Sign-in forms stay narrow on desktop and phone, with compact fields and a single primary action; touch targets expand on phones. Only configured, working sign-in methods appear. The geometric R logo remains static on a transparent background. On desktop it grows rightward and downward from a fixed top-left anchor to approximately 133px wide, behind overlapping navigation text and controls.

On phones, the primary review controls should fit on one portrait screen without scrolling. Keep the 16:9 video, timeline/timecode, compact playback buttons, bookmark/stars, decisions, Play once and labelled Previous/Next with the current-list position visible. Hide the completed processing/run bar and the duplicate resolution/aspect/duration strip; metadata stays in Fields. Fullscreen overlays the video. Retain the existing volume orientation. Previous/Next navigate separate assets in the current folder/filter; the version dropdown changes takes of one asset. Media and Notes & info use compact selectors with slightly rounded corners, a subtle hover fill and a selected fill. They have no underline, border or selection outline; keyboard focus uses a stronger fill. Notes and secondary actions live in their own panels. Phone panels and nested scroll areas use the existing thin vertical scrollbar treatment (4px WebKit fallback, --scrollbar-thumb at 20% opacity, transparent track). Horizontal scrolling is unavailable.

- **Navigation:** below 1024px, the labelled menu still opens a focus-managed drawer. Preserve its published appearance at 641–1023px. At 640px and below, the drawer stays within the dynamic viewport; only its folder tree scrolls. Use the approved 70% opaque green gradient, blur and geometric R with a short transform-only slide respecting reduced motion. Archive and Feedback inbox sit near the bottom, followed by collapsed Review status and the private-save note. Remove repeated workspace text and the sidebar Destinations shortcut only on phones; wider navigation/footer remains published-baseline. Role restrictions remain unchanged.
- **Workspace switcher:** the sidebar identity uses a borderless, single-line name with a downward chevron immediately after it, matching the quiet Codex navigation reference. The logo, workspace name, and sidebar section headings share the same left text edge. The menu uses the same smoked panel treatment as Import options and the same restrained teal selection fill as the existing selects. It lists V1su4 as selected and shows Buzero as a disabled “Coming soon” option until its projects and access are connected. The same control appears in the mobile drawer.
- **Control consistency:** on phones, use the compact 28px face and 5px corners for browsing/review actions, with extended tap space and gaps. Phone folder links are borderless; breadcrumb ancestors stay slash-separated. Preserve published desktop/intermediate control geometry, fonts, sidebar widths, footer and folder styling. Phone popup menus share the existing neutral dark surface, typography and teal selection treatment.
- **Project header and toolbar:** phones use the sticky navigation and Tools arrangement above. Search has its own row; filters, appearance and layout controls wrap below it. Wider layouts retain their existing toolbar arrangement. Popovers scroll within the available viewport height.
- **Media browsing:** cards retain the selected appearance preset's width while a pane resizes; only the column count changes, with leftover space after the final column. A card shrinks only when the entire pane is narrower than one card. Small screens retain larger rating targets and expose thumbnail actions without hover. Above the phone breakpoint, table columns retain readable widths inside a labelled horizontal scroll region rather than squeezing into unreadable columns; phones use the expandable rows described above.
- **Review:** phones use the dedicated review screen described above, with a viewport-bounded player, explicit Back to folder and Media / Notes & info sections. This is workspace navigation, not a modal dialog. Desktop retains its resizable panes; intermediate layouts retain their existing stacked review arrangement. Desktop panel visibility preferences never suppress phone review access.
- **Previews:** the phone video frame always stays 16:9 at the available width, with media contained inside and playback controls below. Never force a square or viewport-height frame on phones. Desktop retains its existing preview geometry. Image markup controls wrap below the title on smaller screens, and the image fits the space remaining below them.
- **Short landscape screens:** the workspace can scroll past its header, keeping a usable media area instead of collapsing the content height. Safe-area padding protects the bottom of mobile drawers. Reduced-motion settings suppress nonessential transitions; touch-device text inputs use a readable size without focus zoom.

> Measurements (card widths, panel width, paddings, header height, grid density) are the designer's to set — pick what serves the density and calm the brief calls for. Preserve the published baseline and explicit measurements above; choose other dimensions to serve the layout.

## 16. Empty / loading / error states

Design these as first-class, not afterthoughts. *No media:* "Upload your first media to start a review." → Upload. *No filter results:* "No media match these filters." → Clear filters. *No comments (admin):* "No feedback yet." *(client):* "Leave a note when you're ready." *Uploading:* "Uploading 3 files..." with progress.

In the signed-in workspace, processing badges and media metadata update automatically while the page stays open. A current attempt becoming ready refreshes its thumbnail and retries its unavailable playback source. Processing updates preserve the current project/folder, selected asset, comment draft and usable playback position. Transient observation failures retain usable media and recover; retry/refresh processing controls do not reload the page.

Queued/running media uses a labelled thumbnail placeholder and a waiting/processing viewer state. Originals and posters are requested only after the asset and current version are ready; sealed originals are not reviewed early while derivatives run. Failed ingest points to the owner’s safe Retry control. Unavailable media, expired access, interrupted delivery, unsupported format, and actual decoder failure have distinct messages; Retry playback reloads the current authorized source. Missing posters use a deliberate placeholder instead of a broken-image icon.

When switching ready videos, the active player's correct selected poster stays visible until its decoded media is available, with a small loading status. Only the active player preloads its original; thumbnail hover remains sprite-only. Play can be requested while that active source loads, and Pause, navigation, and close cancel that request. Closing releases the media source. Missing posters retain the explicit preparing state; processing and delivery errors remain prominent.

## 17. Application documentation

`/docs` opens with everyday workflow before technical reference. A persistent desktop section sidebar groups usage guides (workflow, naming/organization, review/versions/sharing), agent/API references and owner operations. On phones, a labelled Sections control expands the same navigation in document flow; selecting a destination closes it. Preserve keyboard focus, current-page indication and readable content without page-level horizontal overflow.

Reuse application typography, neutral dark surfaces and restrained teal. Lead with connected graphical explanations, rather than paragraphs or text-only cards: upload-to-delivery flow, folder/asset/take hierarchy, feedback versus version metadata, sharing branches and record-versus-byte responsibilities. Use meaningful folder, media and store shapes, readable labels, accessible SVG descriptions and separate vertical phone layouts. Keep each graphic under nine nodes; move detailed rules into native expandable sections. Current-UI screenshots support these diagrams with explanatory callouts. Reference pages link the canonical agent guide/OpenAPI contract rather than copying the endpoint contract. Preserve `/docs/media-flow.html` and `/docs/metadata-model.html`.

Setup-specific operations content is delivered only after server owner authorization, including direct URLs, SvelteKit data requests and runbook downloads. Private content stays out of client bundles and public static files. Authorized and denied operations responses use private, no-store caching; navigation visibility alone is not access control. General usage guides remain accessible without owner sign-in.

## 18. Design priorities (if time is short)

1. Admin workspace → 2. Client review page → 3. Video card system → 4. Right-side viewer panel → 5. Rating/comment/approval interactions → 6. Filters + smart-view tabs → 7. Upload states → 8. Table view → 9. Grouped (stacked) view → 10. Mobile refinements.

The **video card** and the **right-side viewer** are the two components everything else hangs on.

Phone control refinements (2026-11-24): use 28px single-line controls with 12px labels and button text. Editable inputs and textareas use 16px on coarse-pointer phones at <=640px to avoid iOS focus zoom; control heights stay unchanged. Fields categories use space-between alignment across the whole row, from All at the left edge to Creative at the right. Search and completeness use equal columns; metadata value columns align to them. Text inputs/dropdowns use no outer border or focus outline; a tinted fill and caret indicate focus. Keep tags within the scroll area, and start Production notes/Prompt textareas at112px. Fields trigger is28px; note time/checkbox uses12px text and a16px checkbox. Hamburger has no square outline. Hide the unused nested-folder subtitle and reduce phone heading spacing. Status/version menu rows match compact triggers.

Card shortlist display (2026-11-24): enabling Shortlist in Appearance/Card fields shows an empty/filled bookmark before the five rating stars, with4px control gaps. Hide textual shortlist state and the duplicate thumbnail-corner bookmark. If Rating is hidden, retain the independent icon. Preserve the existing shortlist action and busy/role/archive guards. This applies to both grid/list cards at every size, as explicitly requested.
