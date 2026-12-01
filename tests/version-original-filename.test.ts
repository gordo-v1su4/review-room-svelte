import { test, expect } from 'bun:test';
import { internal } from '../convex/_generated/api';
import type { Id } from '../convex/_generated/dataModel';
import { automationError } from '../src/lib/server/automation-http';
import { automationUpload, call, completeProcessing, cspDigest, seriesFixture } from './series-api-helpers';

type F = Awaited<ReturnType<typeof seriesFixture>>;
const versionsOf = (f: F, assetId: Id<'videos'>) =>
  f.t.run(async ctx => (await ctx.db.query('assetVersions').withIndex('by_asset', q => q.eq('assetId', assetId)).collect()).sort((a, b) => a.version - b.version));
const feedNames = async (f: F) => Object.fromEntries((await f.t.mutation(internal.automation.changes, { keyDigest: cspDigest, projectId: f.project, since: 0 }))
  .versions.map(version => [version.version, version.originalFilename]));
const statusOf = async (promise: Promise<unknown>) => automationError(await promise.then(() => new Error('no error'), cause => cause)).status;

/** A shot whose first take predates per-version names (only the asset carries one), then a new hf_ take. */
async function shot() {
  const f = await seriesFixture();
  const { assetId } = await automationUpload(f, { folderId: f.scene, assetCode: 'BLR_EP101_PAR_0020', name: 'first-take.mp4' });
  const [legacy] = await versionsOf(f, assetId);
  await f.t.run(ctx => ctx.db.patch(legacy._id, { originalFilename: undefined }));
  await automationUpload(f, { folderId: f.scene, assetCode: 'BLR_EP101_PAR_0020', name: 'hf_0a1b2c3d_take.mp4' });
  await completeProcessing(f, assetId);
  const [v1, v2] = await versionsOf(f, assetId);
  return { ...f, assetId, v1, v2 };
}

test('a new version keeps its own upload name while an older version keeps the name it showed', async () => {
  const f = await shot();
  expect(f.v1.originalFilename).toBe('first-take.mp4');
  expect(f.v2.originalFilename).toBe('hf_0a1b2c3d_take.mp4');
  expect((await f.t.run(ctx => ctx.db.get(f.assetId)))?.originalFilename).toBe('hf_0a1b2c3d_take.mp4');
  expect(await feedNames(f)).toEqual({ 1: 'first-take.mp4', 2: 'hf_0a1b2c3d_take.mp4' });
});

test('a version stored before per-version names reads the asset name', async () => {
  const f = await seriesFixture();
  const { assetId } = await automationUpload(f, { folderId: f.scene, assetCode: 'BLR_EP101_PAR_0030', name: 'legacy.mp4' });
  const [legacy] = await versionsOf(f, assetId);
  await f.t.run(ctx => ctx.db.patch(legacy._id, { originalFilename: undefined }));
  expect(await feedNames(f)).toEqual({ 1: 'legacy.mp4' });
  const read = await f.t.mutation(internal.automation.versionMetadata, { keyDigest: cspDigest, versionId: legacy._id });
  expect(read.originalFilename).toBe('legacy.mp4');
});

test('the setter changes one version name and nothing else, and is recorded in the credential audit', async () => {
  const f = await shot();
  const assetBefore = await f.t.run(ctx => ctx.db.get(f.assetId));
  const result = await f.t.mutation(internal.automation.setVersionOriginalFilename, { ...call(), versionId: f.v1._id, originalFilename: 'hf_99aa_first.mp4' });
  expect(result).toEqual({ versionId: f.v1._id, assetId: f.assetId, originalFilename: 'hf_99aa_first.mp4' });
  const [v1, v2] = await versionsOf(f, f.assetId);
  expect(v1.originalFilename).toBe('hf_99aa_first.mp4');
  expect(v2).toEqual(f.v2);
  const { originalKey, mimeType, sizeBytes, creativeMetadata, excluded, version } = f.v1;
  expect(v1).toMatchObject({ originalKey, mimeType, sizeBytes, version, ...(creativeMetadata ? { creativeMetadata } : {}), ...(excluded ? { excluded } : {}) });
  // v1 is not current, so the asset's own name, pick and review state are untouched.
  const assetAfter = await f.t.run(ctx => ctx.db.get(f.assetId));
  expect({ ...assetAfter, versionsUpdatedAt: undefined }).toEqual({ ...assetBefore!, versionsUpdatedAt: undefined });
  expect(assetAfter!.versionsUpdatedAt!).toBeGreaterThan(assetBefore!.versionsUpdatedAt ?? 0);
  const credential = await f.t.run(ctx => ctx.db.query('automationCredentials').first());
  const audit = await f.t.run(ctx => ctx.db.query('automationAudit').withIndex('by_credential', q => q.eq('credentialId', credential!._id)).collect());
  expect(audit.at(-1)).toMatchObject({ action: 'media:version-original-filename', outcome: 'succeeded' });
});

test('renaming the current version mirrors it on the asset; older takes keep their names', async () => {
  const f = await shot();
  await f.t.run(ctx => ctx.db.patch(f.v1._id, { originalFilename: undefined }));
  await f.t.mutation(internal.automation.setVersionOriginalFilename, { ...call(), versionId: f.v2._id, originalFilename: 'hf_77bb_take.mp4' });
  expect((await f.t.run(ctx => ctx.db.get(f.assetId)))?.originalFilename).toBe('hf_77bb_take.mp4');
  expect(await feedNames(f)).toEqual({ 1: 'hf_0a1b2c3d_take.mp4', 2: 'hf_77bb_take.mp4' });
});

test('picking another take moves the asset name to that take', async () => {
  const f = await shot();
  await f.t.mutation(internal.automation.setCurrentVersion, { ...call(), assetId: f.assetId, versionId: f.v1._id });
  expect((await f.t.run(ctx => ctx.db.get(f.assetId)))?.originalFilename).toBe('first-take.mp4');
  expect(await feedNames(f)).toEqual({ 1: 'first-take.mp4', 2: 'hf_0a1b2c3d_take.mp4' });
});

test('the setter is idempotent, reports the version in the changes feed, and rejects bad names and other projects', async () => {
  const f = await shot();
  const { cursor } = await f.t.mutation(internal.automation.changes, { keyDigest: cspDigest, projectId: f.project, since: 0 });
  const request = { ...call(), versionId: f.v1._id, originalFilename: 'hf_1234_a.mp4' };
  const first = await f.t.mutation(internal.automation.setVersionOriginalFilename, request);
  expect(await f.t.mutation(internal.automation.setVersionOriginalFilename, request)).toEqual(first);
  // The same name again under a new key changes nothing.
  const before = await versionsOf(f, f.assetId);
  await f.t.mutation(internal.automation.setVersionOriginalFilename, { ...call(), versionId: f.v1._id, originalFilename: 'hf_1234_a.mp4' });
  expect(await versionsOf(f, f.assetId)).toEqual(before);
  const changed = await f.t.mutation(internal.automation.changes, { keyDigest: cspDigest, projectId: f.project, since: Number(cursor) });
  expect(changed.versions).toContainEqual(expect.objectContaining({ versionId: f.v1._id, originalFilename: 'hf_1234_a.mp4' }));
  for (const bad of ['', '   ', 'a/b.mp4', 'x'.repeat(241), 'line\nbreak.mp4']) {
    expect(await statusOf(f.t.mutation(internal.automation.setVersionOriginalFilename, { ...call(), versionId: f.v1._id, originalFilename: bad }))).toBe(400);
  }
  const other = await f.t.run(async ctx => {
    const project = await ctx.db.insert('projects', { title: 'Other', slug: 'other', createdBy: f.owner, createdAt: 1, updatedAt: 1, downloadEnabledByDefault: false });
    const asset = await ctx.db.insert('videos', { projectId: project, title: 'Other', originalFilename: 'other.mp4', storageKey: 'o', mimeType: 'video/mp4', status: 'awaiting_review',
      viewed: false, rating: 0, isSelect: false, commentCount: 0, tags: [], downloadEnabled: false, order: 0, uploadedBy: f.owner, uploadedAt: 1, updatedAt: 1 });
    return await ctx.db.insert('assetVersions', { assetId: asset, version: 1, originalKey: 'o', mimeType: 'video/mp4', sizeBytes: 1, processingState: 'ready', createdAt: 1 });
  });
  expect(await statusOf(f.t.mutation(internal.automation.setVersionOriginalFilename, { ...call(), versionId: other, originalFilename: 'hf_x.mp4' }))).toBe(403);
});

