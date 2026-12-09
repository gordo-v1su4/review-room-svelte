# Per-version original filename, settable through /api/v1

Status: done
GitHub: https://github.com/gordo-v1su4/review-room-svelte/issues/39 · Linear: V1S-598

## Why

The operator wants each take's original file name (for Higgsfield renders, the `hf_…` name that carries the job id) in Review Room's **Original filename** field. Today `originalFilename` lives on the asset (`videos.originalFilename`, `convex/schema.ts` L188/L329) and is set once at `beginUpload`; a version has none. So every later version of a shot shows the first version's name, and an outside app can't correct it. Creative Studio Pro keeps the name in its own take metadata and pushes it (CSP spec gordo-v1su4/creative-studio-pro#115, ticket gordo-v1su4/creative-studio-pro#114).

## What to build

- `originalFilename` on each version, filled from `beginUpload`'s `name` for new versions. Existing versions start with the asset's value; Creative Studio Pro then sets the right name per version through the setter below (TR130 backfill, gordo-v1su4/creative-studio-pro#114).
- A `/api/v1` call to set a version's original filename (scope `metadata:write` or the one `putMetadata` uses), idempotent, recorded in Activity.
- The Fields panel's **Original filename** shows the current version's value.

## Acceptance criteria

- [x] A new version uploaded with name `hf_…mp4` shows that name on that version, while older versions keep theirs.
- [x] The setter changes one version's name and nothing else; tests cover the Convex mutation and the route.
- [x] Deployed, and checked on review.v1su4.dev with one TR130 version, on the operator's word.

## Comments

- 2026-12-01: Built in commit 8dbab6e (pushed to `main`). `assetVersions.originalFilename` (optional), filled from the upload name; older versions read the asset's and get a copy before the asset's name changes. `PUT /api/v1/versions/{versionId}/original-filename` (`media:upload`, idempotent, audit action `media:version-original-filename`); changes feed `versions[].originalFilename`; Fields panel shows the displayed version's name. Tests: `tests/version-original-filename*.test.ts`; full suite 381 pass. Deploying.
- 2026-12-01: Deploy run 46605544829 passed. Checked live with BLR_TR130_CAM_0030: the version endpoint returns originalFilename, and Fields shows the displayed version's name. TR130's older versions show the asset's name until the CSP backfill. Closed GitHub #39 and Linear V1S-598.
