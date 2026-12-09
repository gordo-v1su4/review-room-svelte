import { test, expect } from 'bun:test';
import { api, internal } from '../convex/_generated/api';
import { automationUpload, call, cspDigest, seriesFixture } from './series-api-helpers';

async function fixture() {
  const f = await seriesFixture();
  const { assetId } = await automationUpload(f, { assetCode: 'QA_TR100_TRL01' });
  await automationUpload(f, { assetCode: 'QA_TR100_TRL01' });
  const versions = await f.t.run(async ctx => {
    await ctx.db.patch(assetId, { rating: 4, legacyRating: undefined, processingStatus: 'ready' });
    await ctx.db.insert('reviewLinks', { projectId: f.project, token: 'ratings-review', canDownload: false, createdAt: 1 });
    const versions = (await ctx.db.query('assetVersions').withIndex('by_asset', q => q.eq('assetId', assetId)).collect()).sort((a,b) => a.version-b.version);
    for (const version of versions) await ctx.db.patch(version._id, { rating: undefined, processingState: 'ready' });
    return versions;
  });
  return { ...f, assetId, versions };
}

test('review feedback rates an exact take without inheriting stars or changing its siblings or workflow', async () => {
  const f = await fixture();
  const [v1, v2] = f.versions;
  const read = () => f.t.query(internal.personal.versionDetails, { versionId: v1._id });
  expect(await read()).toMatchObject({ rating: 0, source_revision: 0 });
  expect(await f.t.query(internal.personal.versionDetails, { versionId: v2._id })).toMatchObject({ rating: 4 });
  await f.t.mutation(api.reviewPublic.clientSetRating, { token: 'ratings-review', videoId: f.assetId, versionId: v1._id, rating: 5, expectedSourceRevision: 0 });
  expect(await read()).toMatchObject({ rating: 5, source_revision: 1 });
  expect(await f.t.query(internal.personal.versionDetails, { versionId: v2._id })).toMatchObject({ rating: 4 });
  const changes = await f.t.mutation(internal.automation.changes, { keyDigest: cspDigest, projectId: f.project, since: 0 });
  expect(changes.versions.find(v => v.versionId === v1._id)).toMatchObject({ rating: 5, source_revision: 1, excluded: false });
  expect(changes.assets[0].status).toBe('awaiting_review');
  await expect(f.t.mutation(api.reviewPublic.clientSetRating, { token: 'ratings-review', videoId: f.assetId, versionId: v1._id, rating: 1, expectedSourceRevision: 0 })).rejects.toThrow('Rating changed');
});

test('migration pins the old card rating to its original current take and new uploads start unrated', async () => {
  const f = await fixture();
  const [v1, v2] = f.versions;
  await f.t.mutation(internal.personal.setCurrentVersion, { assetId: f.assetId, versionId: v1._id });
  expect(await f.t.query(internal.personal.versionDetails, { versionId: v1._id })).toMatchObject({ rating: 0 });
  expect(await f.t.query(internal.personal.versionDetails, { versionId: v2._id })).toMatchObject({ rating: 4 });
  await f.t.mutation(internal.personal.updateAssetReview, { assetId: f.assetId, versionId: v1._id, rating: 2, expectedSourceRevision: 0 });
  await automationUpload(f, { assetCode: 'QA_TR100_TRL01' });
  const current = (await f.t.query(internal.personal.snapshot, {})).assets.find(a => a._id === f.assetId)!;
  expect(current).toMatchObject({ rating: 0, legacyRating: { rating: 4, versionId: v2._id } });
  expect(await f.t.query(internal.personal.versionDetails, { versionId: current.currentVersionId! })).toMatchObject({ rating: 0 });
  expect(await f.t.query(internal.personal.versionDetails, { versionId: v1._id })).toMatchObject({ rating: 2 });
  await f.t.mutation(internal.personal.migrateVersionRatings, { assetIds: [f.assetId] });
  expect((await f.t.query(internal.personal.snapshot, {})).assets.find(a => a._id === f.assetId)?.legacyRating).toEqual(current.legacyRating);
});

test('shared metadata and rating snapshots advance one version revision, with exclusion independent', async () => {
  const f = await fixture();
  const [v1, v2] = f.versions;
  await f.t.mutation(internal.personal.updateAssetReview, { assetId: f.assetId, versionId: v2._id, rating: 5, expectedSourceRevision: 0 });
  const metadata = { model: 'Model', prompt: 'Night exterior', sourceLabel: 'Take 2', referenceImageVersionIds: [] };
  await f.t.mutation(internal.personal.updateVersionMetadata, { versionId: v2._id, metadata, expectedUpdatedAt: null });
  expect(await f.t.query(internal.personal.versionDetails, { versionId: v2._id })).toMatchObject({ rating: 5, source_revision: 2, metadata });
  const review = await f.t.query(internal.reviewPublic.videosByToken, { token: 'ratings-review', checkedAt: Date.now() });
  expect(review[0]).toMatchObject({ versionId: v2._id, rating: 5, source_revision: 2 });
  await f.t.mutation(internal.automation.setVersionExcluded, { ...call(), versionId: v2._id, excluded: true });
  expect(await f.t.query(internal.personal.versionDetails, { versionId: v2._id })).toMatchObject({ rating: 5, excluded: true });
  expect(await f.t.query(internal.personal.versionDetails, { versionId: v1._id })).toMatchObject({ rating: 0, excluded: false });
  for (const rating of [-1, 6, 1.5]) await expect(f.t.mutation(internal.personal.updateAssetReview, { assetId: f.assetId, versionId: v1._id, rating })).rejects.toThrow('Invalid rating');
});

test('a captured version edit cannot float to a new current take or a different asset', async () => {
  const f = await fixture();
  const [v1, v2] = f.versions;
  await f.t.mutation(internal.personal.setCurrentVersion, { assetId: f.assetId, versionId: v1._id });
  await f.t.mutation(api.reviewPublic.clientSetRating, { token: 'ratings-review', videoId: f.assetId, versionId: v2._id, rating: 3, expectedSourceRevision: 0 });
  const current = await f.t.query(internal.reviewPublic.videosByToken, { token: 'ratings-review', checkedAt: Date.now() });
  expect(current[0]).toMatchObject({ versionId: v1._id, rating: 0 });
  expect(await f.t.query(internal.personal.versionDetails, { versionId: v2._id })).toMatchObject({ rating: 3 });
  const other = await automationUpload(f, { assetCode: 'QA_TR100_TRL02' });
  await expect(f.t.mutation(internal.personal.updateAssetReview, { assetId: other.assetId, versionId: v2._id, rating: 5 })).rejects.toThrow('Version unavailable');
  expect(await f.t.query(internal.personal.versionDetails, { versionId: v2._id })).toMatchObject({ rating: 3 });
});

test('filing and copying existing takes preserve their exact ratings and legacy recovery records', async () => {
  const f = await fixture();
  const stray = await automationUpload(f, { assetCode: 'QA_TR100_TRL02' });
  const before = await f.t.query(internal.personal.snapshot, {});
  const strayVersion = before.versions.find(v => v.assetId === stray.assetId)!;
  await f.t.run(async ctx => {
    await ctx.db.patch(stray.assetId, { misfiled: true, rating: 2 });
    await ctx.db.patch(strayVersion._id, { rating: undefined });
  });
  const filed = await f.t.mutation(internal.personal.fileMisfiledAsTake, { assetId: stray.assetId, shotId: f.assetId });
  expect(filed.legacyRating).toMatchObject({ rating: 2, versionId: strayVersion._id });
  expect(await f.t.query(internal.personal.versionDetails, { versionId: f.versions[1]._id })).toMatchObject({ rating: 4 });
  expect(await f.t.query(internal.personal.versionDetails, { versionId: strayVersion._id })).toMatchObject({ rating: 2 });
  const folder = await f.t.mutation(internal.personal.createFolder, { projectId: f.project, title: 'Copies' });
  const result = await f.t.mutation(internal.personal.copyAssets, { projectId: f.project, folderId: folder, sources: [{ assetId: f.assetId, versionId: f.versions[1]._id }] });
  const snapshot = await f.t.query(internal.personal.snapshot, {});
  const copy = snapshot.assets.find(a => a._id === result.assetIds[0])!;
  expect(copy.rating).toBe(4);
  expect(await f.t.query(internal.personal.versionDetails, { versionId: copy.currentVersionId! })).toMatchObject({ rating: 4 });
});
