import { expect, test } from 'bun:test';
import { api, internal } from '../convex/_generated/api';
import { seriesFixture, workspaceUpload, automationUpload } from './series-api-helpers';

test('explicit Show locations reuse one workspace identity while ordinary containers supply no prefix', async () => {
  const { t } = await seriesFixture();
  const container = await t.mutation(internal.personal.createProject, { title: 'Trailer Feed' });
  const first = await t.mutation(internal.personal.createFolder, { projectId: container, title: 'Specimen', isShow: true });
  const second = await t.mutation(internal.personal.createProject, { title: 'Specimen', isShow: true });
  const collision = await t.mutation(internal.personal.createProject, { title: 'Special', isShow: true });
  const snapshot = await t.query(internal.personal.snapshot, {});
  const show = snapshot.shows.find(item => item.title === 'Specimen')!;
  expect(show.abbreviation).toBe('SPE');
  expect(snapshot.folders.find(item => item._id === first)?.showId).toBe(show._id);
  expect(snapshot.projects.find(item => item._id === second)?.showId).toBe(show._id);
  expect(snapshot.projects.find(item => item._id === container)?.showId).toBeUndefined();
  expect(snapshot.shows.find(item => item._id === snapshot.projects.find(item => item._id === collision)?.showId)?.abbreviation).not.toBe('SPE');
});

test('shared-project client uploads retain the existing generic naming fallback in a Show project', async () => {
  const f = await seriesFixture();
  const projectId = await f.t.mutation(internal.personal.createProject, { title: 'Specimen', isShow: true });
  const authUser = await f.t.run(async ctx => {
    await ctx.db.patch(projectId, { visibility: 'shared' });
    const auth = await ctx.db.insert('users', { email: 'client@example.invalid' });
    const client = await ctx.db.insert('appUsers', { authUserId: auth, name: 'Client', role: 'client' });
    await ctx.db.insert('projectMembers', { projectId, appUserId: client, role: 'viewer', addedBy: f.owner, addedAt: 1 });
    return auth;
  });
  const client = f.t.withIdentity({ subject: `${authUser}|test-session` });
  const reserved = await client.mutation(api.videos.reserveAssetUpload, { projectId, originalFilename: 'client.mp4', mimeType: 'video/mp4', assetClass: 'VID', uploadDateKey: '20261209' });
  expect(reserved.assetCode).toBe('VID_20261209_00001');
  const assetId = await client.mutation(api.videos.createFromUpload, { projectId, originalFilename: 'client.mp4', mimeType: 'video/mp4', storageKey: 'qa/client/original.mp4', ...{ assetClass: reserved.assetClass, assetNumber: reserved.assetNumber, assetCode: reserved.assetCode } });
  expect((await client.query(api.videos.listByProject, { projectId })).some(asset => asset._id === assetId)).toBe(true);
  await expect(f.t.withIdentity({ subject: 'unknown|session' }).mutation(api.videos.reserveAssetUpload, { projectId, originalFilename: 'denied.mp4', mimeType: 'video/mp4', assetClass: 'VID', uploadDateKey: '20261209' })).rejects.toThrow();
});

test('legacy imported prefixes stay reserved and explicitly representing the same named show reuses its declared prefix without editing imports', async () => {
  const f = await seriesFixture();
  await automationUpload(f, { folderId: f.scene, assetCode: 'BLR_EP101_PAR_0020' });
  const before = await f.t.query(internal.personal.snapshot, {});
  const different = await f.t.mutation(internal.personal.createProject, { title: 'Blr other show', isShow: true });
  const same = await f.t.mutation(internal.personal.createProject, { title: 'Blood Rush', isShow: true });
  const after = await f.t.query(internal.personal.snapshot, {});
  expect(after.shows.find(show => show._id === after.projects.find(project => project._id === different)?.showId)?.abbreviation).not.toBe('BLR');
  expect(after.shows.find(show => show._id === after.projects.find(project => project._id === same)?.showId)?.abbreviation).toBe('BLR');
  expect(after.projects.find(project => project._id === f.project)).toEqual(before.projects.find(project => project._id === f.project));
  expect(after.assets).toEqual(before.assets);
  expect(after.folders).toEqual(before.folders);
});

test('an owner can explicitly designate an existing ordinary folder as a Show while locked folders remain protected', async () => {
  const f = await seriesFixture();
  const projectId = await f.t.mutation(internal.personal.createProject, { title: 'Trailer Feed' });
  const folderId = await f.t.mutation(internal.personal.createFolder, { projectId, title: 'Specimen' });
  expect((await f.t.query(internal.personal.proposeUpload, { projectId, folderId, kind: 'trailer', count: 1 })).codes).toEqual([]);
  await f.t.mutation(internal.personal.designateLocation, { projectId, folderId });
  expect((await f.t.query(internal.personal.proposeUpload, { projectId, folderId, kind: 'trailer', count: 1 })).codes).toEqual(['SPE_TR100_TRL01']);
  await expect(f.t.mutation(internal.personal.designateLocation, { projectId: f.project, folderId: f.scene })).rejects.toThrow('locked');
  await expect(f.t.mutation(internal.personal.designateLocation, { projectId: f.project })).rejects.toThrow('protected');
});

test('a confirmed card target accepts next versions before approval and preserves code, permissions and media family', async () => {
  const f = await seriesFixture();
  const assetId = await workspaceUpload(f, { name: 'first.mp4' });
  const before = (await f.t.query(internal.personal.snapshot, {})).assets.find(item => item._id === assetId)!;
  expect(before.status).toBe('awaiting_review');
  const next = await f.t.mutation(internal.personal.beginUpload, { projectId: f.project, assetId, originalFilename: 'revision.mp4', mimeType: 'video/mp4', sizeBytes: 100 });
  await f.t.mutation(internal.personal.claimUpload, { sessionId: next.sessionId });
  await f.t.mutation(internal.personal.finalizeUpload, { sessionId: next.sessionId, verifiedSizeBytes: 100, posterKey: next.objectKey.replace(/original\.mp4$/, 'poster.jpg'), durationSec: 4, width: 1920, height: 1080, processWithTrigger: true });
  const snapshot = await f.t.query(internal.personal.snapshot, {});
  expect(snapshot.assets.find(item => item._id === assetId)?.assetCode).toBe(before.assetCode);
  expect(snapshot.versions.filter(item => item.assetId === assetId).map(item => item.version).sort()).toEqual([1, 2]);
  await f.t.mutation(internal.personal.updateAssetReview, { assetId, status: 'needs_changes' });
  const third = await f.t.mutation(internal.personal.beginUpload, { projectId: f.project, assetId, originalFilename: 'third.mp4', mimeType: 'video/mp4', sizeBytes: 100 });
  expect(third.sessionId).toBeDefined();
  await expect(f.t.mutation(internal.personal.beginUpload, { projectId: f.project, assetId, originalFilename: 'wrong.png', mimeType: 'image/png', sizeBytes: 100 })).rejects.toThrow('class');
  const other = await f.t.mutation(internal.personal.createProject, { title: 'Other' });
  await expect(f.t.mutation(internal.personal.beginUpload, { projectId: other, assetId, originalFilename: 'wrong.mp4', mimeType: 'video/mp4', sizeBytes: 100 })).rejects.toThrow('unavailable');
});

test('whole-work proposals reserve new codes across show locations and keep the original filename and separate v001', async () => {
  const { t } = await seriesFixture();
  const projectId = await t.mutation(internal.personal.createProject, { title: 'Specimen', isShow: true });
  const proposal = await t.query(internal.personal.proposeUpload, { projectId, kind: 'trailer', count: 2 });
  expect(proposal.codes).toEqual(['SPE_TR100_TRL01', 'SPE_TR100_TRL02']);
  await expect(t.mutation(internal.personal.beginUpload, { projectId, originalFilename: 'unconfirmed.mp4', mimeType: 'video/mp4', sizeBytes: 100 })).rejects.toThrow('Confirm a production name');
  const first = await t.mutation(internal.personal.beginUpload, { projectId, confirmedAssetCode: proposal.codes[0], originalFilename: 'my original cut.mov', mimeType: 'video/quicktime', sizeBytes: 100 });
  await expect(t.mutation(internal.personal.beginUpload, { projectId, confirmedAssetCode: proposal.codes[0], originalFilename: 'collision.mov', mimeType: 'video/quicktime', sizeBytes: 100 })).rejects.toThrow('already reserved');
  expect((await t.query(internal.personal.proposeUpload, { projectId, kind: 'trailer', count: 1 })).codes).toEqual(['SPE_TR100_TRL02']);
  expect((await t.query(internal.personal.proposeUpload, { projectId, kind: 'episode', count: 2 })).codes).toEqual(['SPE_EP101_EPC', 'SPE_EP102_EPC']);
  await t.mutation(internal.personal.claimUpload, { sessionId: first.sessionId });
  await t.mutation(internal.personal.finalizeUpload, { sessionId: first.sessionId, verifiedSizeBytes: 100, posterKey: first.objectKey.replace(/original\.mov$/, 'poster.jpg'), durationSec: 4, width: 1920, height: 1080 });
  const snapshot = await t.query(internal.personal.snapshot, {});
  const asset = snapshot.assets.find(item => item.assetCode === 'SPE_TR100_TRL01')!;
  expect(asset.originalFilename).toBe('my original cut.mov');
  expect(snapshot.versions.find(item => item.assetId === asset._id)).toMatchObject({ version: 1, originalKey: first.objectKey });
  const other = await t.mutation(internal.personal.createProject, { title: 'Specimen', isShow: true });
  expect((await t.query(internal.personal.proposeUpload, { projectId: other, kind: 'trailer', count: 1 })).codes).toEqual(['SPE_TR100_TRL02']);
});

test('whole-work proposals inherit declared trailer or episode context through ordinary nested folders', async () => {
  const f = await seriesFixture();
  const projectId = await f.t.mutation(internal.personal.createProject, { title: 'Specimen', isShow: true });
  const trailer = await f.t.mutation(internal.personal.createFolder, { projectId, title: 'TR110 — second teaser' });
  const nested = await f.t.mutation(internal.personal.createFolder, { projectId, parentFolderId: trailer, title: 'Finals' });
  expect((await f.t.query(internal.personal.proposeUpload, { projectId, folderId: nested, kind: 'trailer', count: 1 })).codes).toEqual(['SPE_TR110_TRL01']);
  const episode = await f.t.mutation(internal.personal.createFolder, { projectId, title: 'EP203 — Arrival' });
  expect((await f.t.query(internal.personal.proposeUpload, { projectId, folderId: episode, kind: 'episode', count: 1 })).codes).toEqual(['SPE_EP203_EPC']);
});
