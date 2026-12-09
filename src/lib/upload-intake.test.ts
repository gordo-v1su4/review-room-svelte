import { expect, test } from 'bun:test';
import { createUploadIntake } from './upload-intake';
import type { ImportRequest } from './import-queue';

test('declining a card drop consumes the drop without enqueueing a version or a workspace asset', async () => {
  const queued: unknown[] = [];
  const prompts: unknown[] = [];
  const intake = createUploadIntake({
    kind: async () => { throw new Error('Card drops must not ask production type'); },
    propose: async () => { throw new Error('Card drops must preserve code'); },
    confirm: async rows => { prompts.push(rows); return null; },
    enqueue: rows => queued.push(...rows),
  });
  await intake.request([new File(['cut'], 'revision.mp4', { type: 'video/mp4' })], { projectId: 'p', assetClass: 'VID', dateKey: '' }, { id: 'a', code: 'SPE_TR100_TRL01', nextVersion: 2, type: 'video' });
  expect(prompts).toMatchObject([[{ assetCode: 'SPE_TR100_TRL01', version: 2, target: { assetId: 'a' } }]]);
  expect(queued).toEqual([]);
});

test('batch confirmation displays separate names and explicitly assigned versions run in visible file order', async () => {
  const queued: ImportRequest[] = [];
  const files = ['one.mp4', 'two.mp4'].map(name => new File(['cut'], name, { type: 'video/mp4' }));
  const intake = createUploadIntake({ kind: async () => 'trailer', propose: async () => ['SPE_TR100_TRL01', 'SPE_TR100_TRL02'],
    confirm: async rows => {
      expect(rows.map(row => [row.file.name, row.assetCode, row.version])).toEqual([['one.mp4', 'SPE_TR100_TRL01', 1], ['two.mp4', 'SPE_TR100_TRL02', 1]]);
      return rows.map(row => ({ ...row, target: { ...row.target, assetId: 'existing' } }));
    }, enqueue: rows => queued.push(...rows) });
  await intake.request(files, { projectId: 'p', assetClass: 'VID', dateKey: '' }, undefined, true, [{ id: 'existing', code: 'SPE_EP101_EPC', nextVersion: 3, type: 'video' }]);
  expect(queued.map(row => [row.file.name, row.target.assetId, row.destinationLabel])).toEqual([['one.mp4', 'existing', 'SPE_EP101_EPC / version 3'], ['two.mp4', 'existing', 'SPE_EP101_EPC / version 4']]);
  expect(queued.every(row => row.target.confirmedAssetCode === undefined)).toBe(true);
});

test('editing a Show proposal to an empty name cannot silently enqueue a generic asset', async () => {
  const queued: ImportRequest[] = [];
  const intake = createUploadIntake({ kind: async () => 'episode', propose: async () => ['SPE_EP101_EPC'],
    confirm: async rows => rows.map(row => ({ ...row, assetCode: '' })), enqueue: rows => queued.push(...rows) });
  await expect(intake.request([new File(['cut'], 'cut.mp4', { type: 'video/mp4' })], { projectId: 'p', assetClass: 'VID', dateKey: '' }, undefined, true)).rejects.toThrow('production name');
  expect(queued).toEqual([]);
});
