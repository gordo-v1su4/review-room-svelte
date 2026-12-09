import type { ImportRequest, ImportTarget } from './import-queue';
import { parseProductionCode } from '../../convex/lib/shotCode';

export type UploadAssetTarget = { id: string; code: string; nextVersion: number; type: 'video' | 'image' };
export type UploadPreview = { id: string; file: File; target: ImportTarget; assetCode: string; version: number };
type UploadPort = {
  kind: (file: File) => Promise<'trailer' | 'episode' | null>;
  propose: (target: ImportTarget, kind: 'trailer' | 'episode', count: number) => Promise<string[]>;
  confirm: (rows: UploadPreview[], assets: readonly UploadAssetTarget[]) => Promise<UploadPreview[] | null>;
  enqueue: (requests: ImportRequest[]) => void;
};

/** A drop is consumed here. Only the final explicit confirmation can enter the upload queue. */
export function createUploadIntake(port: UploadPort) {
  return {
    async request(files: readonly File[], target: ImportTarget, card?: UploadAssetTarget, showScope = false, assets: readonly UploadAssetTarget[] = []) {
      if (!files.length) return;
      if (card && files.some(file => file.type.startsWith('video/') !== (card.type === 'video'))) throw new Error('Upload class does not match the existing asset');
      const rows: UploadPreview[] = files.map((file, index) => ({ id: crypto.randomUUID(), file, target: { ...target, ...(card ? { assetId: card.id } : {}) }, assetCode: card?.code ?? '', version: card ? card.nextVersion + index : 1 }));
      if (showScope && !card) {
        const groups = new Map<'trailer' | 'episode', UploadPreview[]>();
        for (const row of rows) {
          if (!row.file.type.startsWith('video/')) continue;
          const kind = await port.kind(row.file);
          if (!kind) return;
          groups.set(kind, [...(groups.get(kind) ?? []), row]);
        }
        for (const [kind, group] of groups) {
          const codes = await port.propose(target, kind, group.length);
          if (codes.length !== group.length) throw new Error('Could not propose names; review the show destination');
          group.forEach((row, index) => row.assetCode = codes[index]);
        }
      }
      const confirmed = await port.confirm(rows, card ? [card] : assets);
      if (!confirmed) return;
      if (confirmed.length !== rows.length || confirmed.some((row, index) => row.id !== rows[index].id || row.file !== rows[index].file)) throw new Error('Review every file in its confirmed order');
      const counts = new Map<string, number>();
      const codes = new Set<string>();
      for (const row of confirmed) {
        if (!row.target.assetId && showScope && row.file.type.startsWith('video/') && !row.assetCode.trim()) throw new Error('Confirm a production name before uploading this Show deliverable');
        if (row.target.assetId) {
          const asset = (card ? [card] : assets).find(asset => asset.id === row.target.assetId);
          if (!asset || row.file.type.startsWith('video/') !== (asset.type === 'video')) throw new Error('Choose an available target with the same media class');
          row.assetCode = asset.code;
          row.version = asset.nextVersion + (counts.get(asset.id) ?? 0);
          counts.set(asset.id, (counts.get(asset.id) ?? 0) + 1);
        } else if (row.assetCode) {
          const code = parseProductionCode(row.assetCode);
          if (!code || codes.has(code.code)) throw new Error('Choose a valid, different asset code for each new asset');
          row.assetCode = code.code;
          codes.add(code.code);
        }
        row.target = { ...target, ...(row.target.assetId ? { assetId: row.target.assetId } : {}) };
      }
      port.enqueue(confirmed.map(row => ({ file: row.file, target: { ...row.target, ...(row.target.assetId ? {} : row.assetCode ? { confirmedAssetCode: row.assetCode } : {}) }, destinationLabel: row.target.assetId ? `${row.assetCode} / version ${row.version}` : `${row.assetCode || row.file.name} / new asset · ${target.folderId ? 'folder' : 'project root'}` })));
    },
  };
}
