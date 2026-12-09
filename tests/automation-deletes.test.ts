import { test, expect } from 'bun:test';
import { internal } from '../convex/_generated/api';
import type { Id } from '../convex/_generated/dataModel';
import { automationError } from '../src/lib/server/automation-http';
import { automationUpload, call, completeProcessing, cspDigest, seriesFixture, workspaceUpload } from './series-api-helpers';

type F = Awaited<ReturnType<typeof seriesFixture>>;
const versionsOf = (f: F, assetId: Id<'videos'>) =>
  f.t.run(async ctx => (await ctx.db.query('assetVersions').withIndex('by_asset', q => q.eq('assetId', assetId)).collect()).sort((a, b) => a.version - b.version));
const deletionKeys = (f: F) => f.t.run(async ctx => (await ctx.db.query('storageDeletionJobs').collect()).flatMap(job => job.keys));
const statusOf = async (promise: Promise<unknown>) => automationError(await promise.then(() => new Error('no error'), cause => cause)).status;

/** A ready three-take shot in CSP's locked scene folder; v3 is the pick. */
async function shot() {
  const f = await seriesFixture();
  const { assetId } = await automationUpload(f, { folderId: f.scene, assetCode: 'BLR_EP101_PAR_0020' });
  await automationUpload(f, { folderId: f.scene, assetCode: 'BLR_EP101_PAR_0020' });
  await automationUpload(f, { folderId: f.scene, assetCode: 'BLR_EP101_PAR_0020' });
  await completeProcessing(f, assetId);
  const [v1, v2, v3] = await versionsOf(f, assetId);
  return { ...f, assetId, v1, v2, v3 };
}

test('deleting an asset in an owned locked folder removes it, its takes and notes, and reports it as removed', async () => {
  const f = await shot();
  await f.t.run(ctx => ctx.db.insert('comments', { videoId: f.assetId, projectId: f.project, authorName: 'Mara', authorRole: 'client', body: 'Retired', createdAt: 5 }));
  const before = await f.t.mutation(internal.automation.changes, { keyDigest: cspDigest, projectId: f.project, since: 0 });
  const result = await f.t.mutation(internal.automation.deleteAsset, { ...call(), assetId: f.assetId });
  expect(result).toEqual({ assetId: f.assetId, assetCode: 'BLR_EP101_PAR_0020', deletedVersionIds: [f.v1._id, f.v2._id, f.v3._id] });
  expect(await f.t.run(ctx => ctx.db.get(f.assetId))).toBeNull();
  expect(await versionsOf(f, f.assetId)).toEqual([]);
  expect(await f.t.run(ctx => ctx.db.query('comments').withIndex('by_video', q => q.eq('videoId', f.assetId)).collect())).toEqual([]);
  expect(await deletionKeys(f)).toEqual(expect.arrayContaining([f.v1.originalKey, f.v2.originalKey, f.v3.originalKey]));
  const after = await f.t.mutation(internal.automation.changes, { keyDigest: cspDigest, projectId: f.project, since: Number(before.cursor) });
  expect(after.assets.map(item => item.assetId)).not.toContain(f.assetId);
  expect(after.versions.map(item => item.assetId)).not.toContain(f.assetId);
  expect(after.removedAssets).toEqual([expect.objectContaining({ assetId: f.assetId, folderId: f.scene, mergedIntoAssetId: null, reason: 'deleted' })]);
});

test('repeating an asset delete with the same key succeeds; a new key for a gone asset is 404', async () => {
  const f = await shot();
  const request = { ...call(), assetId: f.assetId };
  const first = await f.t.mutation(internal.automation.deleteAsset, request);
  expect(await f.t.mutation(internal.automation.deleteAsset, request)).toEqual(first);
  expect(await statusOf(f.t.mutation(internal.automation.deleteAsset, { ...call(), assetId: f.assetId }))).toBe(404);
});

test('assets outside a locked folder the caller owns are refused with 403', async () => {
  const f = await shot();
  const ordinary: Id<'projectFolders'> = await f.t.mutation(internal.automation.createFolder, { ...call(), projectId: f.project, title: 'Trailer Feed' });
  const inOrdinary = await workspaceUpload(f, { folderId: ordinary, name: 'cut.mp4' });
  const atRoot = await workspaceUpload(f, { name: 'loose.mp4' });
  for (const assetId of [inOrdinary, atRoot]) {
    const attempt = f.t.mutation(internal.automation.deleteAsset, { ...call(), assetId });
    await expect(attempt).rejects.toThrow('Delete denied');
    expect(await statusOf(f.t.mutation(internal.automation.deleteAsset, { ...call(), assetId }))).toBe(403);
  }
  // A second CSP credential does not own the first one's folders.
  const other = 'a'.repeat(64);
  await f.t.mutation(internal.automation.issue, { name: 'Other studio', keyDigest: other, projectId: f.project, actions: ['folders:write', 'media:upload'] });
  await expect(f.t.mutation(internal.automation.deleteAsset, { ...call(other), assetId: f.assetId })).rejects.toThrow('Delete denied: "BLR_EP101_PAR_0020" is not in a locked folder owned by this credential');
  const message = await f.t.mutation(internal.automation.deleteAsset, { ...call(other), assetId: f.assetId }).catch(cause => cause);
  expect(await automationError(message).json()).toEqual({ error: 'Delete denied: "BLR_EP101_PAR_0020" is not in a locked folder owned by this credential' });
  expect(await f.t.run(ctx => ctx.db.get(f.assetId))).not.toBeNull();
});

test('a credential without media:upload cannot delete', async () => {
  const f = await shot();
  const readOnly = 'b'.repeat(64);
  await f.t.mutation(internal.automation.issue, { name: 'Reader', keyDigest: readOnly, projectId: f.project, actions: ['media:read'] });
  await expect(f.t.mutation(internal.automation.deleteAsset, { ...call(readOnly), assetId: f.assetId })).rejects.toThrow('Automation scope denied');
  await expect(f.t.mutation(internal.automation.deleteVersion, { ...call(readOnly), versionId: f.v1._id })).rejects.toThrow('Automation scope denied');
});

test('an asset still processing is 409', async () => {
  const f = await seriesFixture();
  const { assetId } = await automationUpload(f, { folderId: f.scene, assetCode: 'BLR_EP101_PAR_0030' });
  expect(await statusOf(f.t.mutation(internal.automation.deleteAsset, { ...call(), assetId }))).toBe(409);
  expect(await f.t.run(ctx => ctx.db.get(assetId))).not.toBeNull();
});

test('deleting an old take removes only that version and its stored files', async () => {
  const f = await shot();
  const before = await f.t.mutation(internal.automation.changes, { keyDigest: cspDigest, projectId: f.project, since: 0 });
  expect(await f.t.mutation(internal.automation.deleteVersion, { ...call(), versionId: f.v1._id })).toEqual({ versionId: f.v1._id, assetId: f.assetId, version: 1 });
  expect((await versionsOf(f, f.assetId)).map(version => version._id)).toEqual([f.v2._id, f.v3._id]);
  expect((await f.t.run(ctx => ctx.db.get(f.assetId)))?.currentVersionId).toBe(f.v3._id);
  const keys = await deletionKeys(f);
  expect(keys).toEqual(expect.arrayContaining([f.v1.originalKey, f.v1.posterKey!]));
  expect(keys).not.toContain(f.v2.originalKey);
  expect(keys).not.toContain(f.v3.originalKey);
  const after = await f.t.mutation(internal.automation.changes, { keyDigest: cspDigest, projectId: f.project, since: Number(before.cursor) });
  expect(after.assets.map(item => item.assetId)).toContain(f.assetId);
  expect(after.versions.map(item => item.versionId)).not.toContain(f.v1._id);
  const all = await f.t.mutation(internal.automation.changes, { keyDigest: cspDigest, projectId: f.project, since: 0 });
  expect(all.versions.map(item => item.versionId)).toEqual(expect.arrayContaining([f.v2._id, f.v3._id]));
  expect(all.versions.map(item => item.versionId)).not.toContain(f.v1._id);
});

test('repeating a version delete with the same key succeeds', async () => {
  const f = await shot();
  const request = { ...call(), versionId: f.v1._id };
  const first = await f.t.mutation(internal.automation.deleteVersion, request);
  expect(await f.t.mutation(internal.automation.deleteVersion, request)).toEqual(first);
  expect(await statusOf(f.t.mutation(internal.automation.deleteVersion, { ...call(), versionId: f.v1._id }))).toBe(404);
});

test('the current version and the only version are refused with 409', async () => {
  const f = await shot();
  const current = f.t.mutation(internal.automation.deleteVersion, { ...call(), versionId: f.v3._id }).catch(cause => cause);
  const response = automationError(await current);
  expect(response.status).toBe(409);
  expect(await response.json()).toEqual({ error: 'Version is current: make another version current first' });
  const single = await automationUpload(f, { folderId: f.scene, assetCode: 'BLR_EP101_PAR_0040' });
  await completeProcessing(f, single.assetId);
  const [only] = await versionsOf(f, single.assetId);
  // Unmark it as current to prove "only version" is its own guard.
  await f.t.run(ctx => ctx.db.patch(single.assetId, { currentVersionId: undefined }));
  expect(await statusOf(f.t.mutation(internal.automation.deleteVersion, { ...call(), versionId: only._id }))).toBe(409);
  expect(await versionsOf(f, f.assetId)).toHaveLength(3);
});

test('a version in someone else\'s folder is 403, and a version still processing is 409', async () => {
  const f = await shot();
  const ordinary: Id<'projectFolders'> = await f.t.mutation(internal.automation.createFolder, { ...call(), projectId: f.project, title: 'Ordinary' });
  const plain = await workspaceUpload(f, { folderId: ordinary, name: 'cut.mp4' });
  await f.t.run(ctx => ctx.db.insert('assetVersions', { assetId: plain, version: 2, originalKey: 'assets/other/original.mp4', mimeType: 'video/mp4', sizeBytes: 100, processingState: 'ready', createdAt: 1 }));
  const [plainV1] = await versionsOf(f, plain);
  expect(await statusOf(f.t.mutation(internal.automation.deleteVersion, { ...call(), versionId: plainV1._id }))).toBe(403);
  await f.t.run(ctx => ctx.db.patch(f.v1._id, { processingState: 'processing' }));
  expect(await statusOf(f.t.mutation(internal.automation.deleteVersion, { ...call(), versionId: f.v1._id }))).toBe(409);
});

test('a take copied into an ordinary folder keeps its stored file when the original take is deleted', async () => {
  const f = await shot();
  const ordinary: Id<'projectFolders'> = await f.t.mutation(internal.automation.createFolder, { ...call(), projectId: f.project, title: 'Trailer Feed' });
  await f.t.mutation(internal.personal.copyAssets, { projectId: f.project, folderId: ordinary, sources: [{ assetId: f.assetId, versionId: f.v1._id }] });
  await f.t.mutation(internal.automation.deleteVersion, { ...call(), versionId: f.v1._id });
  const keys = await deletionKeys(f);
  expect(keys).not.toContain(f.v1.originalKey);
  expect(keys).not.toContain(f.v1.posterKey);
});
