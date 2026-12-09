import { ConvexError } from 'convex/values';
import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
import { refreshPublishedVersion } from './portfolioUpdates';

/** Canonical shared fields for an exact take. Legacy stars belong only to the captured current take. */
export function versionFeedback(asset: Doc<'videos'>, version: Doc<'assetVersions'>) {
  if (version.assetId !== asset._id) throw new Error('Version unavailable');
  const legacyVersionId = asset.legacyRating ? asset.legacyRating.versionId : asset.currentVersionId;
  return { rating: version.rating ?? (version._id === legacyVersionId ? asset.legacyRating?.rating ?? asset.rating : 0),
    source_revision: version.sourceRevision ?? 0 };
}

/** Preserve the old value and its identity before changing any projection or current-version pointer. */
export async function ensureVersionRatings(ctx: MutationCtx, asset: Doc<'videos'>) {
  if (asset.legacyRating) return;
  const capturedAt = Date.now();
  await ctx.db.patch(asset._id, { legacyRating: { rating: asset.rating, versionId: asset.currentVersionId, capturedAt } });
  if (asset.currentVersionId) {
    const current = await ctx.db.get(asset.currentVersionId);
    if (current?.assetId === asset._id && current.rating === undefined) {
      const changedAt = Math.max(capturedAt, (asset.versionsUpdatedAt ?? 0) + 1, (current.updatedAt ?? current.createdAt) + 1);
      await ctx.db.patch(current._id, { rating: asset.rating, updatedAt: changedAt });
      await ctx.db.patch(asset._id, { versionsUpdatedAt: changedAt });
    }
  }
}

/** Caller authorizes the asset; this write checks version identity and the captured revision atomically. */
export async function writeVersionRating(ctx: MutationCtx, assetId: Id<'videos'>, versionId: Id<'assetVersions'>,
  rating: number, expectedSourceRevision?: number) {
  if (!Number.isInteger(rating) || rating < 0 || rating > 5) throw new Error('Invalid rating');
  const asset = await ctx.db.get(assetId), version = await ctx.db.get(versionId);
  if (!asset || !version || version.assetId !== assetId || asset.status === 'archived') throw new Error('Version unavailable');
  const before = versionFeedback(asset, version);
  if (expectedSourceRevision !== undefined && (!Number.isSafeInteger(expectedSourceRevision) || expectedSourceRevision < 0 || expectedSourceRevision !== before.source_revision)) {
    throw new ConvexError({ code: 'RATING_CONFLICT', message: 'Rating changed. Reload this take before saving.' });
  }
  await ensureVersionRatings(ctx, asset);
  if (before.rating === rating) return { versionId, ...before };
  const sourceRevision = before.source_revision + 1;
  const updatedAt = Math.max(Date.now(), (version.updatedAt ?? version.createdAt) + 1, (asset.versionsUpdatedAt ?? 0) + 1);
  await ctx.db.patch(versionId, { rating, sourceRevision, updatedAt });
  await ctx.db.patch(assetId, { versionsUpdatedAt: updatedAt, updatedAt,
    ...(asset.currentVersionId === versionId ? { rating } : {}) });
  await refreshPublishedVersion(ctx, versionId);
  return { versionId, rating, source_revision: sourceRevision };
}
