import { expect, test } from 'bun:test';
import { internal } from '../convex/_generated/api';
import { selectionPermissions } from '../src/lib/media-selection';
import { completeProcessing, seriesFixture, workspaceUpload } from './series-api-helpers';

test('the owner can save every status offered by the workspace, independently of archive', async () => {
  const f = await seriesFixture();
  const assetId = await workspaceUpload(f, { name: 'status-check.mp4' });
  await f.t.run(ctx => ctx.db.patch(assetId, { processingStatus: 'processing' }));
  const save = (status: string) => f.t.mutation(internal.personal.updateAssetReview, { assetId, status });
  await expect(save('approved')).rejects.toThrow('Asset is not ready');
  await completeProcessing(f, assetId);
  const { statuses } = selectionPermissions({ kind: 'project', memberRole: 'owner' });
  expect(statuses).toHaveLength(7);
  for (const status of statuses) {
    await save(status);
    const snapshot = await f.t.query(internal.personal.snapshot, {});
    expect(snapshot.assets.find(asset => asset._id === assetId)?.status).toBe(status);
  }
  for (const status of ['archived', 'unknown']) await expect(save(status)).rejects.toThrow();
});
