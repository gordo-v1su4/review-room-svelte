<script lang="ts">
  import Workspace from '../../+page.svelte';
  import type { PageData } from '../../$types';
  // Development-only browser evidence, without a backend, credentials or stored media.
  const snapshot = {
    projects: [{ _id: 'project', title: 'Version rating checks', slug: 'ratings', createdBy: 'owner', createdAt: 1, updatedAt: 1, downloadEnabledByDefault: false }],
    folders: [],
    assets: ['a', 'b'].map((id, index) => ({ _id: id, projectId: 'project', title: `RATING_${id}`, assetCode: `RATING_${id}`, originalFilename: `${id}.mp4`, mimeType: 'video/mp4', currentVersionId: `${id}-v2`, processingStatus: 'ready', status: 'awaiting_review', rating: 0, isSelect: false, viewed: false, tags: [], uploadedAt: 1, updatedAt: 1, uploadedBy: 'owner', storageKey: 'fixture', commentCount: 0, downloadEnabled: false, order: index })),
    versions: ['a', 'b'].flatMap(assetId => [1, 2].map(version => ({ _id: `${assetId}-v${version}`, assetId, originalKey: 'fixture', mimeType: 'video/mp4', sizeBytes: 100, processingState: 'ready', version, createdAt: 1, rating: assetId === 'a' ? version === 1 ? 4 : 1 : version === 1 ? 3 : 0, source_revision: 0 }))),
    importedMetadata: [], mediaJobs: [], comments: [], publications: [], showcases: [], links: [], connectedFolderIds: [], projectIds: ['project']
  } as unknown as NonNullable<PageData['snapshot']>;
</script>
<Workspace data={{ snapshot }}/>
