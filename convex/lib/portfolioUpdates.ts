import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
import { internal } from '../_generated/api';
import { versionFeedback } from './versionRatings';
import { ConvexError } from 'convex/values';

/** Called inside authorized source writes. Publication consent is never created here. */
export async function refreshPublishedVersion(ctx: MutationCtx, versionId: Id<'assetVersions'>) {
  const version = await ctx.db.get(versionId);
  const asset = version && await ctx.db.get(version.assetId);
  const project = asset && await ctx.db.get(asset.projectId);
  if (!version || version.excluded || version.processingState !== 'ready' || !asset || asset.status === 'archived' || !project || project.archived) return;
  const grant = await ctx.db.query('publicationGrants').withIndex('by_destination_version', q => q.eq('destinationKey', 'trailer-feed').eq('versionId', versionId)).unique();
  if (!grant || grant.revokedAt !== undefined || grant.createdBy !== project.createdBy || grant.assetId !== asset._id || (grant.expiresAt !== undefined && grant.expiresAt <= Date.now())) return;
  const jobs = await ctx.db.query('syncOutbox').withIndex('by_version', q => q.eq('versionId', versionId)).collect();
  for (const job of jobs) {
    const connection = await ctx.db.get(job.connectionId);
    if (job.state !== 'synced' || job.consentGeneration !== grant.consentGeneration || !connection || connection.replacedByConnectionId || connection.createdBy !== project.createdBy) continue;
    await saveSnapshot(ctx, job, version, asset, grant);
  }
}

export async function saveSnapshot(ctx: MutationCtx, job: Doc<'syncOutbox'>, version: Doc<'assetVersions'>, asset: Doc<'videos'>, grant: Doc<'publicationGrants'>, explicitOperation?: { operationId: string; fingerprint: string }) {
  const feedback = versionFeedback(asset, version);
  const operationId = explicitOperation?.operationId ?? `source-${job._id}-${feedback.source_revision}`;
  const existing = await ctx.db.query('destinationRefreshes').withIndex('by_operation', q => q.eq('operationId', operationId)).unique();
  if (existing) return existing._id;
  const auxiliary = await ctx.db.query('publicationReferenceGrants').withIndex('by_root_generation', q => q.eq('rootGrantId', grant._id).eq('consentGeneration', grant.consentGeneration)).unique();
  const allowed = new Set([...grant.referenceVersionIds, ...(auxiliary?.referenceVersionIds ?? [])]);
  const source = version.creativeMetadata ?? { model: '', prompt: '', sourceLabel: '', referenceImageVersionIds: [] };
  // Retain existing explicit image consent: automatic text/rating edits cannot expand public access.
  const imageIds = [...new Set([...(source.gridImageVersionId ? [source.gridImageVersionId] : []), ...source.referenceImageVersionIds])];
  const images: Id<'assetVersions'>[] = [];
  for (const id of imageIds) {
    if (!allowed.has(id)) continue;
    const image = await ctx.db.get(id), imageAsset = image && await ctx.db.get(image.assetId);
    if (image && !image.excluded && image.processingState === 'ready' && image.mimeType.startsWith('image/') && imageAsset && imageAsset.assetClass !== 'VID' && imageAsset.projectId === job.projectId && imageAsset.status !== 'archived') images.push(id);
  }
  const { gridImageVersionId: gridId, ...fields } = source;
  const metadata = { ...fields, ...(gridId && images.includes(gridId) ? { gridImageVersionId: gridId } : {}), referenceImageVersionIds: source.referenceImageVersionIds.filter(id => images.includes(id)) };
  const original = JSON.parse(job.payloadJson);
  const media = (id: string, variant = 'original') => `https://review.v1su4.dev/api/destination-media/${id === version._id || grant.referenceVersionIds.includes(id as Id<'assetVersions'>) ? grant.slug : auxiliary!.slug}/${id}/${variant}`;
  const payloadJson = JSON.stringify({ operation_id: operationId, intent: 'refresh-source', run_id: original.run_id, source_asset_id: asset._id, source_version_id: version._id, source_created_at: original.source_created_at, consent_generation: job.consentGeneration,
    media_url: original.media_url, poster_url: version.posterKey ? media(version._id, 'poster') : null, ...feedback, metadata,
    ...(metadata.gridImageVersionId ? { grid: { source_version_id: metadata.gridImageVersionId, media_url: media(metadata.gridImageVersionId) } } : {}),
    references: metadata.referenceImageVersionIds.map(id => ({ source_version_id: id, media_url: media(id) })) });
  if (new TextEncoder().encode(payloadJson).byteLength > 800000) throw new ConvexError({ code: 'SYNC_BATCH_TOO_LARGE' });
  const now = Date.now();
  const refreshId = await ctx.db.insert('destinationRefreshes', { operationId, requestFingerprint: explicitOperation?.fingerprint ?? operationId, jobId: job._id, projectId: job.projectId, consentGeneration: job.consentGeneration, payloadJson, referenceVersionIds: images, state: 'queued', attempts: 0, createdAt: now, updatedAt: now });
  await ctx.scheduler.runAfter(0, internal.destinationDelivery.refreshMetadata, { refreshId });
  return refreshId;
}
