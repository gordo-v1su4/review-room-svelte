import { v, ConvexError } from 'convex/values';
import { contractDeletedReferences } from './destinationRemovals';
import { internalMutation, internalQuery } from './_generated/server';
import type { MutationCtx, QueryCtx } from './_generated/server';
import type { Id } from './_generated/dataModel';
import { owner } from './personal';
import { issueGrant, confirmGrantAgain } from './publicationGrants';
import { randomSecret } from './lib/reviewAccess';
import { isLockedFolder } from './lib/folderLock';
import { internal } from './_generated/api';
import { versionFeedback } from './lib/versionRatings';
import { refreshPublishedVersion } from './lib/portfolioUpdates';

async function ownedProject(ctx: MutationCtx | QueryCtx, projectId: Id<'projects'>) {
  const profile = await owner(ctx);
  const project = await ctx.db.get(projectId);
  if (!project || project.createdBy !== profile._id || project.archived) throw new ConvexError({ code: 'SYNC_PROJECT_UNAVAILABLE' });
  return { profile, project };
}

/** The server persists a verified target connection; ordinary upload never calls this module. */
export const saveConnection = internalMutation({
  args: { destinationKey: v.literal('trailer-feed'), projectId: v.id('projects'), folderId: v.optional(v.id('projectFolders')), targetRunId: v.string(), replacesConnectionId: v.optional(v.id('destinationConnections')), replacementStatuses: v.optional(v.array(v.object({ versionId: v.id('assetVersions'), state: v.union(v.literal('registered'), v.literal('reserved'), v.literal('target_suppressed'), v.literal('source_deleted'), v.literal('unregistered')), consentGeneration: v.optional(v.number()) }))) },
  handler: async (ctx, args) => {
    const { profile } = await ownedProject(ctx, args.projectId);
    const folder = args.folderId && await ctx.db.get(args.folderId);
    if (args.folderId && (!folder || folder.projectId !== args.projectId)) throw new ConvexError({ code: 'SYNC_FOLDER_UNAVAILABLE' });
    if (folder && isLockedFolder(folder)) throw new ConvexError({ code: 'SYNC_FOLDER_LOCKED' });
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(args.targetRunId)) throw new ConvexError({ code: 'SYNC_TARGET_INVALID' });
    const history = await ctx.db.query('destinationConnections').withIndex('by_source_folder', q => q.eq('destinationKey', args.destinationKey).eq('projectId', args.projectId).eq('folderId', args.folderId)).collect();
    const existing = history.find(item => !item.replacedByConnectionId);
    if (args.replacesConnectionId) {
      const old = history.find(item => item._id === args.replacesConnectionId);
      if (!old || old.createdBy !== profile._id || old.targetRunId === args.targetRunId) throw new ConvexError({ code: 'SYNC_CONNECTION_CHANGED' });
      if (old.replacedByConnectionId) {
        if (existing?._id === old.replacedByConnectionId && existing.targetRunId === args.targetRunId) return existing._id;
        throw new ConvexError({ code: 'SYNC_CONNECTION_CHANGED' });
      }
      if (existing?._id !== old._id) throw new ConvexError({ code: 'SYNC_CONNECTION_CHANGED' });
      const { replacementStatuses, ...connectionFields } = args;
      const statuses = new Map((replacementStatuses ?? []).map(status => [status.versionId, status]));
      const replacement = await ctx.db.insert('destinationConnections', { ...connectionFields, createdBy: profile._id, createdAt: Date.now(), updatedAt: Date.now() });
      await ctx.db.patch(old._id, { replacedByConnectionId: replacement, updatedAt: Date.now() });
      const jobs = await ctx.db.query('syncOutbox').withIndex('by_connection', q => q.eq('connectionId', old._id)).collect();
      for (const job of jobs) {
        const status = statuses.get(job.versionId);
        if (!status) throw new ConvexError({ code: 'SYNC_CONNECTION_CHANGED' });
        const targetState = status.state === 'unregistered' || status.state === 'source_deleted' ? status.state : 'target_suppressed';
        if (job.state !== 'source_deleted') await ctx.db.patch(job._id, { state: targetState === 'source_deleted' ? 'source_deleted' : 'disconnected', targetState, targetConsentGeneration: status.consentGeneration, attemptToken: undefined, leaseUntil: undefined, lastError: 'Target project was removed; connection replaced with fresh consent required', updatedAt: Date.now() });
        const grant = await ctx.db.query('publicationGrants').withIndex('by_destination_version', q => q.eq('destinationKey', 'trailer-feed').eq('versionId', job.versionId)).unique();
        if (grant?.consentGeneration === job.consentGeneration && grant.revokedAt === undefined) await ctx.db.patch(grant._id, { revokedAt: Date.now() });
      }
      return replacement;
    }
    if (existing) {
      if (existing.targetRunId !== args.targetRunId) throw new ConvexError({ code: 'SYNC_CONNECTION_CHANGED' });
      return existing._id;
    }
    const { replacementStatuses: _statuses, ...connectionFields } = args;
    return await ctx.db.insert('destinationConnections', { ...connectionFields, createdBy: profile._id, createdAt: Date.now(), updatedAt: Date.now() });
  },
});

export const prepareConnection = internalQuery({
  args: { projectId: v.string(), folderId: v.optional(v.string()), replacesConnectionId: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const projectId = ctx.db.normalizeId('projects', args.projectId);
    const folderId = args.folderId ? ctx.db.normalizeId('projectFolders', args.folderId) : undefined;
    if (!projectId || (args.folderId && !folderId)) throw new ConvexError({ code: 'SYNC_PROJECT_UNAVAILABLE' });
    const { project } = await ownedProject(ctx, projectId);
    const folder = folderId && await ctx.db.get(folderId);
    if (args.folderId && (!folder || folder.projectId !== project._id)) throw new ConvexError({ code: 'SYNC_FOLDER_UNAVAILABLE' });
    if (folder && isLockedFolder(folder)) throw new ConvexError({ code: 'SYNC_FOLDER_LOCKED' });
    const oldId = args.replacesConnectionId && ctx.db.normalizeId('destinationConnections', args.replacesConnectionId);
    const old = oldId && await ctx.db.get(oldId);
    if (args.replacesConnectionId && (!old || old.projectId !== project._id || old.folderId !== (folderId ?? undefined))) throw new ConvexError({ code: 'SYNC_CONNECTION_UNAVAILABLE' });
    const previousJobs = old ? await ctx.db.query('syncOutbox').withIndex('by_connection', q => q.eq('connectionId', old._id)).collect() : [];
    const previousVersions = [...new Map(previousJobs.map(job => [job.versionId, { versionId: job.versionId, assetId: job.assetId }])).values()];
    return { projectId: project._id, folderId: folderId ?? undefined, title: folder ? folder.title : project.title, previousVersions, ...(old ? { replacesConnectionId: old._id, oldTargetRunId: old.targetRunId } : {}) };
  },
});

export const workspace = internalQuery({
  args: { projectId: v.string(), folderId: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const projectId = ctx.db.normalizeId('projects', args.projectId);
    const folderId = args.folderId ? ctx.db.normalizeId('projectFolders', args.folderId) : undefined;
    if (!projectId || (args.folderId && !folderId)) throw new ConvexError({ code: 'SYNC_PROJECT_UNAVAILABLE' });
    const { project } = await ownedProject(ctx, projectId);
    const folders = await ctx.db.query('projectFolders').withIndex('by_project', q => q.eq('projectId', projectId)).collect();
    if (folderId && !folders.some(folder => folder._id === folderId)) throw new ConvexError({ code: 'SYNC_FOLDER_UNAVAILABLE' });
    const assets = await ctx.db.query('videos').withIndex('by_project', q => q.eq('projectId', projectId)).collect();
    const options = [];
    for (const asset of assets) {
      if (asset.status === 'archived' || (folderId && asset.folderId !== folderId)) continue;
      const versions = await ctx.db.query('assetVersions').withIndex('by_asset', q => q.eq('assetId', asset._id)).collect();
      for (const version of versions) {
        if (!version.mimeType.startsWith('video/')) continue;
        const metadata = version.creativeMetadata;
        const imageIds = [...new Set([...(metadata?.gridImageVersionId ? [metadata.gridImageVersionId] : []), ...(metadata?.referenceImageVersionIds ?? [])])];
        const images = [];
        for (const id of imageIds) {
          const imageVersion = await ctx.db.get(id);
          const image = imageVersion && await ctx.db.get(imageVersion.assetId);
          images.push({ versionId: id, label: image && imageVersion ? `${image.assetCode ?? image.title} · V${imageVersion.version}` : 'Missing image', ready: !!(image && image.projectId === projectId && image.status !== 'archived' && image.assetClass !== 'VID' && imageVersion?.mimeType.startsWith('image/') && imageVersion.processingState === 'ready'), grid: id === metadata?.gridImageVersionId });
        }
        options.push({ versionId: version._id, assetId: asset._id, assetCode: asset.assetCode ?? asset.title, title: asset.title, version: version.version,
          isCurrent: version._id === asset.currentVersionId, expectedMetadataUpdatedAt: version.metadataUpdatedAt ?? null,
          sourceCreatedAt: metadata?.sourceCreatedAt ?? version.createdAt, model: metadata?.model ?? '', sourceLabel: metadata?.sourceLabel ?? '',
          promptPreview: (metadata?.prompt ?? '').slice(0, 140), images, excluded: !!version.excluded, ready: !version.excluded && version.processingState === 'ready' && images.every(image => image.ready) });
      }
    }
    options.sort((a, b) => a.sourceCreatedAt - b.sourceCreatedAt || a.versionId.localeCompare(b.versionId));
    return { projectTitle: project.title, folders: folders.map(folder => ({ id: folder._id, title: folder.title, locked: isLockedFolder(folder) })), versions: options };
  },
});

export const snapshot = internalQuery({
  args: { projectId: v.id('projects') },
  handler: async (ctx, args) => {
    await ownedProject(ctx, args.projectId);
    const connections = await ctx.db.query('destinationConnections').withIndex('by_project', q => q.eq('projectId', args.projectId)).collect();
    const batches = await ctx.db.query('syncBatches').withIndex('by_project', q => q.eq('projectId', args.projectId)).collect();
    const jobs = await ctx.db.query('syncOutbox').withIndex('by_project', q => q.eq('projectId', args.projectId)).collect();
    const removals = await ctx.db.query('destinationRemovals').withIndex('by_project', q => q.eq('projectId', args.projectId)).collect();
    const latestGenerations = new Map<string, number>();
    const excluded = new Set<string>();
    for (const job of jobs) {
      if ((await ctx.db.get(job.versionId))?.excluded) excluded.add(job.versionId);
      const key = `${job.connectionId}/${job.versionId}`;
      latestGenerations.set(key, Math.max(latestGenerations.get(key) ?? 0, job.consentGeneration));
    }
    return { connections, removals:removals.map(job => ({versionId:job.sourceVersionId,state:job.state,attempts:job.attempts,lastError:job.lastError})), batches: batches.map(({ reservationJson: _reservation, reactivationJson: _reactivation, requestFingerprint: _fingerprint, attemptToken: _token, leaseUntil: _lease, ...batch }) => batch), items: jobs.map(job => {
      const payload = JSON.parse(job.payloadJson);
      return { id: job._id, batchId: job.batchId, connectionId: job.connectionId, versionId: job.versionId,
        state: job.state, targetState: job.targetState, excluded: excluded.has(job.versionId), consentGeneration: job.consentGeneration, attempts: job.attempts, lastError: job.lastError,
        model: payload.metadata.model, prompt: payload.metadata.prompt, sourceLabel: payload.metadata.sourceLabel,
        targetArtifactId: job.targetArtifactId, targetVersionNumber: job.targetVersionNumber,
        canSyncAgain: !excluded.has(job.versionId) && job.state === 'disconnected' && job.targetState === 'target_suppressed' && latestGenerations.get(`${job.connectionId}/${job.versionId}`) === job.consentGeneration };
    }) };
  },
});

export const prepareReconciliation = internalQuery({
  args: { projectId: v.string() },
  handler: async (ctx, args) => {
    const projectId = ctx.db.normalizeId('projects', args.projectId);
    if (!projectId) throw new ConvexError({ code: 'SYNC_PROJECT_UNAVAILABLE' });
    await ownedProject(ctx, projectId);
    const jobs = await ctx.db.query('syncOutbox').withIndex('by_project', q => q.eq('projectId', projectId)).collect();
    return jobs.filter(job => job.state === 'synced' || job.state === 'disconnected').map(job => ({ jobId: job._id, assetId: job.assetId, versionId: job.versionId, consentGeneration: job.consentGeneration }));
  },
});

export const applyReconciliation = internalMutation({
  args: { results: v.array(v.object({ jobId: v.id('syncOutbox'), expectedGeneration: v.number(), state: v.union(v.literal('registered'), v.literal('reserved'), v.literal('target_suppressed'), v.literal('source_deleted'), v.literal('unregistered')), consentGeneration: v.optional(v.number()), targetRunId: v.optional(v.string()), targetArtifactId: v.optional(v.string()), targetVersionNumber: v.optional(v.number()) })) },
  handler: async (ctx, args) => {
    for (const result of args.results) {
      const job = await ctx.db.get(result.jobId);
      if (!job || (job.state !== 'synced' && job.state !== 'disconnected') || job.targetState === 'unsync_pending' || job.consentGeneration !== result.expectedGeneration) continue;
      const connection = await ctx.db.get(job.connectionId);
      const matches = result.state === 'registered' && result.consentGeneration === job.consentGeneration && result.targetRunId === connection?.targetRunId && result.targetArtifactId === job.targetArtifactId && result.targetVersionNumber === job.targetVersionNumber;
      if (matches && await stillAuthorized(ctx, job)) continue;
      await ctx.db.patch(job._id, { state: result.state === 'source_deleted' ? 'source_deleted' : 'disconnected', targetState: result.state, targetConsentGeneration: result.consentGeneration, lastError: 'Destination no longer contains this authorized exact version', updatedAt: Date.now() });
    }
  },
});

async function confirmSelection(ctx: MutationCtx, args: { connectionId: string; confirmationId: string; versions: {versionId:string;expectedMetadataUpdatedAt:number|null}[]; expectedGeneration?:number }) {
    const profile = await owner(ctx);
    const connectionId = ctx.db.normalizeId('destinationConnections', args.connectionId);
    const connection = connectionId && await ctx.db.get(connectionId);
    if (!connection || connection.createdBy !== profile._id || connection.replacedByConnectionId) throw new ConvexError({ code: 'SYNC_CONNECTION_UNAVAILABLE' });
    await ownedProject(ctx, connection.projectId);
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(args.confirmationId) || !args.versions.length || args.versions.length > 100 || new Set(args.versions.map(item => item.versionId)).size !== args.versions.length) throw new ConvexError({ code: 'SYNC_SELECTION_INVALID' });
    if (args.expectedGeneration !== undefined && (!Number.isSafeInteger(args.expectedGeneration) || args.expectedGeneration < 1 || args.versions.length !== 1)) throw new ConvexError({ code: 'SYNC_SELECTION_INVALID' });
    const requestFingerprint = JSON.stringify({ connectionId: args.connectionId, expectedGeneration: args.expectedGeneration, versions: [...args.versions].sort((a, b) => a.versionId.localeCompare(b.versionId)) });
    const existing = await ctx.db.query('syncBatches').withIndex('by_confirmation', q => q.eq('confirmationId', args.confirmationId)).unique();
    if (existing) {
      if (existing.requestFingerprint !== requestFingerprint) throw new ConvexError({ code: 'SYNC_CONFIRMATION_CHANGED' });
      return { batchId: existing._id };
    }
    const retiredConnectionIds = new Set<string>();
    let ancestorId = connection.replacesConnectionId;
    while (ancestorId && retiredConnectionIds.size < 100) {
      if (retiredConnectionIds.has(ancestorId)) throw new ConvexError({ code: 'SYNC_CONNECTION_CHANGED' });
      retiredConnectionIds.add(ancestorId);
      const ancestor = await ctx.db.get(ancestorId);
      if (!ancestor || ancestor.projectId !== connection.projectId || ancestor.folderId !== connection.folderId) throw new ConvexError({ code: 'SYNC_CONNECTION_CHANGED' });
      ancestorId = ancestor.replacesConnectionId;
    }
    if (ancestorId) throw new ConvexError({ code: 'SYNC_CONNECTION_CHANGED' });
    const selected = [];
    for (const item of args.versions) {
      const id = ctx.db.normalizeId('assetVersions', item.versionId);
      const version = id && await ctx.db.get(id);
      const asset = version && await ctx.db.get(version.assetId);
      if (version?.excluded) throw new ConvexError({ code: 'GRANT_VERSION_EXCLUDED' });
      if (!version || !asset || asset.projectId !== connection.projectId || (connection.folderId && asset.folderId !== connection.folderId) || !version.mimeType.startsWith('video/')) throw new ConvexError({ code: 'SYNC_VERSION_UNAVAILABLE' });
      if ((version.metadataUpdatedAt ?? null) !== item.expectedMetadataUpdatedAt) throw new ConvexError({ code: 'SYNC_SELECTION_CHANGED' });
      const history = await ctx.db.query('syncOutbox').withIndex('by_source_version', q => q.eq('connectionId', connection._id).eq('versionId', version._id)).collect();
      const previous = history.sort((a,b) => b.consentGeneration - a.consentGeneration)[0];
      if (args.expectedGeneration !== undefined) {
        if (!previous || previous.state !== 'disconnected' || previous.targetState !== 'target_suppressed' || previous.consentGeneration !== args.expectedGeneration || !previous.targetConsentGeneration) throw new ConvexError({ code: 'SYNC_REACTIVATION_UNAVAILABLE' });
      } else if (previous) throw new ConvexError({ code: 'SYNC_VERSION_ALREADY_SELECTED' });
      const priorConnectionJobs = retiredConnectionIds.size ? (await ctx.db.query('syncOutbox').withIndex('by_version', q => q.eq('versionId', version._id)).collect()).filter(job => retiredConnectionIds.has(job.connectionId)) : [];
      const replacementPrevious = priorConnectionJobs.sort((a,b) => b.consentGeneration - a.consentGeneration)[0];
      if (replacementPrevious && (replacementPrevious.state !== 'disconnected' || !['target_suppressed', 'unregistered'].includes(replacementPrevious.targetState ?? ''))) throw new ConvexError({ code: 'SYNC_REACTIVATION_UNAVAILABLE' });
      selected.push({ version, asset, previous, replacementPrevious, sourceCreatedAt: version.creativeMetadata?.sourceCreatedAt ?? version.createdAt });
    }
    selected.sort((a, b) => a.sourceCreatedAt - b.sourceCreatedAt || a.version._id.localeCompare(b.version._id));
    const jobs = [];
    let bytes = 0;
    const reactivations = [];
    for (const { version, asset, previous, replacementPrevious, sourceCreatedAt } of selected) {
      const metadata = version.creativeMetadata ?? { model: '', prompt: '', sourceLabel: '', referenceImageVersionIds: [] };
      const references = [...new Set([...(metadata.gridImageVersionId ? [metadata.gridImageVersionId] : []), ...metadata.referenceImageVersionIds])];
      const consent = { destinationKey: 'trailer-feed' as const, versionId: version._id, referenceVersionIds: references, allowedOrigins: ['https://www.trailerfeed.video', 'https://trailerfeed.video'] };
      const reactivated = previous ?? replacementPrevious;
      const currentGrant = args.expectedGeneration !== undefined || replacementPrevious ? await ctx.db.query('publicationGrants').withIndex('by_destination_version', q => q.eq('destinationKey', 'trailer-feed').eq('versionId', version._id)).unique() : null;
      if ((args.expectedGeneration !== undefined || replacementPrevious) && !currentGrant) throw new ConvexError({ code: 'GRANT_UNAVAILABLE' });
      const grant = currentGrant && reactivated ? await confirmGrantAgain(ctx, { ...consent, expectedGeneration: currentGrant.consentGeneration, nextGeneration: Math.max(currentGrant.consentGeneration, reactivated.targetConsentGeneration ?? 0) + 1, confirmationId: args.confirmationId }) : await issueGrant(ctx, consent);
      const media = (id: string, variant = 'original') => `https://review.v1su4.dev/api/destination-media/${grant.slug}/${id}/${variant}`;
      const identity = { source_asset_id: asset._id, source_version_id: version._id, source_created_at: new Date(sourceCreatedAt).toISOString(), consent_generation: grant.consentGeneration };
      if (reactivated?.targetState === 'target_suppressed') reactivations.push({ ...identity, intent: 'sync-again', expected_generation: reactivated.targetConsentGeneration, run_id: connection.targetRunId, batch_id: randomSecret() });
      else if (connection.replacesConnectionId) reactivations.push({ intent: 'reserve-fresh', run_id: connection.targetRunId, batch_id: randomSecret(), versions: [identity] });
      const payloadJson = JSON.stringify({ ...identity, run_id: connection.targetRunId, batch_id: args.confirmationId,
        ...versionFeedback(asset, version),
        source_asset_code: asset.assetCode ?? asset.title,
        media_url: media(version._id), ...(version.posterKey ? { poster_url: media(version._id, 'poster') } : {}), metadata,
        ...(version._id === asset.currentVersionId ? { is_current: true } : {}),
        ...(metadata.gridImageVersionId ? { grid: { source_version_id: metadata.gridImageVersionId, media_url: media(metadata.gridImageVersionId) } } : {}),
        references: metadata.referenceImageVersionIds.map(id => ({ source_version_id: id, media_url: media(id) })) });
      const length = new TextEncoder().encode(payloadJson).byteLength;
      bytes += length;
      if (length > 800000 || bytes > 4 * 1024 * 1024) throw new ConvexError({ code: 'SYNC_BATCH_TOO_LARGE' });
      jobs.push({ versionId: version._id, assetId: asset._id, consentGeneration: grant.consentGeneration, payloadJson, identity });
    }
    const now = Date.now();
    const batchId = await ctx.db.insert('syncBatches', { confirmationId: args.confirmationId, connectionId: connection._id, projectId: connection.projectId,
      requestFingerprint, reactivationJson: reactivations.length ? JSON.stringify(reactivations) : undefined, reservationJson: JSON.stringify({ batch_id: args.confirmationId, run_id: connection.targetRunId, versions: jobs.map(job => job.identity) }),
      orderedVersionIds: jobs.map(job => job.versionId), state: 'queued', attempts: 0, createdAt: now, updatedAt: now });
    for (const job of jobs) await ctx.db.insert('syncOutbox', { batchId, connectionId: connection._id, projectId: connection.projectId,
      versionId: job.versionId, assetId: job.assetId, consentGeneration: job.consentGeneration, payloadJson: job.payloadJson,
      state: 'queued', attempts: 0, createdAt: now, updatedAt: now });
    await ctx.scheduler.runAfter(0, internal.destinationDelivery.reserve, { batchId });
    return { batchId };
}

export const confirm = internalMutation({
  args: { connectionId: v.string(), confirmationId: v.string(), versions: v.array(v.object({ versionId: v.string(), expectedMetadataUpdatedAt: v.union(v.number(), v.null()) })) },
  handler: confirmSelection,
});

export const syncAgain = internalMutation({
  args: { connectionId: v.string(), confirmationId: v.string(), versionId: v.string(), expectedGeneration: v.number(), expectedMetadataUpdatedAt: v.union(v.number(), v.null()) },
  handler: async (ctx, args) => confirmSelection(ctx, { connectionId: args.connectionId, confirmationId: args.confirmationId, expectedGeneration: args.expectedGeneration, versions: [{versionId:args.versionId,expectedMetadataUpdatedAt:args.expectedMetadataUpdatedAt}] }),
});

export const claimBatch = internalMutation({
  args: { batchId: v.id('syncBatches') },
  handler: async (ctx, args): Promise<{ token: string; reservationJson: string; reactivationJson?: string; preparationIndex: number } | null> => {
    const batch = await ctx.db.get(args.batchId);
    if (!batch || batch.state !== 'queued' || (batch.leaseUntil ?? 0) > Date.now()) return null;
    const jobs = await ctx.db.query('syncOutbox').withIndex('by_batch', q => q.eq('batchId', batch._id)).collect();
    for (const job of jobs) if (job.state === 'queued' && !await stillAuthorized(ctx, job)) {
      await ctx.db.patch(batch._id, { state: 'failed', lastError: 'Source consent no longer authorizes this batch', updatedAt: Date.now() });
      for (const pending of jobs) if (pending.state === 'queued') await ctx.db.patch(pending._id, { state: 'disconnected', lastError: 'Source consent no longer authorizes this batch', updatedAt: Date.now() });
      return null;
    }
    const token = randomSecret();
    await ctx.db.patch(batch._id, { attemptToken: token, leaseUntil: Date.now() + 60000, attempts: batch.attempts + 1, updatedAt: Date.now() });
    await ctx.scheduler.runAfter(61000, internal.destinationDelivery.reserve, args);
    return { token, reservationJson: batch.reservationJson, reactivationJson: batch.reactivationJson, preparationIndex: batch.preparationIndex ?? 0 };
  },
});

// Each acknowledged preparation is durable. Renewals also schedule recovery,
// since an older watchdog may return while the extended lease is still active.
export const advancePreparation = internalMutation({
  args: { batchId: v.id('syncBatches'), token: v.string(), index: v.number(), release: v.optional(v.boolean()) },
  handler: async (ctx, args): Promise<boolean> => {
    const batch = await ctx.db.get(args.batchId);
    if (!batch || batch.state !== 'queued' || batch.attemptToken !== args.token || (batch.leaseUntil ?? 0) <= Date.now()) return false;
    if (!Number.isSafeInteger(args.index) || args.index < (batch.preparationIndex ?? 0) || args.index > (batch.preparationIndex ?? 0) + 1) return false;
    await ctx.db.patch(batch._id, { preparationIndex: args.index, attemptToken: args.release ? undefined : args.token, leaseUntil: args.release ? undefined : Date.now() + 60000, updatedAt: Date.now() });
    await ctx.scheduler.runAfter(args.release ? 0 : 61000, internal.destinationDelivery.reserve, { batchId: batch._id });
    return true;
  },
});

export const finishReservation = internalMutation({
  args: { batchId: v.id('syncBatches'), token: v.string(), ok: v.boolean(), disconnected: v.optional(v.boolean()), error: v.optional(v.string()) },
  handler: async (ctx, args): Promise<void> => {
    const batch = await ctx.db.get(args.batchId);
    if (!batch || batch.attemptToken !== args.token || batch.state !== 'queued') return;
    await ctx.db.patch(batch._id, { state: args.ok ? 'reserved' : 'failed', attemptToken: undefined, leaseUntil: undefined, lastError: args.error, updatedAt: Date.now() });
    const jobs = await ctx.db.query('syncOutbox').withIndex('by_batch', q => q.eq('batchId', batch._id)).collect();
    for (const job of jobs) if (job.state === 'queued') {
      if (args.ok) await ctx.scheduler.runAfter(0, internal.destinationDelivery.item, { jobId: job._id });
      else await ctx.db.patch(job._id, { state: args.disconnected ? 'disconnected' : 'failed', lastError: args.error ?? 'Destination reservation failed', updatedAt: Date.now() });
    }
  },
});

async function stillAuthorized(ctx: MutationCtx, job: { connectionId: Id<'destinationConnections'>; projectId: Id<'projects'>; assetId: Id<'videos'>; versionId: Id<'assetVersions'>; consentGeneration: number }) {
  const connection = await ctx.db.get(job.connectionId);
  const project = await ctx.db.get(job.projectId);
  const asset = await ctx.db.get(job.assetId);
  const version = await ctx.db.get(job.versionId);
  if (version?.excluded) return false;
  const grant = await ctx.db.query('publicationGrants').withIndex('by_destination_version', q => q.eq('destinationKey', 'trailer-feed').eq('versionId', job.versionId)).unique();
  if (!(connection && !connection.replacedByConnectionId && project && !project.archived && project.createdBy === connection.createdBy && asset && asset.projectId === project._id && asset.status !== 'archived' && version && version.assetId === asset._id && version.processingState === 'ready' && grant && grant.projectId === project._id && grant.assetId === asset._id && grant.createdBy === connection.createdBy && grant.consentGeneration === job.consentGeneration && grant.revokedAt === undefined && (grant.expiresAt === undefined || grant.expiresAt > Date.now()))) return false;
  for (const id of grant.referenceVersionIds) {
    const reference = await ctx.db.get(id);
    if (!reference && await ctx.db.query('destinationRemovals').withIndex('by_source_version', q => q.eq('sourceVersionId', id)).unique()) continue;
    const image = reference && await ctx.db.get(reference.assetId);
    if (!reference || reference.processingState !== 'ready' || !reference.mimeType.startsWith('image/') || !image || image.assetClass === 'VID' || image.projectId !== project._id || image.status === 'archived') return false;
  }
  return true;
}

export const heroPickContext = internalQuery({
  args: { versionId: v.id('assetVersions') },
  handler: async (ctx, args) => {
    const jobs = await ctx.db.query('syncOutbox').withIndex('by_version', q => q.eq('versionId', args.versionId)).collect();
    const job = jobs.filter(item => item.state === 'synced' && item.targetArtifactId).sort((a, b) => b.updatedAt - a.updatedAt)[0];
    if (!job) return null;
    const connection = await ctx.db.get(job.connectionId);
    if (!connection || connection.replacedByConnectionId) return null;
    return { runId: connection.targetRunId, assetId: job.assetId, versionId: job.versionId, consentGeneration: job.consentGeneration };
  },
});

export const scheduleHeroForCurrentPick = internalMutation({
  args: { assetId: v.id('videos'), versionId: v.id('assetVersions') },
  handler: async (ctx, args) => {
    const asset = await ctx.db.get(args.assetId);
    if (!asset || asset.currentVersionId !== args.versionId) return;
    await ctx.scheduler.runAfter(0, internal.destinationDelivery.heroCurrent, { versionId: args.versionId });
  },
});

export const claimItem = internalMutation({
  args: { jobId: v.id('syncOutbox') },
  handler: async (ctx, args): Promise<{ token: string; payloadJson: string } | null> => {
    const job = await ctx.db.get(args.jobId);
    if (!job || (job.state !== 'queued' && job.state !== 'sending') || (job.leaseUntil ?? 0) > Date.now()) return null;
    const batch = await ctx.db.get(job.batchId);
    if (!batch || batch.state !== 'reserved') return null;
    if (!await stillAuthorized(ctx, job)) {
      await ctx.db.patch(job._id, { state: 'disconnected', lastError: 'Source consent no longer authorizes this version', updatedAt: Date.now() });
      return null;
    }
    const token = randomSecret();
    await ctx.db.patch(job._id, { state: 'sending', attemptToken: token, leaseUntil: Date.now() + 30000, attempts: job.attempts + 1, updatedAt: Date.now() });
    await ctx.scheduler.runAfter(31000, internal.destinationDelivery.item, args);
    const contracted = await contractDeletedReferences(ctx, job);
    return { token, payloadJson: contracted.payloadJson };
  },
});

export const finishItem = internalMutation({
  args: { jobId: v.id('syncOutbox'), token: v.string(), ok: v.boolean(), disconnected: v.optional(v.boolean()), error: v.optional(v.string()), targetArtifactId: v.optional(v.string()), targetVersionNumber: v.optional(v.number()) },
  handler: async (ctx, args): Promise<void> => {
    const job = await ctx.db.get(args.jobId);
    if (!job || job.attemptToken !== args.token || job.state !== 'sending') return;
    const authorized = await stillAuthorized(ctx, job);
    const state = !authorized || args.disconnected ? 'disconnected' : args.ok ? 'synced' : 'failed';
    await ctx.db.patch(job._id, { state, attemptToken: undefined, leaseUntil: undefined,
      targetArtifactId: args.targetArtifactId, targetVersionNumber: args.targetVersionNumber,
      lastError: !authorized ? 'Source consent changed during delivery' : args.error, updatedAt: Date.now() });
    if (state === 'synced') {
      const version = await ctx.db.get(job.versionId);
      const initial = JSON.parse(job.payloadJson);
      if (version && (version.sourceRevision ?? 0) > (initial.source_revision ?? 0)) await refreshPublishedVersion(ctx, job.versionId);
    }
    const jobs = await ctx.db.query('syncOutbox').withIndex('by_batch', q => q.eq('batchId', job.batchId)).collect();
    if (jobs.every(item => item.state === 'synced')) await ctx.db.patch(job.batchId, { state: 'complete', updatedAt: Date.now() });
  },
});

export const retry = internalMutation({
  args: { batchId: v.string() },
  handler: async (ctx, args): Promise<void> => {
    const id = ctx.db.normalizeId('syncBatches', args.batchId);
    const batch = id && await ctx.db.get(id);
    if (!batch) throw new ConvexError({ code: 'SYNC_BATCH_UNAVAILABLE' });
    await ownedProject(ctx, batch.projectId);
    const jobs = await ctx.db.query('syncOutbox').withIndex('by_batch', q => q.eq('batchId', batch._id)).collect();
    const failed = jobs.filter(job => job.state === 'failed');
    if (!failed.length) return;
    for (const job of failed) await ctx.db.patch(job._id, { state: 'queued', attemptToken: undefined, leaseUntil: undefined, lastError: undefined, updatedAt: Date.now() });
    if (batch.state === 'failed') {
      await ctx.db.patch(batch._id, { state: 'queued', attemptToken: undefined, leaseUntil: undefined, lastError: undefined, updatedAt: Date.now() });
      await ctx.scheduler.runAfter(0, internal.destinationDelivery.reserve, { batchId: batch._id });
    } else for (const job of failed) await ctx.scheduler.runAfter(0, internal.destinationDelivery.item, { jobId: job._id });
  },
});
