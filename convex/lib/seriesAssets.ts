import type { MutationCtx, QueryCtx } from '../_generated/server';
import type { Doc, Id } from '../_generated/dataModel';
import { ensureVersionRatings, versionFeedback } from './versionRatings';
import { withdrawPublication } from '../destinationUnsync';
import { keepLegacyVersionFilenames, versionFilename } from './versionFilename';

/**
 * Make one version the asset's current version (Creative Studio Pro's "pick").
 * The asset's mirrored playback fields follow the chosen version.
 */
export async function setCurrentAssetVersion(ctx: MutationCtx, ownerId: Id<'appUsers'>, assetId: Id<'videos'>, versionId: Id<'assetVersions'>) {
  const asset = await ctx.db.get(assetId);
  const project = asset && await ctx.db.get(asset.projectId);
  if (!asset || !project || project.createdBy !== ownerId || project.archived) throw new Error('Asset unavailable');
  const version = await ctx.db.get(versionId);
  if (!version || version.assetId !== asset._id) throw new Error('Version unavailable');
  if (asset.currentVersionId === version._id) return { assetId, currentVersionId: versionId };
  await ensureVersionRatings(ctx, asset);
  const job = await ctx.db.query('mediaJobs').withIndex('by_version', q => q.eq('versionId', version._id)).unique();
  const ready = job?.status === 'ready';
  const originalFilename = versionFilename(version, asset);
  if (originalFilename !== asset.originalFilename) await keepLegacyVersionFilenames(ctx, asset);
  await ctx.db.patch(asset._id, {
    rating: versionFeedback(asset, version).rating,
    originalFilename,
    currentVersionId: version._id, storageKey: version.originalKey, mimeType: version.mimeType, sizeBytes: version.sizeBytes,
    thumbnailKey: (ready ? job.thumbnailKey : undefined) ?? version.posterKey, spriteKey: ready ? job.spriteKey : undefined,
    ...versionDimensions(version, ready ? job : null),
    processingStatus: version.processingState, updatedAt: Date.now(),
  });
  return { assetId, currentVersionId: versionId };
}

/** Mark one take as excluded or restore it without changing the shot, pick, or stored media. */
export async function setVersionExclusion(ctx: MutationCtx, ownerId: Id<'appUsers'>, versionId: Id<'assetVersions'>, excluded: boolean) {
  const version = await ctx.db.get(versionId);
  const asset = version && await ctx.db.get(version.assetId);
  const project = asset && await ctx.db.get(asset.projectId);
  if (!version || !asset || !project || project.createdBy !== ownerId || project.archived) throw new Error('Version unavailable');
  if (!!version.excluded !== excluded) {
    const changedAt = Math.max(Date.now(), (version.updatedAt ?? version.createdAt) + 1, (asset.versionsUpdatedAt ?? 0) + 1);
    await ctx.db.patch(versionId, { excluded, updatedAt: changedAt });
    await ctx.db.patch(asset._id, { versionsUpdatedAt: changedAt });
  }
  if (excluded) {
    const grant = await ctx.db.query('publicationGrants').withIndex('by_destination_version', q => q.eq('destinationKey', 'trailer-feed').eq('versionId', versionId)).unique();
    if (grant && grant.createdBy === ownerId) {
      const jobs = await ctx.db.query('syncOutbox').withIndex('by_version', q => q.eq('versionId', versionId)).collect();
      for (const job of jobs.filter(item => item.consentGeneration === grant.consentGeneration && item.state !== 'source_deleted')) await withdrawPublication(ctx, ownerId, { jobId: job._id, expectedGeneration: job.consentGeneration });
      if (grant.revokedAt === undefined) await ctx.db.patch(grant._id, { revokedAt: Date.now() });
    }
  }
  return { versionId, assetId: asset._id, excluded };
}

/** The chosen version's own duration and size; images never carry a duration. Legacy versions fall back to their ready job. */
export function versionDimensions(version: Doc<'assetVersions'>, job: Pick<Doc<'mediaJobs'>, 'durationSec' | 'width' | 'height'> | null) {
  const width = version.width ?? job?.width, height = version.height ?? job?.height;
  return {
    durationSec: version.mimeType.startsWith('image/') ? undefined : version.durationSec ?? job?.durationSec,
    ...(width !== undefined ? { width } : {}), ...(height !== undefined ? { height } : {}),
  };
}

/** Writes that land in the same millisecond as a read can commit after it; repeat that window rather than miss a change. */
const CURSOR_OVERLAP_MS = 2_000;

export type ChangeFeed = {
  cursor: string;
  assets: { assetId: Id<'videos'>; folderId: Id<'projectFolders'> | null; assetCode: string | null; title: string; status: Doc<'videos'>['status'];
    currentVersionId: Id<'assetVersions'> | null; misfiled: boolean; copiedFromAssetId: Id<'videos'> | null; updatedAt: number }[];
  versions: { versionId: Id<'assetVersions'>; assetId: Id<'videos'>; version: number; isCurrent: boolean; processingState: Doc<'assetVersions'>['processingState'];
    mimeType: string; createdAt: number; metadataUpdatedAt: number | null; excluded: boolean; originalFilename: string; rating: number; source_revision: number }[];
  /** Assets that no longer exist, e.g. a misfiled drop that became another shot's take. */
  removedAssets: { assetId: Id<'videos'>; folderId: Id<'projectFolders'> | null; mergedIntoAssetId: Id<'videos'> | null; reason: string; removedAt: number }[];
};

const versionChangedAt = (version: Doc<'assetVersions'>) => Math.max(version.createdAt, version.metadataUpdatedAt ?? 0, version.updatedAt ?? 0);

/**
 * The rows behind a change read: every asset in scope that changed after `since`, each with its changed versions, plus removals.
 * Items near the cursor may repeat. `assetIds` is every asset in scope, changed or not.
 */
export async function changedSince(ctx: QueryCtx | MutationCtx, projectId: Id<'projects'>, since: number, folderId?: Id<'projectFolders'>) {
  const scope = folderId
    ? await ctx.db.query('videos').withIndex('by_project_folder', q => q.eq('projectId', projectId).eq('folderId', folderId)).collect()
    : await ctx.db.query('videos').withIndex('by_project', q => q.eq('projectId', projectId)).collect();
  const after = since - CURSOR_OVERLAP_MS;
  let cursor = since;
  const removed: Doc<'removedAssets'>[] = [];
  for (const row of await ctx.db.query('removedAssets').withIndex('by_project_removed', q => q.eq('projectId', projectId).gt('removedAt', after)).collect()) {
    if (folderId && row.folderId !== folderId) continue;
    cursor = Math.max(cursor, row.removedAt);
    removed.push(row);
  }
  const assets: { asset: Doc<'videos'>; versions: Doc<'assetVersions'>[] }[] = [];
  for (const asset of scope) {
    // Every version change stamps versionsUpdatedAt on its asset, so quiet polls never read old take histories.
    if (Math.max(asset.updatedAt, asset.versionsUpdatedAt ?? 0) <= after) continue;
    const versions = await ctx.db.query('assetVersions').withIndex('by_asset', q => q.eq('assetId', asset._id)).collect();
    const changed = versions.filter(version => versionChangedAt(version) > after);
    if (asset.updatedAt <= after && !changed.length) continue;
    cursor = Math.max(cursor, asset.updatedAt, ...changed.map(versionChangedAt));
    assets.push({ asset, versions: changed });
  }
  return { cursor, assets, removed, assetIds: scope.map(asset => asset._id) };
}

/** Assets (and their versions) in a project or one folder that changed after `since`. Items near the cursor may repeat: treat it as an upsert feed. */
export async function changesSince(ctx: QueryCtx | MutationCtx, projectId: Id<'projects'>, since: number, folderId?: Id<'projectFolders'>): Promise<ChangeFeed> {
  const changed = await changedSince(ctx, projectId, since, folderId);
  return {
    cursor: String(changed.cursor),
    assets: changed.assets.map(({ asset }) => ({ assetId: asset._id, folderId: asset.folderId ?? null, assetCode: asset.assetCode ?? null, title: asset.title, status: asset.status,
      currentVersionId: asset.currentVersionId ?? null, misfiled: !!asset.misfiled, copiedFromAssetId: asset.copiedFromAssetId ?? null, updatedAt: asset.updatedAt }))
      .sort((a, b) => a.updatedAt - b.updatedAt),
    versions: changed.assets.flatMap(({ asset, versions }) => versions.map(version => ({ versionId: version._id, assetId: asset._id, version: version.version,
      isCurrent: version._id === asset.currentVersionId, processingState: version.processingState, mimeType: version.mimeType, createdAt: version.createdAt,
      metadataUpdatedAt: version.metadataUpdatedAt ?? null, excluded: !!version.excluded, originalFilename: versionFilename(version, asset), ...versionFeedback(asset, version) }))),
    removedAssets: changed.removed.map(row => ({ assetId: row.assetId, folderId: row.folderId ?? null, mergedIntoAssetId: row.mergedIntoAssetId ?? null, reason: row.reason, removedAt: row.removedAt })),
  };
}
