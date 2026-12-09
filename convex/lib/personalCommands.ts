import type { MutationCtx } from '../_generated/server';
import type { Doc, Id } from '../_generated/dataModel';
import { randomSecret } from './reviewAccess';
import { ensureVersionRatings } from './versionRatings';
import { reserveAssetNumber } from './assetNumber';
import { validateFolderParent, folderNameKey } from './folderTree';
import { parseProductionCode } from './shotCode';
import { designateShow, occupiedShowCodes, showForLocation, type ShowDesignation } from './showIdentity';
import { shotForDroppedFile } from './misfiled';
import { isLockedFolder } from './folderLock';
import { keepLegacyVersionFilenames } from './versionFilename';
import { assertFolderChangeable, assertSubtreeChangeable, requireFolderLink, type FolderActor, type FolderOwnerApp } from './folderLock';

function title(value: string, kind: string) {
  const normalized = value.trim();
  if (!normalized || normalized.length > 120) throw new Error(`${kind} title must be 1–120 characters`);
  return normalized;
}

function requireUploadFamily(asset: Doc<'videos'>, mimeType: string) {
  const isVideo = asset.assetClass ? asset.assetClass === 'VID' : asset.mimeType.startsWith('video/');
  if (isVideo !== mimeType.startsWith('video/')) throw new Error('Upload class does not match the existing asset');
}

async function requireVersionTarget(ctx: MutationCtx, asset: Doc<'videos'> | null, projectId: Id<'projects'>, mimeType: string) {
  if (!asset || asset.projectId !== projectId || ['archived', 'omitted'].includes(asset.status)) throw new Error('Version target unavailable');
  requireUploadFamily(asset, mimeType);
  const versions = await ctx.db.query('assetVersions').withIndex('by_asset', q => q.eq('assetId', asset._id)).collect();
  // An ordered batch may have a newer take processing while an earlier take is already ready.
  if (!asset.currentVersionId || !versions.some(version => version.processingState === 'ready')) throw new Error('Version target is not ready');
}

export async function createPersonalProject(ctx: MutationCtx, ownerId: Id<'appUsers'>, input: { title: string; description?: string } & ShowDesignation) {
  const now = Date.now();
  const showId = await designateShow(ctx, ownerId, title(input.title, 'Project'), input);
  return await ctx.db.insert('projects', {
    ...(showId ? { showId } : {}),
    title: title(input.title, 'Project'), slug: `personal-${randomSecret().slice(0, 16)}`,
    description: input.description?.trim().slice(0, 2000),
    downloadEnabledByDefault: false, visibility: 'private', nextAssetNumber: 1,
    createdBy: ownerId, createdAt: now, updatedAt: now,
  });
}

export async function updatePersonalProject(ctx: MutationCtx, ownerId: Id<'appUsers'>, projectId: Id<'projects'>,
  input: { title?: string; description?: string; clientName?: string; brandColor?: string; archived?: boolean }) {
  const project = await ctx.db.get(projectId);
  if (!project || project.createdBy !== ownerId) throw new Error('Project unavailable');
  if (project.purgeStartedAt) throw new Error('Project deletion is in progress');
  if (input.brandColor !== undefined && !/^#[0-9a-f]{6}$/i.test(input.brandColor)) throw new Error('Invalid brand color');
  await ctx.db.patch(projectId, {
    ...(input.title !== undefined ? { title: title(input.title, 'Project') } : {}),
    ...(input.description !== undefined ? { description: input.description.trim().slice(0, 2000) } : {}),
    ...(input.clientName !== undefined ? { clientName: input.clientName.trim().slice(0, 100) } : {}),
    ...(input.brandColor !== undefined ? { brandColor: input.brandColor.toLowerCase() } : {}),
    ...(input.archived !== undefined ? { archived: input.archived } : {}),
    updatedAt: Date.now(),
  });
  return projectId;
}

export async function createPersonalFolder(ctx: MutationCtx, ownerId: Id<'appUsers'>, projectId: Id<'projects'>, name: string, parentFolderId?: Id<'projectFolders'>,
  options: { actor?: FolderActor; ownerApp?: FolderOwnerApp; externalUrl?: string } & ShowDesignation = {}) {
  const actor = options.actor ?? {};
  const project = await ctx.db.get(projectId);
  if (!project || project.createdBy !== ownerId || project.archived) throw new Error('Project unavailable');
  const normalized = title(name, 'Folder');
  if (options.ownerApp && !actor.credentialId) throw new Error('Locked folders can only be created by an automation credential');
  if (options.externalUrl !== undefined && !options.ownerApp) throw new Error('Folder link requires a locked folder owned by the caller');
  const externalUrl = options.externalUrl === undefined ? undefined : requireFolderLink(options.externalUrl);
  const folders = await ctx.db.query('projectFolders').withIndex('by_project', q => q.eq('projectId', projectId)).collect();
  await validateFolderParent(ctx, projectId, parentFolderId);
  const parent = folders.find(folder => folder._id === parentFolderId);
  if (parent) assertFolderChangeable(parent, actor, 'given new subfolders');
  if (folders.some(folder => folder.parentFolderId === parentFolderId && folderNameKey(folder.title) === folderNameKey(normalized))) throw new Error('Folder already exists');
  const now = Date.now();
  const showId = await designateShow(ctx, ownerId, normalized, options);
  return await ctx.db.insert('projectFolders', {
    ...(showId ? { showId } : {}),
    projectId, parentFolderId, title: normalized, order: Math.max(0, ...folders.filter(folder => folder.parentFolderId === parentFolderId).map(folder => folder.order)) + 1,
    ...(options.ownerApp ? { ownerApp: options.ownerApp, ownerCredentialId: actor.credentialId, ...(externalUrl ? { externalUrl } : {}) } : {}),
    createdBy: ownerId, createdAt: now, updatedAt: now,
  });
}

export async function renamePersonalFolder(ctx: MutationCtx, ownerId: Id<'appUsers'>, folderId: Id<'projectFolders'>, name: string, actor: FolderActor = {}) {
  const folder = await ctx.db.get(folderId);
  if (!folder) throw new Error('Folder unavailable');
  const project = await ctx.db.get(folder.projectId);
  if (!project || project.createdBy !== ownerId || project.archived) throw new Error('Project unavailable');
  const normalized = title(name, 'Folder');
  assertFolderChangeable(folder, actor, 'renamed');
  const folders = await ctx.db.query('projectFolders').withIndex('by_project', q => q.eq('projectId', folder.projectId)).collect();
  if (folders.some(item => item._id !== folderId && item.parentFolderId === folder.parentFolderId && folderNameKey(item.title) === folderNameKey(normalized))) throw new Error('Folder already exists');
  await ctx.db.patch(folderId, { title: normalized, updatedAt: Date.now() });
  return folderId;
}

export async function movePersonalFolder(ctx: MutationCtx, ownerId: Id<'appUsers'>, folderId: Id<'projectFolders'>, parentFolderId: Id<'projectFolders'> | undefined, actor: FolderActor = {}) {
  const folder = await ctx.db.get(folderId);
  if (!folder) throw new Error('Folder unavailable');
  const project = await ctx.db.get(folder.projectId);
  if (!project || project.createdBy !== ownerId || project.archived) throw new Error('Project unavailable');
  assertFolderChangeable(folder, actor, 'moved');
  if (folder.parentFolderId === parentFolderId) return folderId;
  await validateFolderParent(ctx, folder.projectId, parentFolderId, folder._id);
  const folders = await ctx.db.query('projectFolders').withIndex('by_project', q => q.eq('projectId', folder.projectId)).collect();
  assertSubtreeChangeable(folders, folder._id, actor);
  const parent = folders.find(item => item._id === parentFolderId);
  if (parent) assertFolderChangeable(parent, actor, 'given new subfolders');
  if (folders.some(item => item._id !== folder._id && item.parentFolderId === parentFolderId && folderNameKey(item.title) === folderNameKey(folder.title))) throw new Error('Folder already exists');
  const order = Math.max(0, ...folders.filter(item => item._id !== folder._id && item.parentFolderId === parentFolderId).map(item => item.order)) + 1;
  await ctx.db.patch(folder._id, { parentFolderId, order, updatedAt: Date.now() });
  return folderId;
}

export function requireProductionCode(value: string) {
  const parsed = parseProductionCode(value);
  if (!parsed) throw new Error('Asset code must be a shot, deliverable or reference code such as BLR_EP101_PAR_0020, BLR_S1_TRL01 or BLR_REF_CHR_MARA_VOSS');
  return parsed.code;
}

/** The original asset (not a copy) that owns a production code in this project. */
export async function findAssetByCode(ctx: MutationCtx, projectId: Id<'projects'>, code: string) {
  const matches = await ctx.db.query('videos').withIndex('by_project_code', q => q.eq('projectId', projectId).eq('assetCode', code)).collect();
  return matches.find(asset => !asset.copiedFromAssetId) ?? null;
}

/** Canonical production code, refused when another original asset in the project already uses it. */
export async function requireFreeAssetCode(ctx: MutationCtx, projectId: Id<'projects'>, value: string) {
  const code = requireProductionCode(value);
  if (await findAssetByCode(ctx, projectId, code)) throw new Error('Asset code already exists in this project');
  return code;
}

export async function beginPersonalUpload(ctx: MutationCtx, ownerId: Id<'appUsers'>, input: {
  projectId: Id<'projects'>; folderId?: Id<'projectFolders'>; assetId?: Id<'videos'>; assetCode?: string; confirmedAssetCode?: string;
  originalFilename: string; mimeType: string; sizeBytes: number;
  sha256?: string;
  automationCredentialId?: Id<'automationCredentials'>;
  keepCurrentVersion?: boolean;
}) {
  const project = await ctx.db.get(input.projectId);
  if (!project || project.createdBy !== ownerId || project.archived) throw new Error('Project unavailable');
  if (!(input.mimeType.startsWith('video/') || ['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(input.mimeType)) || !Number.isSafeInteger(input.sizeBytes) ||
    input.sizeBytes < 1 || input.sizeBytes > 90 * 1024 ** 2) throw new Error('Unsupported upload');
  if (input.sha256 !== undefined && !/^[a-f0-9]{64}$/.test(input.sha256)) throw new Error('Invalid upload checksum');
  if (input.assetId) {
    const asset = await ctx.db.get(input.assetId);
    await requireVersionTarget(ctx, asset, project._id, input.mimeType);
  }
  const folder = input.folderId ? await ctx.db.get(input.folderId) : null;
  if (input.folderId && (!folder || folder.projectId !== project._id)) throw new Error('Folder unavailable');
  if (input.assetCode !== undefined && input.assetId) throw new Error('Asset code applies only to new assets');
  // Upload by code: an existing shot in this folder takes the upload as its next version; otherwise a new asset gets the code.
  let assetId = input.assetId, assetCode: string | undefined, takeOfCode = false;
  if (input.confirmedAssetCode !== undefined) {
    if (assetId || input.assetCode !== undefined) throw new Error('Choose either a new asset or an existing version target');
    const code = requireProductionCode(input.confirmedAssetCode);
    const parsed = parseProductionCode(code)!;
    const show = await showForLocation(ctx, project._id, input.folderId);
    if (!show || show.createdBy !== ownerId || parsed.kind !== 'deliverable' || parsed.show !== show.abbreviation) throw new Error('Choose a deliverable name belonging to this show');
    if ((await occupiedShowCodes(ctx, ownerId)).has(code)) throw new Error('Name already reserved; review a fresh name before uploading');
    assetCode = code;
  } else if (input.assetCode !== undefined) {
    const code = requireProductionCode(input.assetCode);
    const existing = await findAssetByCode(ctx, project._id, code);
    if (existing && (existing.folderId ?? null) !== (input.folderId ?? null)) throw new Error('Asset code already exists in another folder of this project');
    if (existing) { requireUploadFamily(existing, input.mimeType); assetId = existing._id; takeOfCode = true; } else assetCode = code;
  } else if (!assetId && folder) {
    // A file dropped into a locked folder by hand: its filename's shot code picks the shot.
    const shot = await shotForDroppedFile(ctx, project._id, folder, input.originalFilename);
    if (shot && shot.mimeType.startsWith('video/') === input.mimeType.startsWith('video/')) { assetId = shot._id; takeOfCode = true; }
  }
  if (!assetId && !assetCode && !input.automationCredentialId && input.mimeType.startsWith('video/') && (!folder || !isLockedFolder(folder)) && await showForLocation(ctx, project._id, input.folderId)) throw new Error('Confirm a production name before uploading this Show deliverable');
  const extensions: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif', 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' };
  const extension = input.originalFilename.match(/\.([a-zA-Z0-9]{1,8})$/)?.[1]?.toLowerCase() ?? extensions[input.mimeType] ?? 'bin';
  const objectKey = `assets/${project._id}/${input.mimeType.startsWith('image/') ? 'images' : 'videos'}/${randomSecret()}/original.${extension}`;
  const now = Date.now();
  const sessionId = await ctx.db.insert('uploadSessions', {
    projectId: project._id, folderId: input.folderId, assetId, assetCode,
    ...(takeOfCode ? { takeOfCode } : {}), ...(input.keepCurrentVersion ? { keepCurrentVersion: true } : {}),
    automationCredentialId: input.automationCredentialId, objectKey,
    originalFilename: input.originalFilename.slice(0, 240), mimeType: input.mimeType,
    sizeBytes: input.sizeBytes, sha256: input.sha256,
    status: 'pending', expiresAt: now + 60 * 60_000, createdAt: now,
  });
  return { sessionId, objectKey, expiresAt: now + 60 * 60_000, ...(takeOfCode ? { assetId } : {}) };
}

export type FinalizeUploadInput = {
  sessionId: Id<'uploadSessions'>; verifiedSizeBytes: number; etag?: string;
  posterKey: string; durationSec: number; width: number; height: number;
  processWithTrigger?: boolean;
};

export async function finalizePersonalUpload(ctx: MutationCtx, ownerId: Id<'appUsers'>, args: FinalizeUploadInput) {
  const session = await ctx.db.get(args.sessionId);
  if (!session) throw new Error('Upload session unavailable');
  const project = await ctx.db.get(session.projectId);
  if (!project || project.createdBy !== ownerId || project.archived) throw new Error('Project unavailable');
  if (session.status === 'complete' && session.completedAssetId) {
    return args.processWithTrigger
      ? { assetId: session.completedAssetId, jobId: session.completedJobId }
      : session.completedAssetId;
  }
  if (session.status !== 'finalizing' || session.expiresAt <= Date.now() ||
    session.sizeBytes !== args.verifiedSizeBytes) throw new Error('Upload verification failed');
  const folder = session.folderId ? await ctx.db.get(session.folderId) : null;
  if (session.folderId && (!folder || folder.projectId !== project._id)) throw new Error('Folder unavailable');
  // Without a code, a new asset in a locked folder is misfiled until someone files it.
  const misfiled = !!folder && isLockedFolder(folder) && !session.assetCode;
  const isImage = session.mimeType.startsWith('image/');
  const processing = !!args.processWithTrigger && !isImage;
  if (args.posterKey !== `${session.objectKey.slice(0, session.objectKey.lastIndexOf('/'))}/poster.jpg` ||
    !Number.isFinite(args.durationSec) || (!isImage && args.durationSec <= 0) || args.durationSec < 0 || args.durationSec > 24 * 60 * 60 ||
    !Number.isSafeInteger(args.width) || args.width < 1 || args.width > 16384 ||
    !Number.isSafeInteger(args.height) || args.height < 1 || args.height > 16384) {
    throw new Error('Upload metadata invalid');
  }
  const now = Date.now();
  let assetId = session.assetId;
  let version = 1;
  if (assetId) {
    const existing = await ctx.db.get(assetId);
    if (!existing || existing.projectId !== project._id) throw new Error('Version target unavailable');
    if (!session.takeOfCode) await requireVersionTarget(ctx, existing, project._id, session.mimeType);
    requireUploadFamily(existing, session.mimeType);
    await ensureVersionRatings(ctx, existing);
    const versions = await ctx.db.query('assetVersions').withIndex('by_asset', q => q.eq('assetId', assetId!)).collect();
    version = Math.max(0, ...versions.map(item => item.version)) + 1;
    // The asset's name follows the new current version below; older versions keep theirs.
    if (!session.keepCurrentVersion || !existing.currentVersionId) await keepLegacyVersionFilenames(ctx, existing);
  } else {
    const number = await reserveAssetNumber(ctx, project.createdBy);
    const assetClass = isImage ? 'IMG' : 'VID';
    const assetCode = session.assetCode ? await requireFreeAssetCode(ctx, project._id, session.assetCode)
      : `${assetClass}_${new Date(now).toISOString().slice(0, 10).replaceAll('-', '')}_${String(number).padStart(5, '0')}`;
    assetId = await ctx.db.insert('videos', {
      projectId: project._id, folderId: session.folderId, assetClass, assetNumber: number,
      assetCode, title: assetCode, originalFilename: session.originalFilename,
      storageKey: session.objectKey, mimeType: session.mimeType, sizeBytes: session.sizeBytes,
      status: 'awaiting_review', viewed: false, rating: 0, isSelect: false, commentCount: 0,
      tags: [], downloadEnabled: false, order: number, uploadedBy: ownerId,
      uploadedAt: now, updatedAt: now, processingStatus: processing ? 'processing' : 'ready',
      ...(misfiled ? { misfiled: true } : {}),
    });
    await ctx.db.patch(project._id, { nextAssetNumber: number + 1, updatedAt: now });
  }
  const versionId = await ctx.db.insert('assetVersions', {
    assetId, version, rating: 0, sourceRevision: 0, originalKey: session.objectKey, posterKey: args.posterKey, originalFilename: session.originalFilename,
    mimeType: session.mimeType, sizeBytes: session.sizeBytes, etag: args.etag,
    processingState: processing ? 'processing' : 'ready', createdAt: now, updatedAt: now,
    ...(isImage ? {} : { durationSec: args.durationSec }), width: args.width, height: args.height,
  });
  const keepPick = !!session.keepCurrentVersion && !!session.assetId && !!(await ctx.db.get(assetId))?.currentVersionId;
  if (keepPick) await ctx.db.patch(assetId, { updatedAt: now, versionsUpdatedAt: now });
  else await ctx.db.patch(assetId, {
    rating: 0,
    versionsUpdatedAt: now, currentVersionId: versionId, storageKey: session.objectKey, thumbnailKey: args.posterKey,
    originalFilename: session.originalFilename, mimeType: session.mimeType,
    sizeBytes: session.sizeBytes, processingStatus: processing ? 'processing' : 'ready',
    updatedAt: now, durationSec: isImage ? undefined : args.durationSec, width: args.width, height: args.height,
  });
  const jobId = processing ? await ctx.db.insert('mediaJobs', {
    assetId, versionId, status: 'queued', stage: 'verify', attempt: 1,
    createdAt: now, updatedAt: now,
  }) : undefined;
  await ctx.db.patch(session._id, { status: 'complete', completedAssetId: assetId, completedJobId: jobId });
  return args.processWithTrigger ? { assetId, jobId } : assetId;
}
