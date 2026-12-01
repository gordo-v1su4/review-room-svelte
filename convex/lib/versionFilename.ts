import type { MutationCtx } from '../_generated/server';
import type { Doc, Id } from '../_generated/dataModel';

/** A version's own original filename. Versions stored before names were kept per version show the asset's. */
export function versionFilename(version: Pick<Doc<'assetVersions'>, 'originalFilename'>, asset: Pick<Doc<'videos'>, 'originalFilename'>) {
  return version.originalFilename ?? asset.originalFilename;
}

/**
 * Before the asset's own name changes, give each version that still reads it a copy,
 * so older versions keep the name they showed.
 */
export async function keepLegacyVersionFilenames(ctx: MutationCtx, asset: Doc<'videos'>, except?: Id<'assetVersions'>) {
  const versions = await ctx.db.query('assetVersions').withIndex('by_asset', q => q.eq('assetId', asset._id)).collect();
  for (const version of versions) {
    if (version._id !== except && version.originalFilename === undefined) await ctx.db.patch(version._id, { originalFilename: asset.originalFilename });
  }
}

export function checkOriginalFilename(value: string) {
  const name = value.trim();
  if (!name || name.length > 240 || /[\u0000-\u001f\u007f/\\]/.test(name)) throw new Error('Original filename must be 1–240 characters with no slashes or control characters');
  return name;
}

/** Set one version's original filename. The asset mirrors it only when this version is the current one. */
export async function setVersionOriginalFilename(ctx: MutationCtx, ownerId: Id<'appUsers'>, versionId: Id<'assetVersions'>, value: string) {
  const name = checkOriginalFilename(value);
  const version = await ctx.db.get(versionId);
  const asset = version && await ctx.db.get(version.assetId);
  const project = asset && await ctx.db.get(asset.projectId);
  if (!version || !asset || !project || project.createdBy !== ownerId || project.archived) throw new Error('Version unavailable');
  if (version.originalFilename !== name) {
    const changedAt = Math.max(Date.now(), (version.updatedAt ?? version.createdAt) + 1, (asset.versionsUpdatedAt ?? 0) + 1);
    const current = asset.currentVersionId === version._id;
    if (current && asset.originalFilename !== name) await keepLegacyVersionFilenames(ctx, asset, version._id);
    await ctx.db.patch(version._id, { originalFilename: name, updatedAt: changedAt });
    await ctx.db.patch(asset._id, { versionsUpdatedAt: changedAt, ...(current ? { originalFilename: name, updatedAt: Math.max(Date.now(), asset.updatedAt + 1) } : {}) });
  }
  return { versionId, assetId: asset._id, originalFilename: name };
}
