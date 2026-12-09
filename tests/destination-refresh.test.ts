import { test, expect, jest, beforeEach, afterEach } from 'bun:test';
import { convexTest } from 'convex-test';
import schema from '../convex/schema';
import { internal } from '../convex/_generated/api';
const modules = Object.fromEntries([...new Bun.Glob('**/*.{ts,js}').scanSync({ cwd: 'convex' })].map(file => [`../convex/${file}`, () => import(`../convex/${file}`)]));
beforeEach(() => jest.useFakeTimers());
afterEach(() => { jest.clearAllTimers(); jest.useRealTimers(); });
async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async ctx => {
    const user = await ctx.db.insert('users', { email: 'owner@review-room.invalid' });
    const owner = await ctx.db.insert('appUsers', { authUserId: user, name: 'Owner', role: 'admin' });
    const project = await ctx.db.insert('projects', { title: 'Refresh', slug: 'refresh', createdBy: owner, createdAt: 1, updatedAt: 1, downloadEnabledByDefault: false });
    const asset = await ctx.db.insert('videos', { projectId: project, title: 'Clip', originalFilename: 'clip.mp4', storageKey: 'private/video', mimeType: 'video/mp4', status: 'awaiting_review', viewed: false, rating: 0, isSelect: false, commentCount: 0, tags: [], downloadEnabled: false, order: 0, uploadedBy: owner, uploadedAt: 1, updatedAt: 1 });
    const version = await ctx.db.insert('assetVersions', { assetId: asset, version: 1, originalKey: 'private/video', mimeType: 'video/mp4', sizeBytes: 100, processingState: 'ready', createdAt: 1, metadataUpdatedAt: 10, creativeMetadata: { sourceLabel: '', model: 'Source model', prompt: 'Fill empty', referenceImageVersionIds: [] } });
    await ctx.db.patch(asset, { currentVersionId: version });
    return { project, asset, version };
  });
  const connectionId = await t.mutation(internal.destinationSync.saveConnection, { destinationKey: 'trailer-feed', projectId: ids.project, targetRunId: 'target' });
  await t.mutation(internal.destinationSync.confirm, { connectionId, confirmationId: 'initial', versions: [{ versionId: ids.version, expectedMetadataUpdatedAt: 10 }] });
  const batch = await t.query(internal.destinationSync.snapshot, { projectId: ids.project });
  const claim = await t.mutation(internal.destinationSync.claimBatch, { batchId: batch.batches[0]._id });
  await t.mutation(internal.destinationSync.finishReservation, { batchId: batch.batches[0]._id, token: claim!.token, ok: true });
  const job = batch.items[0];
  const delivery = await t.mutation(internal.destinationSync.claimItem, { jobId: job.id });
  await t.mutation(internal.destinationSync.finishItem, { jobId: job.id, token: delivery!.token, ok: true, targetArtifactId: 'artifact', targetVersionNumber: 1 });
  return { t, ...ids, job, rootPayload: JSON.parse(delivery!.payloadJson) };
}

test('rating edits automatically deliver exact-version canonical snapshots and never publish private takes', async () => {
  const { t, project, asset, version, job, rootPayload } = await fixture();
  await t.mutation(internal.personal.updateAssetReview, { assetId: asset, versionId: version, rating: 5, expectedSourceRevision: 0 });
  const updates = await t.query(internal.destinationRefresh.snapshot, { projectId: project });
  expect(updates).toHaveLength(1);
  const claim = await t.mutation(internal.destinationRefresh.claim, { refreshId: updates[0].id });
  const payload = JSON.parse(claim!.payloadJson);
  expect(payload).toMatchObject({ intent: 'refresh-source', rating: 5, source_revision: 1, source_version_id: version, consent_generation: 1, poster_url: null });
  expect(payload.media_url).toBe(rootPayload.media_url);
  const privateTake = await t.run(ctx => ctx.db.insert('assetVersions', { assetId: asset, version: 2, originalKey: 'private/new-take', mimeType: 'video/mp4', sizeBytes: 100, processingState: 'ready', createdAt: 2 }));
  await t.mutation(internal.personal.updateAssetReview, { assetId: asset, versionId: privateTake, rating: 5, expectedSourceRevision: 0 });
  expect(await t.query(internal.destinationRefresh.snapshot, { projectId: project })).toHaveLength(1);
  expect((await t.query(internal.destinationSync.snapshot, { projectId: project })).items.map(item => item.id)).toEqual([job.id]);
});

test('shared field clears are automatically snapshotted without changing private metadata or publication identity', async () => {
  const { t, project, version, rootPayload } = await fixture();
  await t.mutation(internal.personal.updateVersionMetadata, { versionId: version, expectedUpdatedAt: 10, metadata: { model: '', prompt: '', sourceLabel: '', notes: '', releasePlatforms: [], customFields: [], referenceImageVersionIds: [] } });
  const updates = await t.query(internal.destinationRefresh.snapshot, { projectId: project });
  expect(updates).toHaveLength(1);
  const claim = await t.mutation(internal.destinationRefresh.claim, { refreshId: updates[0].id });
  expect(JSON.parse(claim!.payloadJson)).toMatchObject({ intent: 'refresh-source', source_revision: 1, rating: 0, metadata: { model: '', prompt: '', sourceLabel: '', notes: '', releasePlatforms: [], customFields: [] }, media_url: rootPayload.media_url, references: [] });
});

test('initial delivery snapshots exact-version feedback and catches up edits made while publication is queued', async () => {
  const { t, project, asset, job } = await fixture();
  const version = await t.run(ctx => ctx.db.insert('assetVersions', { assetId: asset, version: 2, originalKey: 'private/queued', mimeType: 'video/mp4', sizeBytes: 100, processingState: 'ready', createdAt: 2, rating: 3, sourceRevision: 2 }));
  const batch = await t.mutation(internal.destinationSync.confirm, { connectionId: job.connectionId, confirmationId: 'queued-feedback', versions: [{ versionId: version, expectedMetadataUpdatedAt: null }] });
  await t.mutation(internal.personal.updateAssetReview, { assetId: asset, versionId: version, rating: 5, expectedSourceRevision: 2 });
  expect(await t.query(internal.destinationRefresh.snapshot, { projectId: project })).toHaveLength(0);
  const reservation = await t.mutation(internal.destinationSync.claimBatch, batch);
  await t.mutation(internal.destinationSync.finishReservation, { ...batch, token: reservation!.token, ok: true });
  const queued = (await t.query(internal.destinationSync.snapshot, { projectId: project })).items.find(item => item.versionId === version)!;
  const claim = await t.mutation(internal.destinationSync.claimItem, { jobId: queued.id });
  expect(JSON.parse(claim!.payloadJson)).toMatchObject({ rating: 3, source_revision: 2 });
  await t.mutation(internal.destinationSync.finishItem, { jobId: queued.id, token: claim!.token, ok: true, targetArtifactId: 'artifact-2', targetVersionNumber: 2 });
  const refreshes = await t.query(internal.destinationRefresh.snapshot, { projectId: project });
  expect(refreshes).toHaveLength(1);
  const update = await t.mutation(internal.destinationRefresh.claim, { refreshId: refreshes[0].id });
  expect(JSON.parse(update!.payloadJson)).toMatchObject({ rating: 5, source_revision: 3, source_version_id: version });
});

test('excluding a published take immediately denies media and queues withdrawal; restore alone cannot republish', async () => {
  const { t, project, asset, version, job, rootPayload } = await fixture();
  await t.mutation(internal.personal.setVersionExcluded, { versionId: version, excluded: true });
  expect(await t.query(internal.publicationGrants.resolve, { slug: new URL(rootPayload.media_url).pathname.split('/')[3], versionId: version, variant: 'original' })).toBeNull();
  const operations = await t.query(internal.destinationUnsync.snapshot, { projectId: project });
  expect(operations).toHaveLength(1);
  expect((await t.query(internal.destinationSync.snapshot, { projectId: project })).items[0]).toMatchObject({ state: 'disconnected', canSyncAgain: false });
  await t.mutation(internal.personal.setVersionExcluded, { versionId: version, excluded: false });
  await t.mutation(internal.personal.updateAssetReview, { assetId: asset, versionId: version, rating: 5 });
  expect(await t.query(internal.destinationRefresh.snapshot, { projectId: project })).toHaveLength(0);
  const withdrawal = await t.mutation(internal.destinationUnsync.claim, { unsyncId: operations[0].id });
  await t.mutation(internal.destinationUnsync.finish, { unsyncId: operations[0].id, token: withdrawal!.token, ok: true });
  expect((await t.query(internal.destinationSync.snapshot, { projectId: project })).items[0].canSyncAgain).toBe(true);
  const resync = await t.mutation(internal.destinationSync.syncAgain, { connectionId: job.connectionId, confirmationId: 'restore-explicit', versionId: version, expectedGeneration: 1, expectedMetadataUpdatedAt: 10 });
  const reservation = await t.mutation(internal.destinationSync.claimBatch, resync);
  expect(JSON.parse(reservation!.reactivationJson!)[0]).toMatchObject({ intent: 'sync-again', expected_generation: 1, consent_generation: 2 });
  expect((await t.query(internal.destinationSync.workspace, { projectId: project })).versions.find(item => item.versionId === version)?.ready).toBe(true);
});

test('excluded takes are ineligible before consent and during queued publication', async () => {
  const { t, project, asset, job } = await fixture();
  const version = await t.run(ctx => ctx.db.insert('assetVersions', { assetId: asset, version: 2, originalKey: 'private/excluded', mimeType: 'video/mp4', sizeBytes: 100, processingState: 'ready', createdAt: 2, excluded: true }));
  expect((await t.query(internal.destinationSync.workspace, { projectId: project })).versions.find(item => item.versionId === version)).toMatchObject({ excluded: true, ready: false });
  await expect(t.mutation(internal.destinationSync.confirm, { connectionId: job.connectionId, confirmationId: 'excluded-consent', versions: [{ versionId: version, expectedMetadataUpdatedAt: null }] })).rejects.toThrow();
  await t.mutation(internal.personal.setVersionExcluded, { versionId: version, excluded: false });
  const batch = await t.mutation(internal.destinationSync.confirm, { connectionId: job.connectionId, confirmationId: 'before-exclude', versions: [{ versionId: version, expectedMetadataUpdatedAt: null }] });
  const old = await t.mutation(internal.destinationSync.claimBatch, batch);
  await t.mutation(internal.personal.setVersionExcluded, { versionId: version, excluded: true });
  await t.mutation(internal.destinationSync.finishReservation, { ...batch, token: old!.token, ok: true });
  const pending = (await t.query(internal.destinationSync.snapshot, { projectId: project })).items.find(item => item.versionId === version)!;
  expect(await t.mutation(internal.destinationSync.claimItem, { jobId: pending.id })).toBeNull();
  expect(await t.query(internal.destinationUnsync.snapshot, { projectId: project })).toHaveLength(1);
});

test('bounded rating migration backfills existing publications once without requiring a star change', async () => {
  const { t, project, asset, version } = await fixture();
  await t.run(ctx => ctx.db.patch(asset, { rating: 4 }));
  await t.mutation(internal.personal.migrateVersionRatings, { assetIds: [asset] });
  await t.mutation(internal.personal.migrateVersionRatings, { assetIds: [asset] });
  const updates = await t.query(internal.destinationRefresh.snapshot, { projectId: project });
  expect(updates).toHaveLength(1);
  const claim = await t.mutation(internal.destinationRefresh.claim, { refreshId: updates[0].id });
  expect(JSON.parse(claim!.payloadJson)).toMatchObject({ rating: 4, source_revision: 0, source_version_id: version });
});

test('a scoped source-app exclusion withdraws existing publication without an interactive owner lookup', async () => {
  const { t, project, version, rootPayload } = await fixture();
  const keyDigest = 'c'.repeat(64);
  await t.mutation(internal.automation.issue, { name: 'Source app fixture', keyDigest, projectId: project, actions: ['media:upload'] });
  const userId = await t.run(async ctx => {
    const user = await ctx.db.query('users').withIndex('email', q => q.eq('email', 'owner@review-room.invalid')).unique();
    await ctx.db.patch(user!._id, { email: 'no-interactive-owner@fixture.invalid' });
    return user!._id;
  });
  await t.mutation(internal.automation.setVersionExcluded, { keyDigest, requestKey: 'source-exclusion', bodyDigest: 'd'.repeat(64), versionId: version, excluded: true });
  expect(await t.query(internal.publicationGrants.resolve, { slug: new URL(rootPayload.media_url).pathname.split('/')[3], versionId: version, variant: 'original' })).toBeNull();
  await t.run(ctx => ctx.db.patch(userId, { email: 'owner@review-room.invalid' }));
  expect(await t.query(internal.destinationUnsync.snapshot, { projectId: project })).toHaveLength(1);
});

test('root delivery publishes exact managed-folder originals without changing structural locks or creating copies', async () => {
  const { t, project, asset, job } = await fixture();
  const version = await t.run(async ctx => {
    const source = await ctx.db.get(asset);
    const credential = await ctx.db.insert('automationCredentials', { name: 'Managed source', keyDigest: 'a'.repeat(64), createdBy: source!.uploadedBy, projectId: project, actions: ['media:upload'], createdAt: 1 });
    const folder = await ctx.db.insert('projectFolders', { projectId: project, title: 'Managed source', order: 1, createdBy: source!.uploadedBy, ownerApp: 'creative-studio-pro', ownerCredentialId: credential, createdAt: 1, updatedAt: 1 });
    await ctx.db.patch(asset, { folderId: folder });
    return ctx.db.insert('assetVersions', { assetId: asset, version: 2, originalKey: 'canonical/managed-original', mimeType: 'video/mp4', sizeBytes: 100, processingState: 'ready', createdAt: 2 });
  });
  const before = await t.query(internal.personal.snapshot, {});
  const batch = await t.mutation(internal.destinationSync.confirm, { connectionId: job.connectionId, confirmationId: 'managed-original', versions: [{ versionId: version, expectedMetadataUpdatedAt: null }] });
  const reservation = await t.mutation(internal.destinationSync.claimBatch, batch);
  await t.mutation(internal.destinationSync.finishReservation, { ...batch, token: reservation!.token, ok: true });
  const publication = (await t.query(internal.destinationSync.snapshot, { projectId: project })).items.find(item => item.versionId === version)!;
  const delivery = await t.mutation(internal.destinationSync.claimItem, { jobId: publication.id });
  const payload = JSON.parse(delivery!.payloadJson);
  expect(payload).toMatchObject({ source_asset_id: asset, source_version_id: version });
  expect((await t.query(internal.publicationGrants.resolve, { slug: new URL(payload.media_url).pathname.split('/')[3], versionId: version, variant: 'original' }))?.key).toBe('canonical/managed-original');
  const after = await t.query(internal.personal.snapshot, {});
  expect(after.folders).toEqual(before.folders);
  expect(after.assets).toEqual(before.assets);
  expect(after.versions).toEqual(before.versions);
});

test('the delivery adapter sends a canonical snapshot and cannot deliver a saved refresh after removal', async () => {
  const { t, project, asset, version, job } = await fixture();
  await t.mutation(internal.personal.updateAssetReview, { assetId: asset, versionId: version, rating: 4 });
  const [update] = await t.query(internal.destinationRefresh.snapshot, { projectId: project });
  const originalFetch = globalThis.fetch, originalKey = process.env.TRAILER_FEED_REVIEW_INGEST_KEY;
  const received: Record<string, unknown>[] = [];
  process.env.TRAILER_FEED_REVIEW_INGEST_KEY = 'fixture-only';
  globalThis.fetch = (async (url, options) => {
    expect(String(url)).toBe('https://media.v1su4.dev/trailer-feed/external/review/metadata-refreshes');
    const payload = JSON.parse(String(options?.body)); received.push(payload);
    return Response.json({ operation_id: payload.operation_id, source_asset_id: payload.source_asset_id, source_version_id: payload.source_version_id, consent_generation: payload.consent_generation, artifact_id: 'artifact', version_number: 1 });
  }) as typeof fetch;
  try {
    await t.action(internal.destinationDelivery.refreshMetadata, { refreshId: update.id });
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({ intent: 'refresh-source', rating: 4, source_revision: 1, source_asset_id: asset, source_version_id: version, poster_url: null });
    expect((await t.query(internal.destinationRefresh.snapshot, { projectId: project }))[0].state).toBe('complete');
    await t.mutation(internal.personal.updateAssetReview, { assetId: asset, versionId: version, rating: 5 });
    const pending = (await t.query(internal.destinationRefresh.snapshot, { projectId: project }))[1];
    await t.mutation(internal.destinationUnsync.confirm, { jobId: job.id, expectedGeneration: 1 });
    await t.action(internal.destinationDelivery.refreshMetadata, { refreshId: pending.id });
    expect(received).toHaveLength(1);
    expect((await t.query(internal.destinationRefresh.snapshot, { projectId: project }))[1].state).toBe('disconnected');
  } finally { globalThis.fetch = originalFetch; if (originalKey === undefined) delete process.env.TRAILER_FEED_REVIEW_INGEST_KEY; else process.env.TRAILER_FEED_REVIEW_INGEST_KEY = originalKey; }
});
test('owner Refresh freezes revision and retries the same operation without rotating published media', async () => {
  const { t, project, version, job, rootPayload } = await fixture();
  const consent = { jobId: job.id, operationId: 'refresh-1', expectedGeneration: 1, expectedMetadataUpdatedAt: 10 };
  const operation = await t.mutation(internal.destinationRefresh.confirm, consent);
  await t.mutation(internal.personal.updateVersionMetadata, { versionId: version, expectedUpdatedAt: 10, metadata: { sourceLabel: '', model: 'Later edit', prompt: 'Later', referenceImageVersionIds: [] } });
  expect(await t.mutation(internal.destinationRefresh.confirm, consent)).toEqual(operation);
  const claim = await t.mutation(internal.destinationRefresh.claim, { refreshId: operation.refreshId });
  const payload = JSON.parse(claim!.payloadJson);
  expect(payload.metadata.prompt).toBe('Fill empty');
  expect(payload.media_url).toBe(rootPayload.media_url);
  expect(payload.source_created_at).toBe(rootPayload.source_created_at);
  expect(payload.consent_generation).toBe(1);
  await t.mutation(internal.destinationRefresh.finish, { refreshId: operation.refreshId, token: claim!.token, ok: false });
  const snapshot = await t.query(internal.destinationRefresh.snapshot, { projectId: project });
  expect(snapshot[0].state).toBe('failed');
  expect(JSON.stringify(snapshot)).not.toContain('/api/destination-media/');
  await t.mutation(internal.destinationRefresh.retry, { refreshId: operation.refreshId });
  const retry = await t.mutation(internal.destinationRefresh.claim, { refreshId: operation.refreshId });
  expect(retry!.payloadJson).toBe(claim!.payloadJson);
});

test('explicit image Refresh grants only exact ready images and revokes auxiliary access with the root', async () => {
  const { t, project, asset, version, job, rootPayload } = await fixture();
  const image = await t.run(async ctx => {
    const source = await ctx.db.get(asset);
    const imageAsset = await ctx.db.insert('videos', { ...Object.fromEntries(Object.entries(source!).filter(([key]) => !['_id', '_creationTime', 'currentVersionId'].includes(key))) as Omit<NonNullable<typeof source>, '_id' | '_creationTime'>, title: 'Image', assetClass: 'IMG', mimeType: 'image/png' });
    return ctx.db.insert('assetVersions', { assetId: imageAsset, version: 1, originalKey: 'private/image.png', mimeType: 'image/png', sizeBytes: 10, processingState: 'ready', createdAt: 1 });
  });
  await t.mutation(internal.personal.updateVersionMetadata, { versionId: version, expectedUpdatedAt: 10, metadata: { sourceLabel: '', model: 'Source model', prompt: 'Fill empty', gridImageVersionId: image, referenceImageVersionIds: [] } });
  const revision = (await t.query(internal.destinationSync.workspace, { projectId: project })).versions.find(v => v.versionId === version)!.expectedMetadataUpdatedAt;
  const operation = await t.mutation(internal.destinationRefresh.confirm, { jobId: job.id, operationId: 'image-refresh', expectedGeneration: 1, expectedMetadataUpdatedAt: revision });
  const claim = await t.mutation(internal.destinationRefresh.claim, { refreshId: operation.refreshId });
  const payload = JSON.parse(claim!.payloadJson);
  expect(payload.media_url).toBe(rootPayload.media_url);
  const slug = new URL(payload.grid.media_url).pathname.split('/')[3];
  const rootSlug = new URL(rootPayload.media_url).pathname.split('/')[3];
  expect(slug).not.toBe(rootSlug);
  expect((await t.query(internal.publicationGrants.resolve, { slug, versionId: image, variant: 'original' }))?.key).toBe('private/image.png');
  expect(await t.query(internal.publicationGrants.resolve, { slug, versionId: version, variant: 'original' })).toBeNull();
  expect(await t.query(internal.publicationGrants.resolve, { slug: rootSlug, versionId: image, variant: 'original' })).toBeNull();
  const grant = await t.run(ctx => ctx.db.query('publicationGrants').withIndex('by_slug', q => q.eq('slug', rootSlug)).unique());
  await t.mutation(internal.publicationGrants.revoke, { grantId: grant!._id, expectedGeneration: 1 });
  expect(await t.query(internal.publicationGrants.resolve, { slug, versionId: image, variant: 'original' })).toBeNull();
  await t.mutation(internal.destinationRefresh.finish, { refreshId: operation.refreshId, token: claim!.token, ok: true });
  expect((await t.query(internal.destinationRefresh.snapshot, { projectId: grant!.projectId })).find(item => item.id === operation.refreshId)?.state).toBe('disconnected');
});

test('new reference images stay private until explicit canonical Refresh consent advances the revision', async () => {
  const { t, project, asset, version, job, rootPayload } = await fixture();
  const image = await t.run(async ctx => {
    const source = await ctx.db.get(asset);
    const imageAsset = await ctx.db.insert('videos', { ...Object.fromEntries(Object.entries(source!).filter(([key]) => !['_id', '_creationTime', 'currentVersionId'].includes(key))) as Omit<NonNullable<typeof source>, '_id' | '_creationTime'>, title: 'Private image', assetClass: 'IMG', mimeType: 'image/png' });
    return ctx.db.insert('assetVersions', { assetId: imageAsset, version: 1, originalKey: 'private/reference', mimeType: 'image/png', sizeBytes: 10, processingState: 'ready', createdAt: 1 });
  });
  await t.mutation(internal.personal.updateVersionMetadata, { versionId: version, expectedUpdatedAt: 10, metadata: { model: 'New model', prompt: '', sourceLabel: '', gridImageVersionId: image, referenceImageVersionIds: [image] } });
  const updates = await t.query(internal.destinationRefresh.snapshot, { projectId: project });
  const automatic = await t.mutation(internal.destinationRefresh.claim, { refreshId: updates[0].id });
  expect(JSON.parse(automatic!.payloadJson)).toMatchObject({ source_revision: 1, references: [] });
  expect(JSON.parse(automatic!.payloadJson).grid).toBeUndefined();
  expect(await t.query(internal.publicationGrants.resolve, { slug: new URL(rootPayload.media_url).pathname.split('/')[3], versionId: image, variant: 'original' })).toBeNull();
  const revision = (await t.query(internal.destinationSync.workspace, { projectId: project })).versions.find(item => item.versionId === version)!.expectedMetadataUpdatedAt;
  const consent = { jobId: job.id, operationId: 'canonical-image-consent', intent: 'refresh-source' as const, expectedGeneration: 1, expectedMetadataUpdatedAt: revision };
  const explicit = await t.mutation(internal.destinationRefresh.confirm, consent);
  expect(await t.mutation(internal.destinationRefresh.confirm, consent)).toEqual(explicit);
  const claim = await t.mutation(internal.destinationRefresh.claim, { refreshId: explicit.refreshId });
  const payload = JSON.parse(claim!.payloadJson);
  expect(payload).toMatchObject({ intent: 'refresh-source', source_revision: 2, metadata: { model: 'New model' }, grid: { source_version_id: image }, references: [{ source_version_id: image }] });
  expect((await t.query(internal.publicationGrants.resolve, { slug: new URL(payload.grid.media_url).pathname.split('/')[3], versionId: image, variant: 'original' }))?.key).toBe('private/reference');
});

test('owner Unsync immediately denies publication and durably confirms suppression without changing source metadata', async () => {
  const { t, project, version, job, rootPayload } = await fixture();
  const before = (await t.query(internal.destinationSync.workspace, { projectId: project })).versions;
  const operation = await t.mutation(internal.destinationUnsync.confirm, { jobId: job.id, expectedGeneration: 1 });
  expect(await t.query(internal.publicationGrants.resolve, { slug: new URL(rootPayload.media_url).pathname.split('/')[3], versionId: version, variant: 'original' })).toBeNull();
  expect((await t.query(internal.destinationSync.snapshot, { projectId: project })).items[0].canSyncAgain).toBe(false);
  const claim = await t.mutation(internal.destinationUnsync.claim, { unsyncId: operation.unsyncId });
  await t.mutation(internal.destinationUnsync.finish, { unsyncId: operation.unsyncId, token: claim!.token, ok: false, error: 'Target offline' });
  expect((await t.query(internal.destinationUnsync.snapshot, { projectId: project }))[0].state).toBe('queued');
  jest.advanceTimersByTime(30000);
  const retry = await t.mutation(internal.destinationUnsync.claim, { unsyncId: operation.unsyncId });
  expect(retry!.payload).toEqual(claim!.payload);
  await t.mutation(internal.destinationUnsync.finish, { unsyncId: operation.unsyncId, token: retry!.token, ok: true });
  expect((await t.query(internal.destinationSync.snapshot, { projectId: project })).items[0].canSyncAgain).toBe(true);
  expect((await t.query(internal.destinationSync.workspace, { projectId: project })).versions).toEqual(before);
});

test('Unsync during queued reservation fences the old acknowledgement and leaves other selections deliverable', async () => {
  const { t, project, asset, job } = await fixture();
  const pending = await t.run(async ctx => {
    const ids = [];
    for (const version of [2, 3]) ids.push(await ctx.db.insert('assetVersions', { assetId: asset, version, originalKey: `private/version-${version}.mp4`, mimeType: 'video/mp4', sizeBytes: 100, processingState: 'ready', createdAt: version }));
    return ids;
  });
  const connectionId = job.connectionId;
  const consent = { connectionId, confirmationId: 'queued-two', versions: pending.map(versionId => ({ versionId, expectedMetadataUpdatedAt: null })) };
  const batch = await t.mutation(internal.destinationSync.confirm, consent);
  const oldClaim = await t.mutation(internal.destinationSync.claimBatch, batch);
  const cancelled = (await t.query(internal.destinationSync.snapshot, { projectId: project })).items.find(item => item.versionId === pending[0])!;
  await t.mutation(internal.destinationUnsync.confirm, { jobId: cancelled.id, expectedGeneration: 1 });
  await t.mutation(internal.destinationSync.finishReservation, { ...batch, token: oldClaim!.token, ok: true });
  const freshClaim = await t.mutation(internal.destinationSync.claimBatch, batch);
  const reservation = JSON.parse(freshClaim!.reservationJson);
  expect(reservation.versions.map((item: { source_version_id: string }) => item.source_version_id)).toEqual([pending[1]]);
  expect(reservation.batch_id).not.toBe('queued-two');
  expect(await t.mutation(internal.destinationSync.confirm, consent)).toEqual(batch);
  await t.mutation(internal.destinationSync.finishReservation, { ...batch, token: freshClaim!.token, ok: true });
  const remaining = (await t.query(internal.destinationSync.snapshot, { projectId: project })).items.find(item => item.versionId === pending[1])!;
  expect(await t.mutation(internal.destinationSync.claimItem, { jobId: remaining.id })).not.toBeNull();
  expect(await t.mutation(internal.destinationSync.claimItem, { jobId: cancelled.id })).toBeNull();
});



