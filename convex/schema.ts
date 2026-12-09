import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { authTables } from "@convex-dev/auth/server";
import { creativeMetadata } from './lib/versionMetadata';

const status = v.union(
  v.literal("not_started"),
  v.literal("in_progress"),
  v.literal("awaiting_review"),
  v.literal("needs_changes"),
  v.literal("approved"),
  v.literal("final"),
  v.literal("omitted"),
  v.literal("archived"),
);

const assetClass = v.union(
  v.literal("VID"),
  v.literal("IMG"),
  v.literal("CTX"),
  v.literal("STB"),
);

const reactionEmoji = v.union(
  v.literal("thumbs_up"),
  v.literal("thumbs_down"),
  v.literal("fire"),
  v.literal("heart"),
);

const reviewAppearance = v.object({
  gridSize: v.union(v.literal("sm"), v.literal("md"), v.literal("lg")),
  aspectRatio: v.union(
    v.literal("video"),
    v.literal("square"),
    v.literal("portrait"),
  ),
  thumbnailScale: v.union(v.literal("fit"), v.literal("fill")),
  showCardInfo: v.boolean(),
});

const annotationTool = v.optional(
  v.union(
    v.literal("pen"),
    v.literal("arrow"),
    v.literal("rect"),
    v.literal("circle"),
  ),
);

const annotationStroke = v.object({
  id: v.string(),
  color: v.string(),
  width: v.number(),
  tool: annotationTool,
  points: v.array(
    v.object({
      x: v.number(),
      y: v.number(),
    }),
  ),
});

const applicationTables = {
  shows: defineTable({
    title: v.string(), nameKey: v.string(), abbreviation: v.string(),
    createdBy: v.id('appUsers'), createdAt: v.number(),
  }).index('by_creator', ['createdBy']),
  appUsers: defineTable({
    authUserId: v.id("users"),
    name: v.string(),
    role: v.union(v.literal("admin"), v.literal("client")),
    nextAssetNumber: v.optional(v.number()),
  }).index("by_auth_user", ["authUserId"]),

  projects: defineTable({
    showId: v.optional(v.id('shows')),
    title: v.string(),
    slug: v.string(),
    clientName: v.optional(v.string()),
    description: v.optional(v.string()),
    bannerKey: v.optional(v.string()),
    brandColor: v.optional(v.string()),
    downloadEnabledByDefault: v.boolean(),
    visibility: v.optional(
      v.union(v.literal("private"), v.literal("shared"), v.literal("workspace")),
    ),
    nextAssetNumber: v.optional(v.number()),
    createdBy: v.id("appUsers"),
    purgeStartedAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
    archived: v.optional(v.boolean()),
  })
    .index("by_creator", ["createdBy"])
    .index("by_slug", ["slug"]),

  projectMembers: defineTable({
    projectId: v.id("projects"),
    appUserId: v.id("appUsers"),
    role: v.union(v.literal("editor"), v.literal("viewer")),
    addedBy: v.id("appUsers"),
    addedAt: v.number(),
  })
    .index("by_project", ["projectId"])
    .index("by_user", ["appUserId"])
    .index("by_project_user", ["projectId", "appUserId"]),

  projectAccessRules: defineTable({
    projectId: v.id("projects"),
    pattern: v.string(),
    role: v.union(v.literal("editor"), v.literal("viewer")),
    addedBy: v.id("appUsers"),
    addedAt: v.number(),
  })
    .index("by_project", ["projectId"])
    .index("by_project_pattern", ["projectId", "pattern"]),

  projectFolders: defineTable({
    showId: v.optional(v.id('shows')),
    projectId: v.id("projects"),
    parentFolderId: v.optional(v.id("projectFolders")),
    title: v.string(),
    coverImageKey: v.optional(v.string()),
    // An owned folder is locked: only the owning automation credential may rename, move or delete it.
    ownerApp: v.optional(v.literal("creative-studio-pro")),
    ownerCredentialId: v.optional(v.id("automationCredentials")),
    // The folder's page in its owning app (https only); set and cleared by the owning credential.
    externalUrl: v.optional(v.string()),
    order: v.number(),
    createdBy: v.id("appUsers"),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_project", ["projectId"]),

  sourceImports: defineTable({
    sourceApp: v.literal('trailer-feed'),
    sourceProjectId: v.string(),
    projectId: v.id('projects'),
    folderId: v.id('projectFolders'),
    sourceDocumentsJson: v.string(),
    mediaMappingsJson: v.string(),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index('by_source', ['sourceApp', 'sourceProjectId']).index('by_project', ['projectId']),

  // Assets removed in a way an integration must hear about: a misfiled drop filed as another shot's take,
  // or an asset its owning automation credential deleted from a locked folder.
  removedAssets: defineTable({
    projectId: v.id("projects"),
    assetId: v.id("videos"),
    folderId: v.optional(v.id("projectFolders")),
    mergedIntoAssetId: v.optional(v.id("videos")),
    reason: v.union(v.literal("filed_as_take"), v.literal("deleted")),
    // Preserve recovery provenance if the original card was merged into another asset.
    legacyRating: v.optional(v.object({ rating: v.number(), versionId: v.optional(v.id('assetVersions')), capturedAt: v.number() })),
    removedAt: v.number(),
  }).index("by_project_removed", ["projectId", "removedAt"]),

  automationCredentials: defineTable({
    name: v.string(),
    keyDigest: v.string(),
    projectId: v.optional(v.id("projects")),
    actions: v.array(v.string()),
    createdBy: v.id("appUsers"),
    createdAt: v.number(),
    expiresAt: v.optional(v.number()),
    revokedAt: v.optional(v.number()),
    lastUsedAt: v.optional(v.number()),
  }).index("by_digest", ["keyDigest"]).index("by_project", ["projectId"]),

  automationRequests: defineTable({
    credentialId: v.id("automationCredentials"),
    requestKey: v.string(),
    action: v.string(),
    bodyDigest: v.string(),
    result: v.string(),
    createdAt: v.number(),
  }).index("by_credential_key", ["credentialId", "requestKey"]),

  automationAudit: defineTable({
    credentialId: v.id("automationCredentials"),
    action: v.string(),
    requestKey: v.optional(v.string()),
    targetId: v.optional(v.string()),
    outcome: v.string(),
    createdAt: v.number(),
  }).index("by_credential", ["credentialId"]),

  videos: defineTable({
    projectId: v.id("projects"),
    folderId: v.optional(v.id("projectFolders")),
    assetClass: v.optional(assetClass),
    assetNumber: v.optional(v.number()),
    assetCode: v.optional(v.string()),
    title: v.string(),
    originalFilename: v.string(),
    storageKey: v.string(),
    thumbnailKey: v.optional(v.string()),
    spriteKey: v.optional(v.string()),
    mimeType: v.string(),
    sizeBytes: v.optional(v.number()),
    durationSec: v.optional(v.number()),
    width: v.optional(v.number()),
    height: v.optional(v.number()),
    fps: v.optional(v.number()),
    status,
    viewed: v.boolean(),
    rating: v.number(),
    // Recovery record for the approved current-take-only migration. Never overwrite it.
    legacyRating: v.optional(v.object({ rating: v.number(), versionId: v.optional(v.id('assetVersions')), capturedAt: v.number() })),
    isSelect: v.boolean(),
    commentCount: v.number(),
    tags: v.array(v.string()),
    markedForDeletion: v.optional(v.boolean()),
    annotationStrokes: v.optional(v.array(annotationStroke)),
    annotatedAt: v.optional(v.number()),
    feedbackNeedsAttention: v.optional(v.boolean()),
    feedbackAcknowledgedAt: v.optional(v.number()),
    downloadEnabled: v.boolean(),
    order: v.number(),
    uploadedBy: v.id("appUsers"),
    uploadedAt: v.number(),
    updatedAt: v.number(),
    approvedAt: v.optional(v.number()),
    processingStatus: v.optional(
      v.union(
        v.literal("uploading"),
        v.literal("processing"),
        v.literal("ready"),
        v.literal("error"),
      ),
    ),
    currentVersionId: v.optional(v.id("assetVersions")),
    // Dropped into a locked folder without a matching shot code; awaiting fix-up.
    misfiled: v.optional(v.boolean()),
    // Latest change to any of this asset's versions; lets the changes feed skip unchanged take histories.
    versionsUpdatedAt: v.optional(v.number()),
    // A copy (for Trailer Feed submission) shares the source version's stored files and keeps its code.
    copiedFromAssetId: v.optional(v.id("videos")),
    copiedFromVersionId: v.optional(v.id("assetVersions")),
    copiedAt: v.optional(v.number()),
  })
    .index("by_project", ["projectId"])
    .index("by_project_folder", ["projectId", "folderId"])
    .index("by_project_status", ["projectId", "status"])
    .index("by_project_uploadedAt", ["projectId", "uploadedAt"])
    .index("by_project_processing", ["projectId", "processingStatus"])
    .index("by_project_code", ["projectId", "assetCode"]),

  comments: defineTable({
    videoId: v.id("videos"),
    projectId: v.id("projects"),
    authorName: v.string(),
    authorRole: v.union(v.literal("admin"), v.literal("client")),
    body: v.string(),
    timecodeSec: v.optional(v.number()),
    clientRequestId: v.optional(v.string()),
    completedAt: v.optional(v.number()),
    completedBy: v.optional(v.id("appUsers")),
    createdAt: v.number(),
  })
    .index("by_video", ["videoId"])
    .index("by_project", ["projectId"]),

  commentReactions: defineTable({
    commentId: v.id("comments"),
    videoId: v.id("videos"),
    projectId: v.id("projects"),
    appUserId: v.id("appUsers"),
    emoji: reactionEmoji,
    createdAt: v.number(),
  })
    .index("by_comment", ["commentId"])
    .index("by_comment_user_emoji", ["commentId", "appUserId", "emoji"])
    .index("by_project", ["projectId"]),

  reviewLinks: defineTable({
    projectId: v.id("projects"),
    token: v.string(),
    passcodeHash: v.optional(v.string()),
    passcodeSalt: v.optional(v.string()),
    canDownload: v.boolean(),
    appearance: v.optional(reviewAppearance),
    expiresAt: v.optional(v.number()),
    revokedAt: v.optional(v.number()),
    failedAttempts: v.optional(v.number()),
    lockedUntil: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_token", ["token"])
    .index("by_project", ["projectId"]),

  reviewerSessions: defineTable({
    token: v.string(),
    displayName: v.string(),
    accessKeyHash: v.string(),
    expiresAt: v.number(),
    createdAt: v.number(),
  })
    .index("by_token", ["token"])
    .index("by_token_access_key_hash", ["token", "accessKeyHash"]),

  assetVersions: defineTable({
    assetId: v.id("videos"),
    version: v.number(),
    rating: v.optional(v.number()),
    sourceRevision: v.optional(v.number()),
    originalKey: v.string(),
    posterKey: v.optional(v.string()),
    mimeType: v.string(),
    sizeBytes: v.number(),
    etag: v.optional(v.string()),
    processingState: v.union(v.literal("processing"), v.literal("ready"), v.literal("error")),
    // A reversible per-take decision; the original and sibling versions remain untouched.
    excluded: v.optional(v.boolean()),
    creativeMetadata: v.optional(creativeMetadata),
    // This take's own file name (e.g. Higgsfield's hf_… name). Older versions without one show the asset's originalFilename.
    originalFilename: v.optional(v.string()),
    metadataUpdatedAt: v.optional(v.number()),
    // Last change to processing state, asset membership or number; the changes feed reads it.
    updatedAt: v.optional(v.number()),
    // This version's own media dimensions, so picking an older take restores them.
    durationSec: v.optional(v.number()),
    width: v.optional(v.number()),
    height: v.optional(v.number()),
    createdAt: v.number(),
  }).index("by_asset", ["assetId"]).index("by_original_key", ["originalKey"]).index("by_poster_key", ["posterKey"]),

  uploadSessions: defineTable({
    projectId: v.id("projects"),
    folderId: v.optional(v.id("projectFolders")),
    automationCredentialId: v.optional(v.id("automationCredentials")),
    assetId: v.optional(v.id("videos")),
    // Creative Studio Pro shot/deliverable code requested for a new asset.
    assetCode: v.optional(v.string()),
    // assetId was resolved from assetCode: a take for that shot, whatever its review status.
    takeOfCode: v.optional(v.boolean()),
    // Add the version without changing the asset's current version (the pick).
    keepCurrentVersion: v.optional(v.boolean()),
    completedAssetId: v.optional(v.id("videos")),
    completedJobId: v.optional(v.id("mediaJobs")),
    objectKey: v.string(),
    originalFilename: v.string(),
    mimeType: v.string(),
    sizeBytes: v.number(),
    sha256: v.optional(v.string()),
    status: v.union(v.literal("pending"), v.literal("finalizing"), v.literal("complete"), v.literal("failed")),
    finalizingAt: v.optional(v.number()),
    expiresAt: v.number(),
    createdAt: v.number(),
  }).index("by_project", ["projectId"]),

  mediaJobs: defineTable({
    assetId: v.id("videos"),
    versionId: v.id("assetVersions"),
    status: v.union(v.literal("queued"), v.literal("running"), v.literal("ready"), v.literal("error"), v.literal("cancelled")),
    stage: v.union(v.literal("verify"), v.literal("derivatives"), v.literal("finalize")),
    attempt: v.number(),
    runId: v.optional(v.string()),
    error: v.optional(v.string()),
    durationSec: v.optional(v.number()),
    width: v.optional(v.number()),
    height: v.optional(v.number()),
    thumbnailKey: v.optional(v.string()),
    spriteKey: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_asset", ["assetId"]).index("by_version", ["versionId"])
    .index("by_thumbnail_key", ["thumbnailKey"]).index("by_sprite_key", ["spriteKey"]),

  storageDeletionJobs: defineTable({
    keys: v.array(v.string()),
    attempt: v.number(),
    createdAt: v.number(),
  }),

  destinationRemovals: defineTable({
    projectId: v.string(), sourceAssetId: v.string(), sourceVersionId: v.string(), consentGeneration: v.number(),
    state: v.union(v.literal('queued'), v.literal('sending'), v.literal('complete')),
    attempts: v.number(), nextAttemptAt: v.number(), leaseUntil: v.optional(v.number()), attemptToken: v.optional(v.string()), lastError: v.optional(v.string()),
    createdAt: v.number(), updatedAt: v.number(),
  }).index('by_source_version', ['sourceVersionId']).index('by_project', ['projectId']),

  destinationConnections: defineTable({
    destinationKey: v.string(), projectId: v.id('projects'), folderId: v.optional(v.id('projectFolders')),
    targetRunId: v.string(), createdBy: v.id('appUsers'), createdAt: v.number(), updatedAt: v.number(),
    replacesConnectionId: v.optional(v.id('destinationConnections')), replacedByConnectionId: v.optional(v.id('destinationConnections')),
  }).index('by_source_folder', ['destinationKey', 'projectId', 'folderId']).index('by_project', ['projectId']),

  syncBatches: defineTable({
    confirmationId: v.string(), connectionId: v.id('destinationConnections'), projectId: v.id('projects'),
    requestFingerprint: v.string(), reservationJson: v.string(), reactivationJson: v.optional(v.string()), preparationIndex: v.optional(v.number()), orderedVersionIds: v.array(v.id('assetVersions')),
    state: v.union(v.literal('queued'), v.literal('reserved'), v.literal('failed'), v.literal('complete')),
    attempts: v.number(), leaseUntil: v.optional(v.number()), attemptToken: v.optional(v.string()), lastError: v.optional(v.string()),
    createdAt: v.number(), updatedAt: v.number(),
  }).index('by_confirmation', ['confirmationId']).index('by_project', ['projectId']),

  syncOutbox: defineTable({
    batchId: v.id('syncBatches'), connectionId: v.id('destinationConnections'), projectId: v.id('projects'),
    versionId: v.id('assetVersions'), assetId: v.id('videos'), consentGeneration: v.number(), payloadJson: v.string(),
    state: v.union(v.literal('queued'), v.literal('sending'), v.literal('synced'), v.literal('failed'), v.literal('disconnected'), v.literal('source_deleted')),
    attempts: v.number(), leaseUntil: v.optional(v.number()), attemptToken: v.optional(v.string()), lastError: v.optional(v.string()),
    targetArtifactId: v.optional(v.string()), targetVersionNumber: v.optional(v.number()),
    targetState: v.optional(v.string()), targetConsentGeneration: v.optional(v.number()),
    createdAt: v.number(), updatedAt: v.number(),
  }).index('by_batch', ['batchId']).index('by_connection', ['connectionId'])
    .index('by_source_version', ['connectionId', 'versionId']).index('by_project', ['projectId']).index('by_version', ['versionId'])
    .index('by_project_state', ['projectId', 'state']),

  destinationUnsyncs: defineTable({
    jobId: v.id('syncOutbox'), projectId: v.string(), sourceAssetId: v.string(), sourceVersionId: v.string(), consentGeneration: v.number(),
    state: v.union(v.literal('queued'), v.literal('sending'), v.literal('complete')),
    attempts: v.number(), nextAttemptAt: v.number(), leaseUntil: v.optional(v.number()), attemptToken: v.optional(v.string()), lastError: v.optional(v.string()),
    createdAt: v.number(), updatedAt: v.number(),
  }).index('by_job', ['jobId']).index('by_project', ['projectId']),

  destinationRefreshes: defineTable({
    operationId: v.string(), requestFingerprint: v.string(), projectId: v.id('projects'), jobId: v.id('syncOutbox'),
    consentGeneration: v.number(), payloadJson: v.string(), referenceVersionIds: v.array(v.id('assetVersions')),
    state: v.union(v.literal('queued'), v.literal('sending'), v.literal('complete'), v.literal('failed'), v.literal('disconnected')),
    attempts: v.number(), leaseUntil: v.optional(v.number()), attemptToken: v.optional(v.string()), lastError: v.optional(v.string()),
    createdAt: v.number(), updatedAt: v.number(),
  }).index('by_operation', ['operationId']).index('by_project', ['projectId']),

  publicationReferenceGrants: defineTable({
    rootGrantId: v.id('publicationGrants'), projectId: v.id('projects'), consentGeneration: v.number(),
    slug: v.string(), referenceVersionIds: v.array(v.id('assetVersions')), createdAt: v.number(),
  }).index('by_root_generation', ['rootGrantId', 'consentGeneration']).index('by_slug', ['slug']).index('by_project', ['projectId']),

  publicationGrants: defineTable({
    destinationKey: v.literal('trailer-feed'),
    projectId: v.id('projects'),
    assetId: v.id('videos'),
    versionId: v.id('assetVersions'),
    createdBy: v.id('appUsers'),
    slug: v.string(),
    allowedOrigins: v.array(v.string()),
    referenceVersionIds: v.array(v.id('assetVersions')),
    consentGeneration: v.number(),
    lastConfirmationId: v.optional(v.string()),
    revokedAt: v.optional(v.number()),
    expiresAt: v.optional(v.number()),
    createdAt: v.number(),
  }).index('by_destination_version', ['destinationKey', 'versionId'])
    .index('by_slug', ['slug']).index('by_project', ['projectId']),

  publications: defineTable({
    assetId: v.id("videos"),
    versionId: v.id("assetVersions"),
    slug: v.string(),
    allowedOrigins: v.array(v.string()),
    revokedAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_slug", ["slug"])
    .index("by_asset", ["assetId"]),

  showcases: defineTable({
    title: v.string(),
    slug: v.string(),
    publicationIds: v.array(v.id("publications")),
    allowedOrigins: v.array(v.string()),
    revokedAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_slug", ["slug"]),

  workspacePreferences: defineTable({
    projectId: v.id("projects"),
    appUserId: v.id("appUsers"),
    visibleCardFields: v.optional(v.array(v.string())),
    fieldOrder: v.optional(v.array(v.string())),
    updatedAt: v.number(),
  }).index("by_project_user", ["projectId", "appUserId"]),

  collections: defineTable({
    projectId: v.id("projects"),
    title: v.string(),
    kind: v.union(v.literal("system"), v.literal("user")),
    systemKey: v.optional(v.string()),
    sourceFolderId: v.optional(v.id("projectFolders")),
    visibleFields: v.optional(v.array(v.string())),
    filterRules: v.optional(v.any()),
    groupBy: v.optional(v.string()),
    sortKey: v.optional(v.string()),
    createdBy: v.id("appUsers"),
    createdAt: v.number(),
  }).index("by_project", ["projectId"]),
};

export default defineSchema({
  ...authTables,
  ...applicationTables,
});
