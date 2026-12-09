# Issue 41 implementation evidence

Candidate branch: `codex/rr-show-naming`, based on `e977821`. This is implementation and local verification, not a production release or issue closure.

## Implemented behavior

- New projects/folders explicitly choose an organizational container, a new Show, or an existing Show identity. Existing ordinary locations have Set as Show. Show identities and three-letter abbreviations are workspace-owner scoped; name matching reuses identity, and allocation reads existing imported production prefixes before assigning another.
- An explicitly created separate Show location with the same name as a legacy imported show reuses its single declared three-letter prefix. For example, a separate Show named Blood Rush can register BLR without editing the imported project, folders, codes, or assets. Future locations can select that identity. Ambiguous imported prefixes are refused. Managed/imported existing locations cannot be designated in place.
- In a Show scope, new whole-work videos ask Is this a trailer?, then Use this name?. No at the first question selects Episode; No at the second opens editing. Cancel never starts upload or reserves a name. Blank edited Show names are refused. Declared folder production context is inherited through ordinary nested folders.
- Defaults are TR100 with the next unused TRL01/02, or season 1 with the next unused episode starting 01. Explicit TR/EP context takes precedence. Codes are reserved only at confirmed upload begin and checked across all locations in the owner's workspace. A stale proposal receives a conflict message instructing a fresh review.
- Every batch previews per-file names and targets in file order. Files default to distinct new assets; selecting an existing target explicitly assigns ordered versions. Same-card uploads serialize while unrelated uploads retain bounded concurrency. A failed earlier same-card upload must be retried or cancelled before later rows proceed.
- A direct card drop consumes the event, names the exact target and next version, and ignores another code/version in the filename. No/Cancel produces no upload and no workspace-upload fallback. Awaiting-review and needs-changes targets accept versions. Project access, media family, active status, and an existing ready take remain required. An earlier ready take permits an ordered batch to continue while its newer derivative is processing.
- Public signed-in client/member uploads retain their existing generic VID naming fallback. The owner workspace uses the new proposal flow; public membership authorization was not replaced with owner authorization.
- Original File names and original object keys are retained. Naming and uploading perform no portfolio publication or media-copy operation.

## Verification

Behavioral tests use the approved upload command/browser seam. Red/green cycles cover creation/linking, collisions, legacy preservation, show designation protection, name allocation/reservation, inherited context, pre-approval versions, media/project guards, cancellation, empty edited names, batch assignment, and ordered queue execution. The existing public member upload command has an additional preservation regression.

- `bun test`: 374 tests across 63 files passed after the final empty-name and managed-project guards (1953 assertions).
- `bun run check`: zero errors, eight existing warnings (initial state capture, banner ref, embed captions).
- `bun run build`: passed. No frontend/Convex deployment was performed.
- Svelte autofixer: new ShowDesignation and UploadConfirmation have no issues. Its transient local Map/Set suggestions are nonreactive event bookkeeping. Existing page/FolderActions warnings about initial capture, external hrefs, and replaceState are outside this change.

Real Chrome candidate evidence used an isolated local server on port 5276, generated one-second local MP4 files, and local tab state only. It made no production media writes and is not evidence of live persistence or delivery. Screenshots are in the ignored `output/playwright/` directory of this checkout:

- `trailer-name-preview.png`: SPE_TR100_TRL01 and separate v001.
- `episode-name-preview.png`: No selects SPE_EP101_EPC.
- `card-next-version-confirmation.png`: OTHER_EP199_EPC_v007.mp4 explicitly targets version 2 of SPE_TR100_TRL01.
- `card-v002-awaiting-review.png` and `card-version-switch-v001.png`: version addition before approval, then historical selection.
- `batch-distinct-name-preview.png`: separate TRL01/02 rows.
- `batch-version-order-preview.png` and `batch-versions-on-one-card.png`: explicit version 2/3 assignment and the retained card count.
- `empty-name-refused.png`: editing a Show code to blank cannot upload a generic asset.

The edit/cancel/retry browser check returned to the original unused TRL01 proposal. The declined card-drop browser check retained the single v001 card. The final Chrome console contained no errors; an earlier initial favicon 404 was unrelated to application behavior. Browser session and candidate listener were closed after verification.

## Integration interfaces

Additive schema: `shows` table; optional `projects.showId` and `projectFolders.showId`. Existing rows remain valid. `personal.snapshot` adds `shows`.

Owner commands: createProject/createFolder accept optional `isShow`/`showId`; `designateLocation({ projectId, folderId?, showId? })`; `proposeUpload({ projectId, folderId?, kind, count })`; beginUpload gains optional `confirmedAssetCode` for a genuinely new whole-work asset. Existing automation `assetCode` semantics remain unchanged.

ImportTarget gains optional `confirmedAssetCode`. Cards and table rows carry `data-upload-asset-id`; the workspace consumes file drops before ordinary upload fallback. FolderActions gains optional shows and optional second onCreate designation argument. ProjectIdentity/ProjectFolder gain optional showId. Local session version history supports candidate creation/switching without implying persistence.

Coordinator owns organization-guide updates and conflicts with the ratings writer in schema, personalCommands, personal, MediaCards, and the main workspace. The upload section of the everyday guide was updated here. Production acceptance still requires the authorized frontend and Convex rollout and private end-to-end records; do not test against Blood Rush.
