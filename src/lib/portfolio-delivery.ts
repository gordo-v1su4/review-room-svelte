export type DeliveryItem = { id: string; batchId: string; connectionId: string; versionId: string; consentGeneration: number; state: string; targetState?: string; excluded?: boolean; canSyncAgain: boolean };
export type DeliverySnapshot = { items: DeliveryItem[]; connections: { _id: string; folderId?: string; replacedByConnectionId?: string }[]; unsyncs: { jobId: string; state: string; attempts: number; lastError?: string }[]; refreshes: { id: string; jobId: string; state: string }[] };
export type VersionDelivery = { label: string; action?: 'Sync' | 'Retry' | 'Remove' | 'Sync again'; job?: DeliveryItem; refreshId?: string };

/** A folder connection never substitutes for the exact displayed version's publication. */
export function versionDelivery(snapshot: DeliverySnapshot | null, versionId: string, excluded: boolean): VersionDelivery {
  if (!snapshot) return { label: excluded ? 'Excluded' : 'Checking delivery…' };
  const active = new Set(snapshot.connections.filter(connection => !connection.replacedByConnectionId).map(connection => connection._id));
  const job = snapshot.items.filter(item => item.versionId === versionId).sort((a, b) => Number(active.has(b.connectionId)) - Number(active.has(a.connectionId)) || b.consentGeneration - a.consentGeneration)[0];
  const withdrawal = snapshot.unsyncs.find(operation => operation.jobId === job?.id);
  if (excluded || job?.excluded) return { label: withdrawal?.state === 'complete' ? 'Excluded · withdrawn' : withdrawal ? `Excluded · withdrawal ${withdrawal.lastError ? 'retrying' : 'pending'}` : 'Excluded', job };
  if (!job) return { label: 'Not synced', action: 'Sync' };
  if (job.targetState === 'unsync_pending') return { label: withdrawal?.lastError ? 'Withdrawal retrying' : 'Withdrawal pending', job };
  if (job.state === 'failed') return { label: 'Failed', action: 'Retry', job };
  if (job.state === 'queued' || job.state === 'sending') return { label: 'Syncing', job };
  if (job.state === 'synced') {
    const latest = snapshot.refreshes.filter(update => update.jobId === job.id).at(-1);
    if (latest?.state === 'failed') return { label: 'Synced · update failed', action: 'Retry', refreshId: latest.id, job };
    return { label: latest && (latest.state === 'queued' || latest.state === 'sending') ? 'Synced · updating' : 'Synced', action: 'Remove', job };
  }
  return { label: 'Disconnected', ...(job.canSyncAgain && active.has(job.connectionId) ? { action: 'Sync again' as const } : {}), job };
}
