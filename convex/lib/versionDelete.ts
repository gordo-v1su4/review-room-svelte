import type { MutationCtx } from '../_generated/server';
import type { Doc } from '../_generated/dataModel';
import { internal } from '../_generated/api';
import { sharedStorageKeys } from './assetCopy';
import { sourceDeleted } from '../destinationRemovals';

/**
 * Permanently delete one version of an asset: its row, its media jobs, and its stored original, poster and derivatives.
 * The asset's current version and its only version are refused, so the asset always keeps a pick.
 * Stored files another version or asset (a copy) still uses are kept.
 */
export async function deleteAssetVersion(ctx: MutationCtx, asset: Doc<'videos'>, version: Doc<'assetVersions'>) {
  const versions = await ctx.db.query('assetVersions').withIndex('by_asset', q => q.eq('assetId', asset._id)).collect();
  if (versions.length <= 1) throw new Error('Version is the only version: upload another, make it current first, or delete the asset');
  if (asset.currentVersionId === version._id) throw new Error('Version is current: make another version current first');
  const jobs = await ctx.db.query('mediaJobs').withIndex('by_version', q => q.eq('versionId', version._id)).collect();
  if (version.processingState === 'processing' || jobs.some(job => job.status === 'queued' || job.status === 'running')) throw new Error('Processing in progress');
  const publications = (await ctx.db.query('publications').withIndex('by_asset', q => q.eq('assetId', asset._id)).collect())
    .filter(publication => publication.versionId === version._id && publication.revokedAt === undefined);
  if (publications.length) throw new Error('Version is published: revoke its publication first');

  await sourceDeleted(ctx, asset, [version]);
  const keys = new Set<string>();
  for (const key of [version.originalKey, version.posterKey, ...jobs.flatMap(job => [job.thumbnailKey, job.spriteKey])]) if (key) keys.add(key);
  for (const key of await sharedStorageKeys(ctx, keys, new Set(), new Set<string>([version._id, ...jobs.map(job => job._id)]))) keys.delete(key);
  for (const key of [asset.storageKey, asset.thumbnailKey, asset.spriteKey]) if (key) keys.delete(key);
  if ([...keys].some(key => !key.startsWith('assets/'))) throw new Error('Unexpected storage key');

  for (const job of jobs) await ctx.db.delete(job._id);
  await ctx.db.delete(version._id);
  const now = Date.now();
  // The asset reappears in the changes feed so readers notice its take list shrank.
  await ctx.db.patch(asset._id, { updatedAt: Math.max(now, asset.updatedAt + 1), versionsUpdatedAt: now });
  if (keys.size) {
    const jobId = await ctx.db.insert('storageDeletionJobs', { keys: [...keys], attempt: 0, createdAt: now });
    await ctx.scheduler.runAfter(0, internal.storageDeletionWorker.run, { jobId });
  }
  return { versionId: version._id, assetId: asset._id, version: version.version };
}
