# Review Room domain

A client media review portal. Product rules live in `init-docs/01-PRD.md`; visual rules in `init-docs/02-Design-Spec.md`; the proposed migration in `.scratch/svelte-migration/spec.md`.

- **Asset**: a reviewable video, image, contact/context sheet or storyboard. Existing persistence calls the table `videos`; this does not imply every asset is playable video.
- **Asset version**: one take or revision of an asset. Versions share the asset's production code and appear together on its review card.
- **Asset code**: the stable readable code identifying an asset within its project. A take identifier adds the separate version suffix to that code.
- **Version rating**: the star rating of a particular take, independent of the ratings of other versions on the same card.
- **Excluded take**: a take rejected as unusable, for example because its continuity fails. Exclusion is separate from a subjective rating and from deleting the source take.
- **Workflow status**: one production/review decision field. Rating, shortlist, viewed state and feedback are independent facets.
- **Select**: the shortlist facet, distinct from UI selection of the active asset.
- **Real folder**: nested project organization with stable folder and parent IDs. Uploads use the selected folder or project root; moving or renaming folders does not change blob identity. Smart collections and smart views remain metadata queries.
- **Show**: a named movie or series with a production naming identity, independent of its location in the workspace.
- **Show project / show folder**: a project or real folder explicitly representing a show.
- **Show abbreviation**: the prefix identifying a show in production asset and deliverable codes.
- **Deliverable**: a complete cut submitted for review, such as a trailer, teaser or episode cut. A deliverable can have multiple versions.
- **Trailer Feed project**: the Review Room project organizing trailer deliverables from multiple shows.
- **Trailer Feed app**: the separate portfolio application presenting selected canonical Review Room asset versions.
- **Portfolio publication**: the owner's choice to make a particular take visible in the portfolio. A usable take can remain unpublished regardless of its rating or review status.
- **Destination sync**: making selected canonical Review Room asset versions and their shared metadata available to a connected external application.
- **Review session**: active asset, playback/inspection and review interactions in a project or token-scoped client view.
- **Inspector**: asset fields/comments alongside the media. Responsive rearrangement must retain the review session.
- **Playback adapter**: native or accelerated implementation of the shared playback interface. Capability detection alone does not prove accelerated playback ran.
- **Fixture mode**: deterministic local data used for frontend work while backend repairs are deferred. It does not demonstrate live integration.

Ownership: `gordo-v1su4/review-room-svelte`. Never push to Buzero. Backend remains Convex plus RustFS; replacing the frontend does not imply replacing persistence.

The Svelte application is the single root application. The original Next.js frontend, startup scripts, GitHub deployment files and duplicate configuration were removed at the user's explicit request on 2026-09-22. For unfinished parity comparison, read the original source from Git commit `301495d`; do not restore a second runnable application. Backend and media-worker sources remain for deferred integration.
