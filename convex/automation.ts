import { v } from 'convex/values';
import { internalMutation, internalQuery } from './_generated/server';
import type { MutationCtx } from './_generated/server';
import type { Doc, Id } from './_generated/dataModel';
import { owner, deleteOwnedAssets } from './personal';
import { createPersonalProject, updatePersonalProject, createPersonalFolder, renamePersonalFolder, movePersonalFolder, beginPersonalUpload, finalizePersonalUpload } from './lib/personalCommands';
import { disposeFolder } from './lib/folderTree';
import { assertFolderLinkable, requireFolderLink } from './lib/folderLock';
import { changesSince, setCurrentAssetVersion, setVersionExclusion } from './lib/seriesAssets';
import { parseVersionMetadata, writeVersionMetadata } from './lib/versionMetadata';
import { versionFeedback } from './lib/versionRatings';
import { deleteAssetVersion } from './lib/versionDelete';
import { setVersionOriginalFilename as writeVersionFilename, versionFilename } from './lib/versionFilename';
import { internal } from './_generated/api';

const actions = ['projects:create', 'projects:edit', 'folders:write', 'media:upload', 'media:read'] as const;
const request = { keyDigest: v.string(), requestKey: v.string(), bodyDigest: v.string() };

export const issue = internalMutation({
  args: { name: v.string(), keyDigest: v.string(), projectId: v.optional(v.id('projects')),
    actions: v.array(v.string()), expiresAt: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const profile = await owner(ctx);
    const name = args.name.trim();
    if (!name || name.length > 100 || !/^[a-f0-9]{64}$/.test(args.keyDigest) ||
      !args.actions.length || args.actions.some(action => !actions.includes(action as typeof actions[number])) ||
      (args.projectId && args.actions.includes('projects:create')) ||
      (args.expiresAt !== undefined && (!Number.isSafeInteger(args.expiresAt) ||
        args.expiresAt <= Date.now() || args.expiresAt > Date.now() + 365 * 86400000))) {
      throw new Error('Invalid automation credential');
    }
    if (args.projectId) {
      const project = await ctx.db.get(args.projectId);
      if (!project || project.createdBy !== profile._id || project.archived) throw new Error('Project unavailable');
    }
    if (await ctx.db.query('automationCredentials').withIndex('by_digest', q => q.eq('keyDigest', args.keyDigest)).unique()) {
      throw new Error('Credential already exists');
    }
    return await ctx.db.insert('automationCredentials', { name, keyDigest: args.keyDigest,
      projectId: args.projectId, actions: [...new Set(args.actions)], createdBy: profile._id,
      createdAt: Date.now(), expiresAt: args.expiresAt });
  },
});

export const revoke = internalMutation({
  args: { credentialId: v.id('automationCredentials') },
  handler: async (ctx, { credentialId }) => {
    const profile = await owner(ctx);
    const credential = await ctx.db.get(credentialId);
    if (!credential || credential.createdBy !== profile._id) throw new Error('Credential unavailable');
    if (!credential.revokedAt) await ctx.db.patch(credentialId, { revokedAt: Date.now() });
    return credentialId;
  },
});

export const credentials = internalQuery({
  args: {},
  handler: async (ctx) => {
    const profile = await owner(ctx);
    const all = await ctx.db.query('automationCredentials').collect();
    return all.filter(item => item.createdBy === profile._id).map(({ keyDigest: _digest, ...item }) => item);
  },
});

export const audit = internalQuery({
  args: { credentialId: v.id('automationCredentials') },
  handler: async (ctx, { credentialId }) => {
    const profile = await owner(ctx);
    const credential = await ctx.db.get(credentialId);
    if (!credential || credential.createdBy !== profile._id) throw new Error('Credential unavailable');
    return await ctx.db.query('automationAudit').withIndex('by_credential', q => q.eq('credentialId', credentialId))
      .order('desc').take(200);
  },
});

async function authorize(ctx: MutationCtx, keyDigest: string, action: string, projectId?: Id<'projects'>) {
  const credential = await ctx.db.query('automationCredentials').withIndex('by_digest', q => q.eq('keyDigest', keyDigest)).unique();
  if (!credential || credential.revokedAt || (credential.expiresAt && credential.expiresAt <= Date.now())) throw new Error('Automation credential unavailable');
  if (!credential.actions.includes(action) || (credential.projectId && credential.projectId !== projectId)) throw new Error('Automation scope denied');
  if (action === 'projects:create' && credential.projectId) throw new Error('Automation scope denied');
  await ctx.db.patch(credential._id, { lastUsedAt: Date.now() });
  return credential;
}

async function idempotent<T>(ctx: MutationCtx, credential: Doc<'automationCredentials'>,
  args: { requestKey: string; bodyDigest: string }, action: string, execute: () => Promise<T>): Promise<T> {
  if (!/^[a-zA-Z0-9._:-]{8,128}$/.test(args.requestKey) || !/^[a-f0-9]{64}$/.test(args.bodyDigest)) {
    throw new Error('Invalid idempotency key');
  }
  const prior = await ctx.db.query('automationRequests').withIndex('by_credential_key',
    q => q.eq('credentialId', credential._id).eq('requestKey', args.requestKey)).unique();
  if (prior) {
    if (prior.action !== action || prior.bodyDigest !== args.bodyDigest) throw new Error('Idempotency key reused with a different request');
    await ctx.db.insert('automationAudit', { credentialId: credential._id, action,
      requestKey: args.requestKey, outcome: 'replayed', createdAt: Date.now() });
    return JSON.parse(prior.result) as T;
  }
  const result = await execute();
  await ctx.db.insert('automationRequests', { credentialId: credential._id,
    requestKey: args.requestKey, action, bodyDigest: args.bodyDigest,
    result: JSON.stringify(result), createdAt: Date.now() });
  await ctx.db.insert('automationAudit', { credentialId: credential._id, action,
    requestKey: args.requestKey, targetId: typeof result === 'string' ? result : undefined,
    outcome: 'succeeded', createdAt: Date.now() });
  return result;
}

export const createProject = internalMutation({
  args: { ...request, title: v.string(), description: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const credential = await authorize(ctx, args.keyDigest, 'projects:create');
    return await idempotent(ctx, credential, args, 'projects:create',
      () => createPersonalProject(ctx, credential.createdBy, args));
  },
});

export const editProject = internalMutation({
  args: { ...request, projectId: v.id('projects'), title: v.optional(v.string()),
    description: v.optional(v.string()), clientName: v.optional(v.string()), brandColor: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const credential = await authorize(ctx, args.keyDigest, 'projects:edit', args.projectId);
    return await idempotent(ctx, credential, args, 'projects:edit',
      () => updatePersonalProject(ctx, credential.createdBy, args.projectId, args));
  },
});

export const catalog = internalMutation({
  args: { keyDigest: v.string(), projectId: v.optional(v.id('projects')) },
  handler: async (ctx, args) => {
    const record = await ctx.db.query('automationCredentials').withIndex('by_digest', q => q.eq('keyDigest', args.keyDigest)).unique();
    if (!record) throw new Error('Automation credential unavailable');
    const action = ['folders:write', 'media:read', 'projects:edit'].find(scope => record.actions.includes(scope));
    if (!action) throw new Error('Automation scope denied');
    const projectId = args.projectId ?? record.projectId;
    const credential = await authorize(ctx, args.keyDigest, action, projectId);
    const projects = (await ctx.db.query('projects').withIndex('by_creator', q => q.eq('createdBy', credential.createdBy)).collect()).filter(project => !project.archived && (!projectId || project._id === projectId));
    const folders = (await Promise.all(projects.map(project => ctx.db.query('projectFolders').withIndex('by_project', q => q.eq('projectId', project._id)).collect()))).flat();
    return { projects: projects.map(project => ({ id: project._id, title: project.title })), folders: folders.map(folder => ({ id: folder._id, projectId: folder.projectId, parentFolderId: folder.parentFolderId, title: folder.title,
      locked: folder.ownerApp !== undefined, ownerApp: folder.ownerApp ?? null, ownedByCaller: folder.ownerCredentialId === credential._id,
      externalUrl: folder.externalUrl ?? null })) };
  },
});

export const versionMetadata = internalMutation({
  args: { keyDigest: v.string(), versionId: v.id('assetVersions') },
  handler: async (ctx, { keyDigest, versionId }) => {
    const version = await ctx.db.get(versionId);
    const asset = version && await ctx.db.get(version.assetId);
    const credential = await authorize(ctx, keyDigest, 'media:read', asset?.projectId);
    const project = asset && await ctx.db.get(asset.projectId);
    if (!version || !asset || !project || project.archived || project.createdBy !== credential.createdBy) throw new Error('Version unavailable');
    return { versionId, assetId: asset._id, projectId: project._id, version: version.version,
      metadata: version.creativeMetadata ?? { model: '', prompt: '', sourceLabel: '', referenceImageVersionIds: [] },
      updatedAt: version.metadataUpdatedAt ?? null, originalFilename: versionFilename(version, asset), ...versionFeedback(asset, version) };
  },
});

/** Reviewer notes on one asset, oldest first. Notes belong to the asset, not to a version. */
export const assetNotes = internalMutation({
  args: { keyDigest: v.string(), assetId: v.id('videos') },
  handler: async (ctx, { keyDigest, assetId }) => {
    const asset = await ctx.db.get(assetId);
    const record = await ctx.db.query('automationCredentials').withIndex('by_digest', q => q.eq('keyDigest', keyDigest)).unique();
    // An asset that no longer exists is checked against the credential's own project, so it reads as unavailable (404), not out of scope.
    const credential = await authorize(ctx, keyDigest, 'media:read', asset?.projectId ?? record?.projectId);
    const project = asset && await ctx.db.get(asset.projectId);
    if (!asset || !project || project.archived || project.createdBy !== credential.createdBy) throw new Error('Asset unavailable');
    const comments = await ctx.db.query('comments').withIndex('by_video', q => q.eq('videoId', assetId)).collect();
    return { assetId, assetCode: asset.assetCode ?? null,
      notes: comments.sort((a, b) => a.createdAt - b.createdAt || a._creationTime - b._creationTime).map(comment => ({
        id: comment._id, body: comment.body, timecodeSec: comment.timecodeSec ?? null,
        authorName: comment.authorName, authorRole: comment.authorRole,
        createdAt: comment.createdAt, completedAt: comment.completedAt ?? null })) };
  },
});

/** Storage keys for one ready version, for the server to sign; never returned to API callers as keys. */
export const versionMedia = internalMutation({
  args: { keyDigest: v.string(), versionId: v.id('assetVersions') },
  handler: async (ctx, { keyDigest, versionId }) => {
    const version = await ctx.db.get(versionId);
    const asset = version && await ctx.db.get(version.assetId);
    const credential = await authorize(ctx, keyDigest, 'media:read', asset?.projectId);
    const project = asset && await ctx.db.get(asset.projectId);
    if (!version || !asset || !project || project.archived || project.createdBy !== credential.createdBy) throw new Error('Version unavailable');
    if (asset.status === 'archived') throw new Error('Version unavailable: its asset is archived');
    if (version.processingState !== 'ready') throw new Error(`Version not ready: processing is ${version.processingState}`);
    return { versionId, assetId: asset._id, originalKey: version.originalKey, posterKey: version.posterKey ?? null, mimeType: version.mimeType, sizeBytes: version.sizeBytes };
  },
});

/** Records a version media read once signing has finished (or failed), so the audit reflects what the caller received. */
export const auditVersionMediaRead = internalMutation({
  args: { keyDigest: v.string(), versionId: v.id('assetVersions'), outcome: v.union(v.literal('succeeded'), v.literal('failed')) },
  handler: async (ctx, { keyDigest, versionId, outcome }) => {
    const version = await ctx.db.get(versionId);
    const asset = version && await ctx.db.get(version.assetId);
    const credential = await authorize(ctx, keyDigest, 'media:read', asset?.projectId);
    await ctx.db.insert('automationAudit', { credentialId: credential._id, action: 'media:read', targetId: versionId, outcome, createdAt: Date.now() });
  },
});

export const createFolder = internalMutation({
  args: { ...request, projectId: v.id('projects'), title: v.string(), parentFolderId: v.optional(v.id('projectFolders')),
    ownerApp: v.optional(v.literal('creative-studio-pro')), externalUrl: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const credential = await authorize(ctx, args.keyDigest, 'folders:write', args.projectId);
    return await idempotent(ctx, credential, args, 'folders:create',
      () => createPersonalFolder(ctx, credential.createdBy, args.projectId, args.title, args.parentFolderId,
        { actor: { credentialId: credential._id }, ownerApp: args.ownerApp, externalUrl: args.externalUrl }));
  },
});

export const editFolder = internalMutation({
  args: { ...request, projectId: v.id('projects'), folderId: v.id('projectFolders'), title: v.optional(v.string()),
    parentFolderId: v.optional(v.union(v.id('projectFolders'), v.null())), ownerApp: v.optional(v.literal('creative-studio-pro')),
    // The folder's page in its owning app; null clears it. Only the owning credential may send it.
    externalUrl: v.optional(v.union(v.string(), v.null())) },
  handler: async (ctx, args) => {
    const folder = await ctx.db.get(args.folderId);
    if (!folder || folder.projectId !== args.projectId) throw new Error('Folder unavailable');
    const credential = await authorize(ctx, args.keyDigest, 'folders:write', folder.projectId);
    if (args.title === undefined && args.parentFolderId === undefined && args.ownerApp === undefined && args.externalUrl === undefined) throw new Error('Folder title, parent folder, owner app, or link must be provided');
    if (args.ownerApp !== undefined && (args.title !== undefined || args.parentFolderId !== undefined || args.externalUrl !== undefined)) throw new Error('Folder adoption must be a separate request');
    const actor = { credentialId: credential._id };
    return await idempotent(ctx, credential, args, 'folders:edit', async () => {
      if (args.ownerApp !== undefined) {
        const project = await ctx.db.get(folder.projectId);
        if (!project || project.createdBy !== credential.createdBy || project.archived) throw new Error('Project unavailable');
        if (folder.ownerApp !== undefined) {
          if (folder.ownerApp !== args.ownerApp || folder.ownerCredentialId !== credential._id) throw new Error('Folder is locked');
          return args.folderId;
        }
        const folders = await ctx.db.query('projectFolders').withIndex('by_project', q => q.eq('projectId', args.projectId)).collect();
        const asset = await ctx.db.query('videos').withIndex('by_project_folder', q => q.eq('projectId', args.projectId).eq('folderId', args.folderId)).first();
        const uploads = await ctx.db.query('uploadSessions').withIndex('by_project', q => q.eq('projectId', args.projectId)).collect();
        const imports = await ctx.db.query('sourceImports').withIndex('by_project', q => q.eq('projectId', args.projectId)).collect();
        const connections = await ctx.db.query('destinationConnections').withIndex('by_project', q => q.eq('projectId', args.projectId)).collect();
        if (folders.some(item => item.parentFolderId === args.folderId) || asset ||
          uploads.some(item => item.folderId === args.folderId && (item.status === 'pending' || item.status === 'finalizing')) ||
          imports.some(item => item.folderId === args.folderId) ||
          connections.some(item => item.folderId === args.folderId && !item.replacedByConnectionId)) throw new Error('Folder must be empty and disconnected before adoption');
        await ctx.db.patch(args.folderId, { ownerApp: args.ownerApp, ownerCredentialId: credential._id, updatedAt: Date.now() });
        return args.folderId;
      }
      if (args.externalUrl !== undefined) {
        const project = await ctx.db.get(folder.projectId);
        if (!project || project.createdBy !== credential.createdBy || project.archived) throw new Error('Project unavailable');
        assertFolderLinkable(folder, actor);
        await ctx.db.patch(args.folderId, { externalUrl: args.externalUrl === null ? undefined : requireFolderLink(args.externalUrl), updatedAt: Date.now() });
      }
      if (args.parentFolderId !== undefined) await movePersonalFolder(ctx, credential.createdBy, args.folderId, args.parentFolderId ?? undefined, actor);
      if (args.title !== undefined) await renamePersonalFolder(ctx, credential.createdBy, args.folderId, args.title, actor);
      return args.folderId;
    });
  },
});

export const deleteFolder = internalMutation({
  args: { ...request, projectId: v.id('projects'), folderId: v.id('projectFolders'),
    assetDisposition: v.union(v.literal('move_to_root'), v.literal('archive_assets')) },
  handler: async (ctx, args) => {
    const credential = await authorize(ctx, args.keyDigest, 'folders:write', args.projectId);
    // Lookups run inside the idempotent step so a retry after success replays the saved result.
    return await idempotent(ctx, credential, args, 'folders:delete', async () => {
      const folder = await ctx.db.get(args.folderId);
      if (!folder || folder.projectId !== args.projectId) throw new Error('Folder unavailable');
      const project = await ctx.db.get(folder.projectId);
      if (!project || project.createdBy !== credential.createdBy || project.archived) throw new Error('Project unavailable');
      // Automation never deletes ordinary folders; it may only remove locked folders it owns.
      if (folder.ownerCredentialId !== credential._id) throw new Error('Automation scope denied');
      return await disposeFolder(ctx, folder, args.assetDisposition, { credentialId: credential._id });
    });
  },
});

export const beginUpload = internalMutation({
  args: { ...request, projectId: v.id('projects'), folderId: v.optional(v.id('projectFolders')),
    assetId: v.optional(v.id('videos')), assetCode: v.optional(v.string()), keepCurrentVersion: v.optional(v.boolean()), originalFilename: v.string(), mimeType: v.string(), sizeBytes: v.number(), sha256: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const credential = await authorize(ctx, args.keyDigest, 'media:upload', args.projectId);
    return await idempotent(ctx, credential, args, 'media:upload:begin',
      () => beginPersonalUpload(ctx, credential.createdBy, { ...args, automationCredentialId: credential._id }));
  },
});

export const setCurrentVersion = internalMutation({
  args: { ...request, assetId: v.id('videos'), versionId: v.id('assetVersions') },
  handler: async (ctx, args) => {
    const asset = await ctx.db.get(args.assetId);
    if (!asset) throw new Error('Asset unavailable');
    const credential = await authorize(ctx, args.keyDigest, 'media:upload', asset.projectId);
    return await idempotent(ctx, credential, args, 'media:current-version', async () => {
      const result = await setCurrentAssetVersion(ctx, credential.createdBy, args.assetId, args.versionId);
      await ctx.scheduler.runAfter(0, internal.destinationSync.scheduleHeroForCurrentPick, { assetId: args.assetId, versionId: args.versionId });
      return result;
    });
  },
});

const reviewStatus = v.union(v.literal('awaiting_review'), v.literal('in_progress'), v.literal('needs_changes'), v.literal('approved'));

export const setAssetReviewStatus = internalMutation({
  args: { ...request, assetId: v.id('videos'), status: reviewStatus },
  handler: async (ctx, args) => {
    const asset = await ctx.db.get(args.assetId);
    if (!asset) throw new Error('Asset unavailable');
    const credential = await authorize(ctx, args.keyDigest, 'media:upload', asset.projectId);
    return await idempotent(ctx, credential, args, 'media:review-status', async () => {
      const current = await ctx.db.get(args.assetId);
      if (!current) throw new Error('Asset unavailable');
      if (args.status === 'approved' && (current.processingStatus !== 'ready' || !current.currentVersionId)) throw new Error('Asset is not ready');
      if (current.status !== args.status) await ctx.db.patch(args.assetId, { status: args.status, updatedAt: Math.max(Date.now(), current.updatedAt + 1) });
      return { assetId: args.assetId, status: args.status };
    });
  },
});

export const setVersionExcluded = internalMutation({
  args: { ...request, versionId: v.id('assetVersions'), excluded: v.boolean() },
  handler: async (ctx, args) => {
    const version = await ctx.db.get(args.versionId);
    const asset = version && await ctx.db.get(version.assetId);
    if (!version || !asset) throw new Error('Version unavailable');
    const credential = await authorize(ctx, args.keyDigest, 'media:upload', asset.projectId);
    return await idempotent(ctx, credential, args, 'media:version-exclusion',
      () => setVersionExclusion(ctx, credential.createdBy, args.versionId, args.excluded));
  },
});

/** Correct one version's original filename (for Higgsfield renders, the hf_… name). Only that version changes; the asset mirrors it when it is current. */
export const setVersionOriginalFilename = internalMutation({
  args: { ...request, versionId: v.id('assetVersions'), originalFilename: v.string() },
  handler: async (ctx, args) => {
    const version = await ctx.db.get(args.versionId);
    const asset = version && await ctx.db.get(version.assetId);
    const credential = await authorize(ctx, args.keyDigest, 'media:upload', await scopeProject(ctx, args.keyDigest, asset?.projectId));
    return await idempotent(ctx, credential, args, 'media:version-original-filename',
      () => writeVersionFilename(ctx, credential.createdBy, args.versionId, args.originalFilename));
  },
});

/** The project a lookup is checked against: the target's, or the credential's own when the target is gone (so it reads as 404, not 403). */
async function scopeProject(ctx: MutationCtx, keyDigest: string, projectId: Id<'projects'> | undefined) {
  if (projectId) return projectId;
  const record = await ctx.db.query('automationCredentials').withIndex('by_digest', q => q.eq('keyDigest', keyDigest)).unique();
  return record?.projectId;
}

/** Automation deletes only what it owns: an asset filed directly in a locked folder this credential owns. */
async function ownedLockedAsset(ctx: MutationCtx, credential: Doc<'automationCredentials'>, assetId: Id<'videos'>, missing: string) {
  const asset = await ctx.db.get(assetId);
  const project = asset && await ctx.db.get(asset.projectId);
  if (!asset || !project || project.archived || project.createdBy !== credential.createdBy) throw new Error(missing);
  const folder = asset.folderId && await ctx.db.get(asset.folderId);
  if (!folder || folder.ownerApp === undefined || folder.ownerCredentialId !== credential._id) {
    throw new Error(`Delete denied: "${asset.assetCode ?? asset.title}" is not in a locked folder owned by this credential`);
  }
  return asset;
}

export const deleteAsset = internalMutation({
  args: { ...request, assetId: v.id('videos') },
  handler: async (ctx, args) => {
    const asset = await ctx.db.get(args.assetId);
    const credential = await authorize(ctx, args.keyDigest, 'media:upload', await scopeProject(ctx, args.keyDigest, asset?.projectId));
    // Lookups run inside the idempotent step so a retry after success replays the saved result instead of 404.
    return await idempotent(ctx, credential, args, 'media:delete-asset', async () => {
      const current = await ownedLockedAsset(ctx, credential, args.assetId, 'Asset unavailable');
      const versions = await ctx.db.query('assetVersions').withIndex('by_asset', q => q.eq('assetId', current._id)).collect();
      await deleteOwnedAssets(ctx, current.projectId, [current._id]);
      await ctx.db.insert('removedAssets', { projectId: current.projectId, assetId: current._id, folderId: current.folderId, reason: 'deleted', removedAt: Date.now() });
      return { assetId: current._id, assetCode: current.assetCode ?? null, deletedVersionIds: versions.map(version => version._id) };
    });
  },
});

export const deleteVersion = internalMutation({
  args: { ...request, versionId: v.id('assetVersions') },
  handler: async (ctx, args) => {
    const version = await ctx.db.get(args.versionId);
    const asset = version && await ctx.db.get(version.assetId);
    const credential = await authorize(ctx, args.keyDigest, 'media:upload', await scopeProject(ctx, args.keyDigest, asset?.projectId));
    return await idempotent(ctx, credential, args, 'media:delete-version', async () => {
      const current = await ctx.db.get(args.versionId);
      if (!current) throw new Error('Version unavailable');
      return await deleteAssetVersion(ctx, await ownedLockedAsset(ctx, credential, current.assetId, 'Version unavailable'), current);
    });
  },
});

export const updateVersionMetadata = internalMutation({
  args: { ...request, versionId: v.id('assetVersions'), metadata: v.any(), expectedUpdatedAt: v.optional(v.union(v.number(), v.null())) },
  handler: async (ctx, args) => {
    const version = await ctx.db.get(args.versionId);
    const asset = version && await ctx.db.get(version.assetId);
    const credential = await authorize(ctx, args.keyDigest, 'media:upload', asset?.projectId);
    if (!version || !asset) throw new Error('Version unavailable');
    return await idempotent(ctx, credential, args, 'media:metadata',
      () => writeVersionMetadata(ctx, credential.createdBy, args.versionId, parseVersionMetadata(ctx, args.metadata), args.expectedUpdatedAt));
  },
});

export const changes = internalMutation({
  args: { keyDigest: v.string(), projectId: v.id('projects'), folderId: v.optional(v.id('projectFolders')), since: v.number() },
  handler: async (ctx, args) => {
    const credential = await authorize(ctx, args.keyDigest, 'media:read', args.projectId);
    const project = await ctx.db.get(args.projectId);
    if (!project || project.createdBy !== credential.createdBy || project.archived) throw new Error('Project unavailable');
    if (args.folderId) {
      const folder = await ctx.db.get(args.folderId);
      if (!folder || folder.projectId !== project._id) throw new Error('Folder unavailable');
    }
    if (!Number.isSafeInteger(args.since) || args.since < 0) throw new Error('Invalid cursor');
    return await changesSince(ctx, project._id, args.since, args.folderId);
  },
});

async function authorizedSession(ctx: MutationCtx, keyDigest: string, sessionId: Id<'uploadSessions'>) {
  const session = await ctx.db.get(sessionId);
  if (!session?.automationCredentialId) throw new Error('Upload session unavailable');
  const credential = await authorize(ctx, keyDigest, 'media:upload', session.projectId);
  if (credential._id !== session.automationCredentialId) throw new Error('Upload session unavailable');
  return { credential, session };
}

export const claimUpload = internalMutation({
  args: { keyDigest: v.string(), sessionId: v.id('uploadSessions') },
  handler: async (ctx, args) => {
    const { credential, session } = await authorizedSession(ctx, args.keyDigest, args.sessionId);
    if (session.status === 'complete' && session.completedAssetId) return session;
    const now = Date.now();
    const stale = session.status === 'finalizing' &&
      (session.finalizingAt ?? session.createdAt) <= now - 10 * 60_000;
    if ((!stale && session.status !== 'pending') || session.expiresAt <= now) throw new Error('Upload session unavailable');
    await ctx.db.patch(session._id, { status: 'finalizing', finalizingAt: now });
    await ctx.db.insert('automationAudit', { credentialId: credential._id, action: 'media:upload:claim',
      targetId: session._id, outcome: 'succeeded', createdAt: Date.now() });
    return { ...session, finalizingAt: now };
  },
});

export const failUpload = internalMutation({
  args: { keyDigest: v.string(), sessionId: v.id('uploadSessions'), finalizingAt: v.number() },
  handler: async (ctx, args) => {
    const { session } = await authorizedSession(ctx, args.keyDigest, args.sessionId);
    if (session.status === 'finalizing' && session.finalizingAt === args.finalizingAt) await ctx.db.patch(session._id,
      { status: session.expiresAt > Date.now() ? 'pending' : 'failed' });
  },
});

export const finalizeUpload = internalMutation({
  args: { keyDigest: v.string(), sessionId: v.id('uploadSessions'), verifiedSizeBytes: v.number(),
    etag: v.optional(v.string()), posterKey: v.string(), durationSec: v.number(),
    width: v.number(), height: v.number() },
  handler: async (ctx, args) => {
    const { credential, session } = await authorizedSession(ctx, args.keyDigest, args.sessionId);
    const result = await finalizePersonalUpload(ctx, credential.createdBy, { ...args, processWithTrigger: true });
    await ctx.db.insert('automationAudit', { credentialId: credential._id, action: 'media:upload:complete',
      targetId: typeof result === 'string' ? result : result.assetId,
      outcome: session.status === 'complete' ? 'replayed' : 'succeeded', createdAt: Date.now() });
    return result;
  },
});

export const jobStatus = internalMutation({
  args: { keyDigest: v.string(), jobId: v.id('mediaJobs') },
  handler: async (ctx, args) => {
    const job = await ctx.db.get(args.jobId);
    if (!job) throw new Error('Media job unavailable');
    const asset = await ctx.db.get(job.assetId);
    if (!asset) throw new Error('Asset unavailable');
    const credential = await authorize(ctx, args.keyDigest, 'media:read', asset.projectId);
    await ctx.db.insert('automationAudit', { credentialId: credential._id, action: 'media:read',
      targetId: job._id, outcome: 'succeeded', createdAt: Date.now() });
    return { assetId: asset._id, jobId: job._id, status: job.status, stage: job.stage,
      attempt: job.attempt, runId: job.runId, error: job.error, updatedAt: job.updatedAt };
  },
});
