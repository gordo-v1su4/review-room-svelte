<script lang="ts">
  import { MediaQuery, SvelteMap } from 'svelte/reactivity';
  const phoneViewport = new MediaQuery('(max-width: 640px)', false);
  let phoneToolsOpen = $state(false);
  let phoneReviewTab = $state<'media' | 'notes'>('media');
  onMount(() => {
    if (phoneViewport.current && new URLSearchParams(location.search).get('sharing') === '1') phoneToolsOpen = true;
  });
  import DestinationSyncDialog from '$lib/components/DestinationSyncDialog.svelte';
  import { versionDelivery, type DeliverySnapshot, type VersionDelivery } from '$lib/portfolio-delivery';
  let destinationDialogOpen = $state(false);
  let destinationShortcut = $state<{ folderId: string | null; versionIds: string[]; action?: 'remove' | 'sync-again' } | null>(null);
  function openDestinations() { destinationShortcut = null; navOpen = false; destinationDialogOpen = true; }
  function sendTo(versionIds: string[], action?: 'remove' | 'sync-again', connectionId?: string) {
    // Locked source folders retain their structural ownership. Root delivery uses exact originals.
    const connection = deliverySnapshot?.connections.find(item => item._id === connectionId);
    destinationShortcut = { folderId: connection ? connection.folderId ?? null : activeFolder?.locked || childFolders.length ? null : activeFolderId, versionIds, action };
    navOpen = false; phoneToolsOpen = false; destinationDialogOpen = true;
  }
  function sendFolder() { sendTo(folderAssets.filter(asset => asset.type === 'video' && asset.versionId).map(asset => asset.versionId!)); }
  import BrandLogo from "$lib/components/BrandLogo.svelte";
  import Stage1Select from "$lib/components/Stage1Select.svelte";
  import ReviewPlaybackMenu from '$lib/components/ReviewPlaybackMenu.svelte';
  import { nextReviewAsset, type ReviewPlaybackMode } from '$lib/playback/review-order';
  let reviewPlaybackMode = $state<ReviewPlaybackMode>('once');
  let orderedStart: { id: string; source: string } | null = null;
  function cancelOrderedStart() {
    if (orderedStart) { orderedStart = null; player?.pause(); }
  }
  function changePlaybackMode(mode: ReviewPlaybackMode) {
    cancelOrderedStart(); reviewPlaybackMode = mode;
  }
  function reviewEnded(source: string) {
    if (preview) { advancePreview(source); return; }
    if (reviewPlaybackMode !== 'order' || active?.url !== source) return;
    const next = nextReviewAsset(visibleIds, active.id);
    if (!next) return;
    select(next);
    const asset = allAssets.find(asset => asset.id === next);
    if (asset?.type === 'video') orderedStart = { id: next, source: asset.url };
  }

  import { onDestroy, onMount, tick, untrack, setContext } from 'svelte';
  import { replaceState } from '$app/navigation';
  import { page } from '$app/state';
  import { parseWorkspaceAddress, resolveWorkspaceAddress, workspaceSearch, type WorkspaceAddress } from '$lib/workspace-address';
  import { folderLink } from '../../convex/lib/folderLock';
  import WorkActivity from '$lib/components/WorkActivity.svelte';
  import { ACTIVITY_CONTEXT, createActivityFeed, type ActivityItem } from '$lib/work-activity';
  import { uploadWithProgress } from '$lib/upload-progress';
  const activityFeed = createActivityFeed();
  setContext(ACTIVITY_CONTEXT, activityFeed);
  function openActivity(item: ActivityItem) {
    if (item.projectId && projects.some(project => project.id === item.projectId)) {
      projectId = item.projectId; projectOverview();
      if (item.assetId && allAssets.some(asset => asset.id === item.assetId)) select(item.assetId);
      else if (live) location.reload();
    }
  }
  import { startShortlistPreview, advanceShortlistPreview, type ShortlistPreview } from '$lib/playback/shortlist-preview';
  import { ASSET_DRAG_TYPE, beginAssetDrag, folderDropAction, type AssetDrag } from '$lib/asset-drag';
  import CollectionActions from '$lib/components/CollectionActions.svelte';
  import { transitionCollectionState, collectionIsConfigured, queryCollectionAssets, type CollectionState, type CollectionAction } from '$lib/collections';
  import ImportQueue from '$lib/components/ImportQueue.svelte';
  import { createImportQueue, type ImportJob, type ImportTarget } from '$lib/import-queue';
  import { createUploadIntake, type UploadAssetTarget, type UploadPreview } from '$lib/upload-intake';
  import UploadConfirmation from '$lib/components/UploadConfirmation.svelte';
  import ShowDesignation from '$lib/components/ShowDesignation.svelte';
  import { allocateShowAbbreviation, proposeDeliverableCodes, wholeWorkContext } from '../../convex/lib/showNaming';
  import { prepareLocalImport } from '$lib/local-import';
  import ImportOptions from '$lib/components/ImportOptions.svelte';
  import FolderActions from '$lib/components/FolderActions.svelte';
  import CodeLegend from '$lib/components/CodeLegend.svelte';
  import MisfiledDialog from '$lib/components/MisfiledDialog.svelte';
  import CopyToFolderDialog from '$lib/components/CopyToFolderDialog.svelte';
  import { compareCodes, parseProductionCode } from '../../convex/lib/shotCode';
  import ProjectIdentityDialog from '$lib/components/ProjectIdentityDialog.svelte';
  import ShareDialog from '$lib/components/ShareDialog.svelte';
  import ProjectAccessDialog from '$lib/components/ProjectAccessDialog.svelte';
  import AccountDialog from '$lib/components/AccountDialog.svelte';
  import NavigationScrollHandle from '$lib/components/NavigationScrollHandle.svelte';
  let navigationElement = $state<HTMLElement | undefined>();
  import DocumentationLink from '$lib/components/DocumentationLink.svelte';
  import OwnerAccountMenu from '$lib/components/OwnerAccountMenu.svelte';
  import WorkspaceSwitcher from '$lib/components/WorkspaceSwitcher.svelte';
  import Stage1SharingDialog from '$lib/components/Stage1SharingDialog.svelte';
  import ArchivedProjects from '$lib/components/ArchivedProjects.svelte';
  import { updateProjectIdentity, setProjectArchived, prepareProjectBanner, type ProjectIdentity, type ProjectIdentityDraft } from '$lib/project-identity';
  import { transitionFolderState, folderCoverUrl, folderAncestors, folderPath, folderSubtreeIds, canRestructureFolder, type FolderState, type FolderAction } from '$lib/project-folders';
  import { canDropFolder, underscoreFoldersFirst } from '$lib/folder-tree';
  import { updateTags } from '$lib/bulk-tags';
  import StillViewer from '$lib/components/StillViewer.svelte';
  import { annotationsEqual } from '$lib/annotations';
  import MediaCards from '$lib/components/MediaCards.svelte';
  import VersionPicker from '$lib/components/VersionPicker.svelte';
  import { formatVersion } from '../../convex/lib/shotCode';
  import { normalizeCreativeMetadata, type MetadataSaveState } from '$lib/asset-metadata';
  import { displayVersionMetadata, versionedSourceFile, type ImportedVersionMetadata } from '$lib/version-metadata-display';
  import MetadataSheet from '$lib/components/MetadataSheet.svelte';
  import AssetDetails from '$lib/components/AssetDetails.svelte';
  import SelectionBar from '$lib/components/SelectionBar.svelte';
  import { transitionSelection, type SelectionState } from '$lib/media-selection';
  import { normalizeAppearance, type AppearanceValue } from '$lib/appearance';
  import { createAppearancePreferences } from '$lib/appearance-preferences';
  import AppearanceMenu from '$lib/components/AppearanceMenu.svelte';
  import ProjectTree from '$lib/components/ProjectTree.svelte';
  import WorkspacePanes from '$lib/components/WorkspacePanes.svelte';
  import FeedbackNotifications from '$lib/components/FeedbackNotifications.svelte';
  import FeedbackInbox from '$lib/components/FeedbackInbox.svelte';
  import { feedbackDigests, type FeedbackNote } from '$lib/feedback-inbox';
  import ReviewNotes from '$lib/components/ReviewNotes.svelte';
  import WorkspaceFilters from '$lib/components/WorkspaceFilters.svelte';
  import AssetTable from '$lib/components/AssetTable.svelte';
  import { queryWorkspace, groupWorkspaceAssets, type WorkspaceMediaType, type WorkspaceFilterState } from '$lib/workspace';
  import type { VideoStatus } from '$lib/types';
  import { stepInList } from '$lib/mediaNavigation';
  import { Dialog, Tabs, DropdownMenu } from 'bits-ui';
  import { Play, Square, Repeat, ArrowUpRight, ArrowLeft, ArrowRight, Check, ChevronDown, Film, Folder, FolderLock, FolderSync, Grid2X2, Table2, List, MessageSquare, Menu, Plus, Search, SlidersHorizontal, Star, Upload, X, Bookmark, Clock3, Image, PanelRightClose, PanelLeft, PanelRightOpen, ChevronRight, Maximize2, Minimize2 } from 'lucide-svelte';
  import Player from '$lib/playback/Player.svelte';
  import { createThumbnailExtractor } from '$lib/playback/thumbnails';
  import { type LocalAsset, type ReviewAsset } from '$lib/review';
  import { createReviewSession, transitionReviewSession, type ReviewAction, type ReviewAccess } from '$lib/review-session';
  import { observeProcessing, processingSource, processingPoster, processingSprite, processingAvailability, type ProcessingUpdate } from '$lib/processing';
  import { liveCursor, liveReader, observeChanges, planLiveRefresh, receivePick, type LiveAsset, type LiveChanges } from '$lib/live-refresh';
  let { data } = $props();
  const live = !!data.snapshot;
  let deliverySnapshot = $state.raw<DeliverySnapshot | null>(null);
  let deliveryMessage = $state('');
  let deliveryRead = 0;
  async function refreshDelivery(id: string) {
    const read = ++deliveryRead;
    try {
      const response = await fetch(`/api/owner-sync?${new URLSearchParams({ projectId: id, statusOnly: '1' })}`, { cache: 'no-store' });
      if (!response.ok) throw new Error();
      const snapshot: DeliverySnapshot = await response.json();
      if (read === deliveryRead && id === projectId) { deliverySnapshot = snapshot; deliveryMessage = ''; }
    } catch { if (read === deliveryRead && id === projectId) deliveryMessage = 'Delivery status unavailable; open Destinations to check.'; }
  }
  $effect(() => {
    const id = projectId;
    deliverySnapshot = null;
    if (!live || id === '__empty__') return;
    untrack(() => void refreshDelivery(id));
    const timer = setInterval(() => void refreshDelivery(id), 3000);
    return () => { clearInterval(timer); deliveryRead++; };
  });
  function deliveryFor(asset: ReviewAsset) {
    return versionDelivery(deliverySnapshot, asset.versionId ?? '', !!knownVersions.find(version => version.id === asset.versionId)?.excluded);
  }
  async function actOnDelivery(asset: ReviewAsset, state: VersionDelivery) {
    if (state.action !== 'Retry' || !state.job) { if (asset.versionId) sendTo([asset.versionId], state.action === 'Remove' ? 'remove' : state.action === 'Sync again' ? 'sync-again' : undefined, state.job?.connectionId); return; }
    const id = projectId;
    try {
      const response = await fetch('/api/owner-sync', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(state.refreshId ? { action: 'retry-refresh', refreshId: state.refreshId } : { action: 'retry', batchId: state.job.batchId }) });
      if (!response.ok) throw new Error(`Server returned ${response.status}`);
    } catch (cause) {
      feedback = `Could not retry delivery (${cause instanceof Error ? cause.message : 'connection failed'}). Open Destinations to review the saved operation.`;
    } finally { await refreshDelivery(id); }
  }
  let media = $state<ReviewAsset[]>([]);
  let processing = $state.raw<ProcessingUpdate[]>([]);
  let importedMetadata = $state.raw<ImportedVersionMetadata[]>([]);
  let processingObserver: ReturnType<typeof observeProcessing> | undefined;
  let session = $state.raw(createReviewSession([]));
  // This owner role is for device-local review only, never live authorization.
  const localAccess: ReviewAccess = { kind: 'project', memberRole: 'owner' };
  let projects = $state<ProjectIdentity[]>(data.snapshot?.projects.length
    ? data.snapshot.projects.map(item => ({ id: item._id, name: item.title, showId: item.showId, description: item.description, clientName: item.clientName, archived: item.archived }))
    : [live ? { id: '__empty__', name: 'Create a project' } : { id: 'studio', name: 'Studio project' }]);
  let projectId = $state(projects.find(item => !item.archived)?.id ?? projects[0].id);
  const activeProjects = $derived(projects.filter(item => !item.archived));
  const archivedProjects = $derived(projects.filter(item => item.archived));
  const projectOwnerAccess = $derived({ isAdmin: true, ownedProjectIds: projects.map(item => item.id) });
  let collections = $state.raw<CollectionState>({ collections: [] });
  let activeCollectionId = $state<string | null>(null);
  const activeCollection = $derived(collections.collections.find(collection => collection.id === activeCollectionId && collection.projectId === projectId));
  const collectionAccess = $derived({ projectRoles: Object.fromEntries(activeProjects.map(project => [project.id, 'owner' as const])) });
  let organization = $state.raw<FolderState>({ folders: [], placements: {} });
  let activeFolderId = $state<string | null>(null);
  let importOptions = $state<{ folderId: string | null; assetClass: 'VID' | 'IMG' | 'CTX' | 'STB' }>({ folderId: null, assetClass: 'VID' });
  let archived = $state(false);
  const folderAccess = $derived({ isAdmin: true, editableProjectIds: activeProjects.map(project => project.id) });
  const connectedFolderIds = $derived(new Set<string>(data.snapshot?.connectedFolderIds ?? []));
  const foldersWithConnections = $derived(underscoreFoldersFirst(organization.folders).map(folder => ({ ...folder, connected: data.snapshot ? connectedFolderIds.has(folder.id) : folder.connected })));
  const projectFolders = $derived(foldersWithConnections.filter(folder => folder.projectId === projectId));
  const activeFolder = $derived(projectFolders.find(folder => folder.id === activeFolderId));
  // A locked folder's page in Creative Studio Pro; checked again here so only a plain https link is ever rendered.
  const activeFolderLink = $derived(activeFolder?.locked ? folderLink(activeFolder.externalUrl) : null);
  const ancestors = $derived(folderAncestors(projectFolders, activeFolderId));
  let folderPathBar = $state<HTMLElement>();
  // Narrow screens scroll the path so the current folder is in view.
  $effect(() => { void ancestors; if (folderPathBar) folderPathBar.scrollLeft = folderPathBar.scrollWidth; });
  const childFolders = $derived(projectFolders.filter(folder => folder.parentFolderId === (activeFolderId ?? undefined)));
  const folderDestinations = $derived(projectFolders.map(folder => ({ ...folder, title: folderPath(projectFolders, folder.id) })));

  let navigationRevision = 0;
  const importOrigins = new WeakMap<ImportTarget, number>();
  let navCollapsed = $state(false);
  let projectDialog = $state(false), projectName = $state('');
  let projectDesignation = $state('');
  let shows = $state<{ id: string; title: string; abbreviation: string }[]>(untrack(() => data.snapshot?.shows?.map(show => ({ id: show._id, title: show.title, abbreviation: show.abbreviation })) ?? []));
  let showIdentityOpen = $state(false), showDesignation = $state('new'), showIdentityError = $state('');
  async function designateLocation(event: SubmitEvent) {
    event.preventDefault();
    if (!showDesignation) return;
    showIdentityError = '';
    if (live) {
      try { await ownerAction('designateLocation', { projectId, ...(activeFolderId ? { folderId: activeFolderId } : {}), ...(showDesignation !== 'new' ? { showId: showDesignation } : {}) }); }
      catch (cause) { showIdentityError = `Show identity was not changed. ${cause instanceof Error ? cause.message.replace('designateLocation', 'the show identity') : 'Please retry.'}`; }
      return;
    }
    const showId = localShow(activeFolder?.title ?? project.name, showDesignation);
    if (activeFolderId) organization = { ...organization, folders: organization.folders.map(folder => folder.id === activeFolderId ? { ...folder, showId } : folder) };
    else projects = projects.map(item => item.id === projectId ? { ...item, showId } : item);
    showIdentityOpen = false;
  }
  let localVersions = $state.raw<Record<string, ReviewAsset[]>>({});
  let uploadQuestion = $state<{ file: File; resolve: (kind: 'trailer' | 'episode' | null) => void } | null>(null);
  let uploadPreview = $state<{ rows: UploadPreview[]; assets: readonly UploadAssetTarget[]; card: boolean; resolve: (rows: UploadPreview[] | null) => void } | null>(null);
  let uploadDestination = $state('');
  let intakeBusy = false;
  let identityDialogOpen = $state(false);
  type StatusChange = Extract<ReviewAction, { type: 'status' }>;
  const pendingStatuses = new SvelteMap<string, StatusChange>();
  const allAssets = $derived(media.map(asset => ({
    ...asset, ...session.assets[asset.id], ...organization.placements[asset.id],
    rating: knownVersions.find(version => version.id === asset.versionId && version.assetId === asset.id)?.rating ?? session.assets[asset.id]?.rating ?? 0,
    status: organization.placements[asset.id]?.archived ? 'archived' as VideoStatus : pendingStatuses.get(asset.id)?.status ?? session.assets[asset.id].status,
    folderName: organization.folders.find(folder => folder.id === organization.placements[asset.id]?.folderId)?.title,
    commentsCount: session.assets[asset.id]?.comments.length ?? 0
  })));
  const assets = $derived(projects.find(item => item.id === projectId)?.archived ? [] : allAssets.filter(asset => asset.projectId === projectId && (Boolean(asset.archived) === archived || (!archived && filters.statuses.includes('archived')))));
  const project = $derived(projects.find(item => item.id === projectId)!);
  const inbox = $derived(feedbackDigests(activeProjects, allAssets, { isAdmin: folderAccess.isAdmin, projectIds: folderAccess.editableProjectIds }));
  let inboxSeek = $state<{ assetId: string; time: number } | null>(null);
  const folderScopes = $derived(new Map(organization.folders.map(folder => [folder.id, folderSubtreeIds(organization.folders, folder.id)])));
  const treeProjects = $derived(activeProjects.map(project => {
    const items = allAssets.filter(asset => asset.projectId === project.id && !asset.archived);
    return { ...project, collections: collections.collections.filter(collection => collection.projectId === project.id).map(collection => ({ ...collection, count: queryCollectionAssets(collection, allAssets).length })), folders: foldersWithConnections.filter(folder => folder.projectId === project.id).map(folder => ({ ...folder, count: items.filter(asset => asset.folderId && folderScopes.get(folder.id)?.has(asset.folderId)).length })), archivedCount: allAssets.filter(asset => asset.projectId === project.id && asset.archived).length, videoCount: items.filter(asset => asset.type === 'video').length, imageCount: items.filter(asset => asset.type === 'image').length, shortlistCount: items.filter(asset => asset.shortlisted).length };
  }));
  const activeId = $derived(session.activeAssetId);
  // Keep confirmed state in the session. While one save is in flight, display
  // the newest choice and send only that choice next, independently per asset.
  async function saveStatus(change: StatusChange) {
    const { assetId } = change;
    const saving = pendingStatuses.has(assetId);
    pendingStatuses.set(assetId, change);
    if (saving) return;
    for (;;) {
      try {
        const response = await fetch('/api/owner-review', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ assetId, status: change.status }), redirect: 'error'
        });
        if (!response.ok) throw new Error(await response.text());
        liveReads.wrote();
        if (session.assets[assetId]) session = transitionReviewSession(session, change, localAccess);
      } catch (cause) {
        if (pendingStatuses.get(assetId) === change) feedback = `Status was not saved: ${String(cause)}`;
      }
      const latest = pendingStatuses.get(assetId);
      if (!latest || latest === change || !session.assets[assetId]) break;
      change = latest;
    }
    pendingStatuses.delete(assetId);
  }
  function review(action: ReviewAction) {
    if (live && action.type === 'status') {
      void saveStatus(action);
      return;
    }
    if (live && action.type === 'rate') {
      const versionId = media.find(asset => asset.id === action.assetId)?.versionId;
      const version = knownVersions.find(version => version.id === versionId && version.assetId === action.assetId);
      if (!version || ratingSaves.has(version.id)) return;
      // Capture identity and revision now, including each checked card in a multi-select action.
      const body = { assetId: action.assetId, versionId: version.id, rating: action.rating, expectedSourceRevision: version.source_revision ?? 0 };
      ratingSaves.add(version.id);
      void fetch('/api/owner-review', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
        .then(async response => {
          if (!response.ok) throw new Error(await response.text());
          const saved = await response.json();
          if (saved.versionId !== version.id) throw new Error('Rating response changed take');
          knownVersions = knownVersions.map(item => item.id === saved.versionId && (item.source_revision ?? 0) <= saved.source_revision ? { ...item, rating: saved.rating, source_revision: saved.source_revision } : item);
          liveReads.wrote();
        })
        .catch(cause => { feedback = `Rating was not saved: ${String(cause)}`; void refreshVersion(version.id); })
        .finally(() => ratingSaves.delete(version.id));
      return;
    }
    if (live && action.type === 'toggle-comment-complete') {
      void fetch(`/api/owner-comment/${action.commentId}/complete`, { method: 'POST' })
        .then(async response => { if (!response.ok) throw new Error(await response.text()); session = transitionReviewSession(session, action, localAccess); })
        .catch(cause => feedback = `Comment change was not saved: ${String(cause)}`);
      return;
    }
    if (live && (action.type === 'shortlist' || action.type === 'mark-viewed')) {
      const body = { assetId: action.assetId,
        ...(action.type === 'shortlist' ? { shortlisted: action.shortlisted } : {}),
        ...(action.type === 'mark-viewed' ? { viewed: true } : {}) };
      void fetch('/api/owner-review', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
        .then(async response => { if (!response.ok) throw new Error(await response.text()); liveReads.wrote(); session = transitionReviewSession(session, action, localAccess); })
        .catch(cause => feedback = `Review change was not saved: ${String(cause)}`);
      return;
    }
    session = transitionReviewSession(session, action, localAccess);
  }
  type FilterId = 'all' | 'selected' | VideoStatus;
  let query = $state(''), view = $state<'grid' | 'list' | 'table'>('grid');
  let mediaType = $state<WorkspaceMediaType | 'all'>('all');
  const defaultFilters = (): WorkspaceFilterState => ({ search: '', statuses: [], assetClasses: [], tags: [], selectedOnly: false, minRating: 0, hasComments: false, sort: 'default', groupBy: 'none' });
  let filters = $state<WorkspaceFilterState>(defaultFilters());
  const isProjectRoot = $derived(!activeFolderId && !activeCollectionId && !archived && mediaType === 'all' && !filters.selectedOnly && !filters.statuses.length);
  const showsProjectIdentity = $derived(!activeFolderId && !activeCollectionId && !archived);
  const filter = $derived<FilterId>(filters.selectedOnly ? 'selected' : filters.statuses.length === 1 ? filters.statuses[0] : 'all');
  let appearance = $state<AppearanceValue>(normalizeAppearance(null));
  let appearancePreferences: ReturnType<typeof createAppearancePreferences> | undefined;
  let checked = $state<SelectionState>({ ids: [], anchorId: null });
  async function deleteChecked(ids: string[]) {
    if (!projectOwnerAccess.isAdmin || !projectOwnerAccess.ownedProjectIds.includes(projectId)) throw new Error('Project owner required.');
    if (ids.some(id => !allAssets.some(asset => asset.id === id && asset.projectId === projectId))) throw new Error('Selection changed. Select the clips again.');
    if (live) {
      const response = await fetch('/api/owner-assets/delete', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({projectId,assetIds:ids}) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || 'Could not delete clips. Try again.');
      liveReads.wrote();
    }
    stopPreview();
    forgetAssets(ids);
    feedback = `${ids.length} ${ids.length === 1 ? 'clip deleted' : 'clips deleted'}.`;
  }
  /** Drops assets that no longer exist, with everything held about them. */
  function forgetAssets(ids: readonly string[]) {
    if (activeId && ids.includes(activeId)) select(null);
    const removed = new Set(ids);
    for (const asset of media.filter(asset => removed.has(asset.id))) {
      if (asset.url.startsWith('blob:')) URL.revokeObjectURL(asset.url);
      if (asset.poster?.startsWith('blob:')) URL.revokeObjectURL(asset.poster);
    }
    media = media.filter(asset => !removed.has(asset.id));
    for (const [versionId, draft] of versionDrafts) if (removed.has(draft.assetId)) versionDrafts.delete(versionId);
    for (const version of knownVersions) if (removed.has(version.assetId)) {
      versionReads.get(version.id)?.abort(); versionReads.delete(version.id); delete metadataSaves[version.id];
    }
    knownVersions = knownVersions.filter(version => !removed.has(version.assetId));
    processing = processing.filter(asset => !removed.has(asset.assetId));
    session = { ...session, assets: Object.fromEntries(Object.entries(session.assets).filter(([id]) => !removed.has(id))) };
    for (const id of removed) { delete selectedVersions[id]; delete currentOverrides[id]; }
    checked = transitionSelection(checked, { type:'reconcile', allIds:media.map(asset => asset.id) });
  }
  let player = $state<ReturnType<typeof Player>>();
  let preview = $state.raw<ShortlistPreview | null>(null);
  let loopPreview = $state(false), readySource = $state('');
  const shortlistIds = $derived(allAssets.filter(asset => asset.projectId === projectId && !asset.archived && asset.shortlisted).map(asset => asset.id));
  let currentTime = $state(0), pinTime = $state(true), feedback = $state('');
  let navOpen = $state(false), showInspector = $state(false);
  let focusedReview = $state(false);
  let inspectorTab = $state('notes');
  let compactInspector = $state(false);
  let notesTrigger = $state<HTMLButtonElement | null>(null);
  let explorerHeading = $state<HTMLHeadingElement>(), reviewHeading = $state<HTMLHeadingElement>();
  let projectHeading = $state<HTMLHeadingElement>();
  let restoringFromNavigation = false;
  const knownTags = $derived([...new Set(assets.flatMap(asset => asset.tags))]);
  let picker: HTMLInputElement;
  const thumbnails = createThumbnailExtractor({ concurrency: 2 });
  let disposed = false;
  let importJobs = $state.raw<readonly ImportJob[]>([]);
  type LiveUploadAttempt = { session?: { sessionId: string; url: string; posterUrl: string }; preview?: { blob: Blob; duration: number; sourceWidth: number; sourceHeight: number }; assetId?: string };
  const liveUploads = new Map<string, LiveUploadAttempt>();
  const importQueue = createImportQueue({
    prepare: prepareLocalImport,
    commit: (asset, target, signal, jobId) => live ? commitLiveImport(asset, target, signal, jobId) : commitImport(asset, target),
    release: asset => { URL.revokeObjectURL(asset.url); if (asset.poster) URL.revokeObjectURL(asset.poster); },
    onChange: jobs => {
      importJobs = jobs;
      if (live) for (const job of jobs) activityFeed.upsert({ id: `upload:${job.id}`, kind: 'upload', label: job.file.name,
        project: projects.find(project => project.id === job.target.projectId)?.name ?? 'Project', projectId: job.target.projectId,
        assetId: liveUploads.get(job.id)?.assetId, updatedAt: job.updatedAt,
        state: job.status === 'ready' ? 'complete' : job.status === 'preparing' ? 'running' : job.status,
        stage: job.status === 'ready' ? 'Uploaded · queued for ingest' : job.status === 'failed' ? 'Upload failed · retry this file in Imports' : job.status === 'cancelled' ? 'Upload cancelled' : job.status === 'queued' ? 'Waiting to upload' : job.stage ?? 'Preparing preview', progress: job.progress });
    },
    concurrency: 2
  });
  const coverRequests = new Map<string, symbol>();
  const identityRequests = new Map<string, symbol>();
  const active = $derived(assets.find(asset => asset.id === activeId));
  const activeMediaJob = $derived(processing.find(item => item.assetId === active?.id)?.job);
  const activeFolderScope = $derived(activeFolderId ? folderScopes.get(activeFolderId) : undefined);
  const folderAssets = $derived(activeFolderId ? assets.filter(asset => asset.folderId && activeFolderScope?.has(asset.folderId)) : assets);
  const scopedAssets = $derived(activeCollection?.sourceFolderId
    ? assets.filter(asset => asset.folderId === activeCollection.sourceFolderId)
    : folderAssets);
  // Inside a folder the default order is by code (natural sort), so shots read in order.
  const effectiveSort = $derived(filters.sort === 'default' ? (activeFolderId ? 'code' as const : 'newest' as const) : filters.sort);
  const visible = $derived(activeCollection && !collectionIsConfigured(activeCollection) ? [] : queryWorkspace(scopedAssets, {
    ...filters, sort: effectiveSort, search: query, shortlisted: filters.selectedOnly ? true : undefined,
    mediaTypes: mediaType === 'all' ? undefined : [mediaType]
  }));
  const groups = $derived(groupWorkspaceAssets(visible, filters.groupBy));
  const showCodeLegend = $derived(!!activeFolder?.locked || visible.some(asset => !!parseProductionCode(asset.assetCode)));
  const visibleIds = $derived(groups.flatMap(group => group.assets.map(asset => asset.id)));
  $effect(() => {
    const next = transitionSelection(checked, { type: 'reconcile', allIds: visibleIds });
    if (next !== checked) checked = next;
  });
  function checkAsset(id: string, event: MouseEvent, toggle = false) {
    checked = transitionSelection(checked, { type: 'click', id, visibleIds, shiftKey: event.shiftKey, metaKey: toggle || event.metaKey, ctrlKey: event.ctrlKey });
  }
  function batchReview(action: { type: 'status'; status: VideoStatus } | { type: 'rate'; rating: number } | { type: 'shortlist'; shortlisted: boolean }) {
    const ids = new Set(checked.ids.filter(id => visibleIds.includes(id)));
    for (const asset of assets) if (ids.has(asset.id)) review({ ...action, assetId: asset.id });
  }
  function batchTags(tags: string[], mode: 'add' | 'remove') {
    const ids = new Set(checked.ids.filter(id => visibleIds.includes(id)));
    media = media.map(asset => ids.has(asset.id) ? { ...asset, tags: updateTags(asset.tags, tags, mode) } : asset);
  }
  let metadataSaves = $state<Record<string, MetadataSaveState>>({});
  function updateAsset(id: string, fields: Partial<Pick<LocalAsset, 'assetClass' | 'assetCode' | 'tags' | 'duration' | 'width' | 'height' | 'fps' | 'codec' | 'metadata'>>) {
    const asset = media.find(item => item.id === id);
    if (fields.metadata && asset?.versionId && metadataSaves[asset.versionId]?.busy) return;
    if (fields.metadata && asset?.versionId) {
      metadataSaves[asset.versionId] = { busy: false, message: 'Unsaved changes' };
      selectedVersions[id] = asset.versionId;
      versionDrafts.set(asset.versionId, { assetId: id, metadata: fields.metadata, metadataUpdatedAt: asset.metadataUpdatedAt ?? null });
    }
    media = media.map(asset => asset.id === id ? { ...asset, ...fields } : asset);
  }
  type VersionDetails = { id: string; assetId: string; version: number; processingState: string; hasPoster: boolean; hasSprite?: boolean; sizeBytes: number; mimeType: string; excluded: boolean; metadata: unknown; metadataUpdatedAt: number | null; originalFilename?: string | null; rating?: number; source_revision?: number };
  function metadataForVersion(version: Pick<VersionDetails, 'id' | 'assetId' | 'metadata'>) {
    return displayVersionMetadata(version.metadata, importedMetadata, version.assetId, version.id, knownVersions);
  }
  let knownVersions = $state.raw<VersionDetails[]>([]);
  const ratingSaves = new Set<string>();
  let selectedVersions = $state<Record<string, string>>({});
  const destinationSelection = $derived((checked.ids.length ? checked.ids : active ? [active.id] : []).map(id => selectedVersions[id] && selectedVersions[id] !== "__current__" ? selectedVersions[id] : allAssets.find(asset => asset.id === id)?.versionId).filter((id):id is string => !!id));
  const versionDrafts = new Map<string, { assetId: string; metadata: ReviewAsset['metadata']; metadataUpdatedAt: number | null }>();
  const versionReads = new Map<string, AbortController>();
  async function refreshVersion(versionId: string, refreshMetadata = false, discardDraft = false) {
    if (metadataSaves[versionId]?.busy) return;
    if (versionReads.has(versionId)) {
      if (!refreshMetadata) return;
      versionReads.get(versionId)?.abort(); versionReads.delete(versionId);
    }
    const controller = new AbortController();
    versionReads.set(versionId, controller);
    const previousSaveState = metadataSaves[versionId];
    if (discardDraft) metadataSaves[versionId] = { busy: true, conflict: true, message: 'Reloading latest metadata…' };
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch('/api/owner-version-metadata?versionId=' + encodeURIComponent(versionId), { signal: controller.signal });
      if (response.status === 404 && !controller.signal.aborted) {
        media = media.map(item => item.versionId === versionId ? { ...item, url: '', poster: undefined, availability: 'error' } : item);
      }
      if (!response.ok) throw new Error('Could not refresh this version.');
      const version: VersionDetails = await response.json();
      if (controller.signal.aborted || version.id !== versionId || !media.some(item => item.id === version.assetId)) return;
      knownVersions = [...knownVersions.filter(item => item.id !== versionId), version];
      if (discardDraft) {
        versionDrafts.delete(versionId);
        metadataSaves[versionId] = { busy: false, message: 'Reloaded latest metadata' };
      }
      const draft = versionDrafts.get(versionId);
      const update = processing.find(item => item.assetId === version.assetId && item.versionId === versionId);
      media = media.map(item => item.id === version.assetId && item.versionId === versionId ? { ...item,
        metadata: draft ? draft.metadata : refreshMetadata || item.metadata === undefined ? metadataForVersion(version) : item.metadata,
        metadataUpdatedAt: draft ? draft.metadataUpdatedAt : refreshMetadata || item.metadata === undefined ? version.metadataUpdatedAt : item.metadataUpdatedAt,
        size: version.sizeBytes, sourceFile: versionedSourceFile(item.sourceFile, version.mimeType, version.originalFilename),
        type: version.mimeType.startsWith('image/') ? 'image' : 'video',
        url: version.processingState === 'ready' ? item.url || '/api/owner-media/' + item.id + '?versionId=' + versionId : '',
        poster: version.hasPoster && version.processingState === 'ready' ? item.poster || '/api/owner-poster/' + item.id + '?versionId=' + versionId : undefined,
        sprite: version.hasSprite && version.processingState === 'ready' ? item.sprite || '/api/owner-poster/' + item.id + '?variant=sprite&versionId=' + versionId : undefined,
        availability: version.processingState === 'ready' ? 'ready' : version.processingState === 'error' ? 'error' : 'running',
        ...(update?.ready ? { duration: update.duration, width: update.width, height: update.height } : {}),
      } : item);
    } catch (cause) {
      if (!controller.signal.aborted && media.some(item => item.versionId === versionId)) feedback = cause instanceof Error ? cause.message : 'Could not refresh this version.';
    } finally {
      clearTimeout(timeout);
      if (versionReads.get(versionId) === controller) versionReads.delete(versionId);
      if (discardDraft && metadataSaves[versionId]?.busy) metadataSaves[versionId] = previousSaveState ?? { busy: false, message: '' };
    }
  }
  // The saved current version (the pick); the displayed version follows whatever take is being reviewed.
  const savedPicks = $derived(new Map((data.snapshot?.assets ?? []).map(item => [item._id as string, item.currentVersionId as string | undefined])));
  // Make current is applied in place (no reload); a newer server update replaces the override.
  let currentOverrides = $state<Record<string, string>>({});
  function currentVersionOf(assetId: string) {
    if (!live) return localVersions[assetId]?.at(-1)?.versionId;
    return currentOverrides[assetId] ?? processing.find(item => item.assetId === assetId)?.versionId ?? savedPicks.get(assetId);
  }
  const versionOptions = $derived.by(() => {
    const byAsset = new Map<string, { id: string; version: number; excluded: boolean }[]>();
    for (const version of knownVersions) {
      const list = byAsset.get(version.assetId) ?? [];
      list.push({ id: version.id, version: version.version, excluded: version.excluded });
      byAsset.set(version.assetId, list);
    }
    for (const list of byAsset.values()) list.sort((a, b) => a.version - b.version);
    return byAsset;
  });
  const noVersions: { id: string; version: number; excluded: boolean }[] = [];
  function versionsOf(assetId: string) { return live ? versionOptions.get(assetId) ?? noVersions : (localVersions[assetId] ?? []).map(asset => ({ id: asset.versionId!, version: asset.versionNumber!, excluded: false })); }
  function chooseCardVersion(assetId: string, versionId: string) {
    if (!live) { const version = localVersions[assetId]?.find(asset => asset.versionId === versionId); if (version) media = media.map(asset => asset.id === assetId ? version : asset); return; }
    if (activeId !== assetId) select(assetId);
    selectAssetVersion(assetId, versionId);
  }
  let misfiledAssetId = $state<string | null>(null), misfiledOpen = $state(false);
  const misfiledAsset = $derived(misfiledAssetId ? allAssets.find(asset => asset.id === misfiledAssetId) : undefined);
  const misfiledShots = $derived(misfiledAsset ? allAssets.filter(asset => asset.projectId === misfiledAsset.projectId && asset.folderId === misfiledAsset.folderId && !asset.misfiled && !!parseProductionCode(asset.assetCode) && asset.type === misfiledAsset.type)
    .sort((a, b) => compareCodes(a.assetCode, b.assetCode)).map(asset => ({ value: asset.id, label: asset.assetCode })) : []);
  const misfiledFolders = $derived(misfiledAsset ? [{ value: '__root__', label: 'Project root' }, ...folderDestinations.filter(folder => folder.id !== misfiledAsset.folderId).map(folder => ({ value: folder.id, label: folder.title }))] : []);
  // Copy to folder: the checked assets, or the open asset; a version chosen in review is copied instead of the current one.
  let copyOpen = $state(false), copyIds = $state<string[]>([]);
  const copyFolders = $derived(folderDestinations.filter(folder => !projectFolders.find(item => item.id === folder.id)?.locked));
  function beginCopy(ids: readonly string[]) { copyIds = [...ids]; copyOpen = true; }
  async function copyToFolder(target: { folderId: string | null; newFolderTitle?: string }) {
    const versionIds = copyIds.map(id => selectedVersions[id] && selectedVersions[id] !== '__current__' ? selectedVersions[id] : '');
    await ownerAction('copyAssets', { projectId, folderId: target.folderId ?? '', assetIds: copyIds, versionIds, ...(target.newFolderTitle !== undefined ? { newFolderTitle: target.newFolderTitle } : {}) });
  }
  async function makeCurrentVersion(assetId: string, versionId: string) {
    try {
      await ownerAction('setCurrentVersion', { assetId, versionId }, false);
      currentOverrides[assetId] = versionId;
      const number = knownVersions.find(version => version.id === versionId)?.version;
      feedback = number ? `${formatVersion(number)} is now the current version.` : 'Current version changed.';
    }
    catch (cause) { feedback = cause instanceof Error ? cause.message : 'Could not change the current version.'; }
  }
  async function toggleVersionExcluded(versionId: string, excluded: boolean) {
    try {
      const response = await fetch('/api/owner-version-exclusion', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ versionId, excluded }) });
      if (!response.ok) throw new Error(`Could not ${excluded ? 'exclude' : 'restore'} this take (${response.status}).`);
      liveReads.wrote();
      knownVersions = knownVersions.map(version => version.id === versionId ? { ...version, excluded } : version);
    } catch (cause) { feedback = cause instanceof Error ? cause.message : 'Could not change this take.'; }
  }
  function selectAssetVersion(id: string, versionId: string) {
    selectedVersions[id] = versionId;
    if (versionId === '__current__') {
      const current = processing.find(item => item.assetId === id)?.versionId;
      if (!current) return;
      versionId = current;
    }
    const asset = media.find(item => item.id === id);
    const version = knownVersions.find(item => item.id === versionId && item.assetId === id);
    if (!asset || !version) return;
    player?.pause();
    const draft = versionDrafts.get(versionId);
    media = media.map(item => item.id === id ? { ...item,
      versionId, versionNumber: version.version, metadataUpdatedAt: draft ? draft.metadataUpdatedAt : version.metadataUpdatedAt ?? null,
      metadata: draft ? draft.metadata : metadataForVersion(version),
      url: version.processingState === 'ready' ? '/api/owner-media/' + id + '?versionId=' + versionId : '',
      poster: version.hasPoster && version.processingState === 'ready' ? '/api/owner-poster/' + id + '?versionId=' + versionId : undefined,
      sprite: version.hasSprite && version.processingState === 'ready' ? '/api/owner-poster/' + id + '?variant=sprite&versionId=' + versionId : undefined,
      availability: version.processingState === 'ready' ? 'ready' : version.processingState === 'error' ? 'error' : 'running',
      size: version.sizeBytes, sourceFile: versionedSourceFile(item.sourceFile, version.mimeType, version.originalFilename),
      type: version.mimeType.startsWith('image/') ? 'image' : 'video',
      duration: undefined, width: undefined, height: undefined, fps: undefined, codec: undefined,
    } : item);
    void refreshVersion(versionId, true);
  }
  async function saveVersionMetadata(id: string) {
    const asset = media.find(item => item.id === id);
    if (!asset?.versionId) throw new Error('Select a persisted version before saving.');
    const versionId = asset.versionId;
    if (metadataSaves[versionId]?.busy) return;
    versionReads.get(versionId)?.abort(); versionReads.delete(versionId);
    versionDrafts.set(versionId, { assetId: id, metadata: asset.metadata, metadataUpdatedAt: asset.metadataUpdatedAt ?? null });
    metadataSaves[versionId] = { busy: true, message: '' };
    let conflict = false;
    try {
      const metadata = normalizeCreativeMetadata(asset.metadata);
      const response = await fetch('/api/owner-version-metadata', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ versionId, expectedUpdatedAt: asset.metadataUpdatedAt ?? null,
          metadata }),
      });
      const result = await response.json();
      conflict = response.status === 409;
      if (!response.ok) throw new Error(result.message ?? 'Could not save version metadata. Your draft is retained.');
      versionReads.get(versionId)?.abort(); versionReads.delete(versionId);
      versionDrafts.delete(versionId);
      liveReads.wrote();
      knownVersions = knownVersions.map(item => item.id === versionId ? { ...item, metadata, metadataUpdatedAt: result.updatedAt, source_revision: result.source_revision ?? item.source_revision } : item);
      media = media.map(item => item.id === id && item.versionId === versionId ? { ...item, metadataUpdatedAt: result.updatedAt } : item);
      metadataSaves[versionId] = { busy: false, message: 'Saved' };
    } catch (cause) {
      metadataSaves[versionId] = { busy: false, conflict, message: cause instanceof Error ? cause.message : 'Could not save. Your draft is retained.' };
      throw cause;
    }
  }
  async function reloadVersionMetadata(id: string) {
    const versionId = media.find(item => item.id === id)?.versionId;
    if (versionId) await refreshVersion(versionId, true, true);
  }
  const referenceImages = $derived.by(() => {
    const projectImages = new Map((data.snapshot?.assets ?? []).filter(item => item.projectId === projectId).map(item => [item._id, item]));
    return (data.snapshot?.versions ?? []).flatMap(version => {
      const image = projectImages.get(version.assetId);
      if (!image || version.processingState !== 'ready' || !version.mimeType.startsWith('image/')) return [];
      return [{ versionId: version._id, label: (image.assetCode ?? image.title) + ' · V' + version.version, url: '/api/owner-media/' + image._id + '?versionId=' + version._id }];
    });
  });
  const reviewCounts = $derived.by(() => {
    const counts = { awaiting_review: 0, needs_changes: 0, approved: 0 };
    for (const asset of assets) {
      if (asset.status === 'awaiting_review' || asset.status === 'needs_changes' || asset.status === 'approved') counts[asset.status]++;
    }
    return counts;
  });
  async function ownerAction(action: string, fields: Record<string, string | readonly string[]>, reload = true) {
    const form = new FormData();
    for (const [key, value] of Object.entries(fields)) { if (typeof value === 'string') form.set(key, value); else for (const item of value) form.append(key, item); }
    const response = await fetch(`/studio?/${action}`, { method: 'POST', body: form });
    if (!response.ok) throw new Error(`Could not save ${action} (${response.status}).`);
    liveReads.wrote();
    if (reload) location.reload();
  }
  async function retryMediaJob(jobId: string) {
    const response = await fetch(`/api/media-jobs/${encodeURIComponent(jobId)}/retry`, { method: 'POST' });
    if (!response.ok) { feedback = `Could not retry processing (${response.status}).`; return; }
    processingObserver?.refresh();
  }
  async function uploadOriginal(file: File, destination: { projectId: string; folderId: string | null; assetId?: string; confirmedAssetCode?: string }, report: (stage: string, progress?: number) => void, signal: AbortSignal, attempt: LiveUploadAttempt) {
    const isImage = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(file.type);
    if (!file.type.startsWith('video/') && !isImage) throw new Error('Choose a video or a JPEG, PNG, WebP or AVIF image.');
    feedback = `Preparing preview for ${file.name}…`;
    report('Preparing preview');
    const preview = attempt.preview ??= isImage ? await imageUploadPreview(file) : await thumbnails.extract(file);
    signal.throwIfAborted();
    feedback = `Uploading ${file.name}…`;
    let completed = false;
    if (attempt.session) {
      const renewed = await fetch('/api/uploads/renew', { method: 'POST', signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId: attempt.session.sessionId }) });
      if (renewed.status === 409) {
        const cancelled = await fetch('/api/uploads/cancel', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId: attempt.session.sessionId }) });
        if (!cancelled.ok) throw new Error('This upload may still be verifying. Wait briefly, then retry this file.');
        const result = await cancelled.json();
        if (result.complete) completed = true;
        else if (result.cancelled) attempt.session = undefined;
        else throw new Error('Could not confirm this upload state. Retry this file.');
      }
      else { if (!renewed.ok) throw new Error('Could not resume this upload. Check your sign-in and retry.'); const value = await renewed.json(); completed = !!value.complete; if (!completed) attempt.session = value; }
    }
    if (!attempt.session) {
      const begin = await fetch('/api/uploads/begin', { method: 'POST', signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...destination, name: file.name, type: file.type, size: file.size }) });
      if (!begin.ok) { const detail = await begin.json().catch(() => null); throw new Error(detail?.error ?? 'Could not start this upload. Check the destination and file size before retrying.'); }
      attempt.session = await begin.json();
    }
    const session = attempt.session!;
    try {
      if (!completed) {
        report('Uploading original', 0);
        await uploadWithProgress(session.url, file, percent => report('Uploading original', percent), signal);
        report('Uploading preview');
        const posterPut = await fetch(session.posterUrl, { method: 'PUT', signal, headers: { 'content-type': 'image/jpeg' }, body: preview.blob });
        if (!posterPut.ok) throw new Error(`Storage rejected the preview (${posterPut.status}).`);
      }
      signal.throwIfAborted();
      feedback = `Verifying ${file.name}…`; report('Verifying upload');
      const finish = await fetch('/api/uploads/complete', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId: session.sessionId, posterSizeBytes: preview.blob.size, durationSec: preview.duration, width: preview.sourceWidth, height: preview.sourceHeight }) });
      if (!finish.ok) throw new Error('Could not verify this upload. Retry this file to check its existing session.');
      return await finish.json();
    } catch (cause) {
      if (signal.aborted) {
        const cancelled = await fetch('/api/uploads/cancel', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId: session.sessionId }) });
        if (cancelled.ok) {
          const result = await cancelled.json();
          if (result.cancelled) attempt.session = undefined;
          else if (result.complete) {
            const receipt = await fetch('/api/uploads/complete', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId: session.sessionId }) });
            if (receipt.ok) return await receipt.json();
          }
        }
      }
      throw cause;
    }
  }
  async function commitLiveImport(local: LocalAsset, target: ImportTarget, signal: AbortSignal, jobId: string) {
    const attempt = liveUploads.get(jobId) ?? {};
    liveUploads.set(jobId, attempt);
    const result = await uploadOriginal(local.sourceFile, { projectId: target.projectId, folderId: target.folderId ?? null, assetId: target.assetId, confirmedAssetCode: target.confirmedAssetCode }, (stage, progress) => importQueue.update(jobId, { stage, progress, canCancel: stage !== 'Verifying upload' }), signal, attempt);
    liveReads.wrote();
    if (!result.asset) throw new Error('Upload is saved. Retry to refresh its receipt.');
    attempt.assetId = result.assetId;
    const descriptor = result.asset;
    const previousProcessing = processing.find(item => item.assetId === descriptor.id);
    const update: ProcessingUpdate = { assetId: descriptor.id, versionId: descriptor.versionId ?? null, versionNumber: previousProcessing ? previousProcessing.versionNumber + (previousProcessing.versionId === descriptor.versionId ? 0 : 1) : 1, updatedAt: Date.now(), ready: local.type === 'image', hasPoster: true };
    if (!media.some(asset => asset.id === descriptor.id)) {
      const previousActive = activeId;
      organization = { ...organization, placements: { ...organization.placements, [descriptor.id]: { projectId: target.projectId, ...(descriptor.folderId ? { folderId: descriptor.folderId } : {}) } } };
      media = [...media, { ...descriptor, projectId: target.projectId, url: processingSource(update), poster: processingPoster(update), type: local.type, sourceFile: { name: local.sourceFile.name, type: local.sourceFile.type }, tags: [], availability: processingAvailability(update) }];
      processing = [...processing, update];
      review({ type: 'add-assets', assets: [{ id: descriptor.id }] });
      review({ type: 'select', assetId: previousActive });
    } else {
      // Follow Latest while retaining an explicitly selected historical version.
      applyProcessing([update]);
    }
    URL.revokeObjectURL(local.url); if (local.poster) URL.revokeObjectURL(local.poster);
    processingObserver?.refresh();
    feedback = `${local.sourceFile.name} uploaded privately.`;
  }
  function queueReplacement(file: File, replacementProjectId: string, assetId: string) {
    const asset = media.find(asset => asset.id === assetId && organization.placements[assetId]?.projectId === replacementProjectId);
    if (!asset) { feedback = 'This asset is no longer available. Refresh the project before replacing it.'; return; }
    const target: ImportTarget = { projectId: replacementProjectId, assetId, dateKey: '', assetClass: 'VID' };
    void requestIntake([file], target, assetId);
  }
  async function imageUploadPreview(file: File) {
    const url = URL.createObjectURL(file);
    try {
      const image = new window.Image();
      image.src = url;
      await image.decode();
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 1280 / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Could not prepare the image preview.');
      context.fillStyle = '#090b0c'; context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not prepare the image preview.')), 'image/jpeg', .86));
      return { blob, duration: 0, sourceWidth: image.naturalWidth, sourceHeight: image.naturalHeight };
    } finally { URL.revokeObjectURL(url); }
  }
  function showInScope(target: ImportTarget) {
    const folders = folderAncestors(organization.folders, target.folderId).reverse();
    const showId = folders.find(folder => folder.showId)?.showId ?? projects.find(project => project.id === target.projectId)?.showId;
    return shows.find(show => show.id === showId);
  }
  function localShow(title: string, designation: string) {
    if (!designation) return undefined;
    if (designation !== 'new') return designation;
    const existing = shows.find(show => show.title.trim().toLocaleLowerCase('en') === title.trim().toLocaleLowerCase('en'));
    if (existing) return existing.id;
    const show = { id: crypto.randomUUID(), title, abbreviation: allocateShowAbbreviation(title, new Set(shows.map(show => show.abbreviation))) };
    shows = [...shows, show]; return show.id;
  }
  const uploadIntake = createUploadIntake({
    kind: file => new Promise(resolve => uploadQuestion = { file, resolve: kind => { uploadQuestion = null; resolve(kind); } }),
    propose: async (target, kind, count) => {
      if (live) {
        const response = await fetch('/api/uploads/propose', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ projectId: target.projectId, folderId: target.folderId, kind, count }) });
        if (!response.ok) throw new Error('Could not propose names; check the destination and retry.');
        return (await response.json()).codes;
      }
      const show = showInScope(target);
      if (!show) throw new Error('Choose a Show destination before naming a deliverable.');
      const used = new Set([...allAssets.map(asset => asset.assetCode), ...importJobs.flatMap(job => job.status !== 'cancelled' && job.target.confirmedAssetCode ? [job.target.confirmedAssetCode] : [])]);
      const context = wholeWorkContext(folderAncestors(organization.folders, target.folderId).reverse());
      return proposeDeliverableCodes(show.abbreviation, used, kind, count, context);
    },
    confirm: (rows, assets) => new Promise(resolve => uploadPreview = { rows, assets, card: !!rows[0]?.target.assetId, resolve: rows => { uploadPreview = null; resolve(rows); } }),
    enqueue: requests => importQueue.enqueue(requests),
  });
  async function requestIntake(files: readonly File[], target: ImportTarget, cardId?: string) {
    if (intakeBusy) { feedback = 'Finish or cancel the current upload confirmation first.'; return; }
    intakeBusy = true;
    try {
      const targets = allAssets.filter(asset => asset.projectId === target.projectId && !['archived', 'omitted'].includes(asset.status) && (!asset.availability || asset.availability === 'ready')).map(asset => ({ id: asset.id, code: asset.assetCode, nextVersion: Math.max(0, ...versionsOf(asset.id).map(version => version.version), asset.versionNumber ?? 1) + 1, type: asset.type }));
      const card = cardId ? targets.find(asset => asset.id === cardId) : undefined;
      if (cardId && !card) throw new Error('This version target is not ready or available.');
      uploadDestination = `${projects.find(project => project.id === target.projectId)?.name ?? 'Project'} / ${target.folderId ? folderPath(organization.folders, target.folderId) : card ? card.code : 'Root'}`;
      const locked = folderAncestors(organization.folders, target.folderId).some(folder => folder.locked);
      await uploadIntake.request(files, target, card, !!showInScope(target) && !locked, targets);
    } catch (cause) { feedback = cause instanceof Error ? cause.message : 'Could not confirm this upload.'; }
    finally { intakeBusy = false; }
  }
  function importFiles(files: FileList | readonly File[] | null) {
    if (!files?.length) return;
    if (project.archived) { feedback = 'Restore this project before adding media.'; return; }
    if (live) {
      if (projectId === '__empty__') { feedback = 'Create a project before adding media.'; projectDialog = true; return; }
      const target: ImportTarget = { projectId, folderId: importOptions.folderId ?? undefined, dateKey: '', assetClass: importOptions.assetClass };
      void requestIntake(Array.from(files), target);
      return;
    }
    const today = new Date();
    const dateKey = `${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, '0')}${String(today.getDate()).padStart(2, '0')}`;
    const target: ImportTarget = { projectId, folderId: importOptions.folderId ?? undefined, dateKey, assetClass: importOptions.assetClass };
    const destinationLabel = target.folderId ? `${project.name} / ${folderPath(projectFolders, target.folderId)}` : project.name;
    importOrigins.set(target, navigationRevision);
    void requestIntake(Array.from(files), target);
  }
  function commitImport(asset: LocalAsset, target: ImportTarget) {
    if (disposed) throw new Error('The workspace is closed.');
    if (media.some(item => item.id === asset.id)) throw new Error('This import is already in the workspace.');
    if (asset.type === 'image') asset.assetClass = target.assetClass === 'VID' ? 'IMG' : target.assetClass;
    const sequenceKey = 'review-room:v1su4:next-asset-number';
    const previous = Number(localStorage.getItem(sequenceKey)) || 1;
    const highest = allAssets.reduce((max, item) => Math.max(max, Number(item.assetCode.match(/_(\d+)$/)?.[1]) || 0), 0);
    const number = Math.max(previous, highest + 1);
    if (!Number.isSafeInteger(number)) throw new Error('Asset sequence exhausted.');
    localStorage.setItem(sequenceKey, String(number + 1));
    asset.assetCode = target.confirmedAssetCode ?? `${asset.assetClass}_${target.dateKey}_${String(number).padStart(5, '0')}`;
    asset.name = asset.assetCode;
    asset.versionId = crypto.randomUUID(); asset.versionNumber = 1;
    if (target.assetId) {
      const previous = media.find(item => item.id === target.assetId);
      if (!previous) throw new Error('Version target unavailable.');
      asset.id = previous.id; asset.assetCode = previous.assetCode; asset.name = previous.name;
      asset.versionNumber = Math.max(...(localVersions[previous.id] ?? [previous]).map(item => item.versionNumber ?? 1)) + 1;
      localVersions = { ...localVersions, [asset.id]: [...(localVersions[asset.id] ?? [previous]), asset] };
      media = media.map(item => item.id === asset.id ? asset : item); prepareImportedPoster(asset); return;
    }
    localVersions = { ...localVersions, [asset.id]: [asset] };
    const next = transitionFolderState(organization, {
      type: 'register', projectId: target.projectId, assetIds: [asset.id], folderId: target.folderId
    }, folderAccess);
    const previousActive = activeId;
    const enterImportedFolder = projectId === target.projectId && importOrigins.get(target) === navigationRevision && !previousActive;
    organization = next;
    media = [...media, asset];
    review({ type: 'add-assets', assets: [asset] });
    review({ type: 'select', assetId: previousActive });
    // An import must not move someone who has since navigated to another project or review.
    if (enterImportedFolder) { const folderId = next.placements[asset.id].folderId; if (folderId) openRealFolder(target.projectId, folderId); else openFolder(target.projectId, 'all'); }
    prepareImportedPoster(asset);
  }
  function prepareImportedPoster(asset: LocalAsset) {
    if (asset.type === 'video') {
      void thumbnails.extract(asset.sourceFile).then(({ blob, duration, sourceWidth, sourceHeight }) => {
        if (disposed) return;
        const poster = URL.createObjectURL(blob);
        const update = { poster, duration, width: sourceWidth, height: sourceHeight };
        localVersions = { ...localVersions, [asset.id]: (localVersions[asset.id] ?? []).map(item => item.versionId === asset.versionId ? { ...item, ...update } : item) };
        media = media.map(item => item.id === asset.id && item.versionId === asset.versionId ? { ...item, ...update } : item);
      }).catch(() => { /* Native playback remains available if a poster cannot be generated. */ });
    }
  }
  function dragFiles(event: DragEvent) {
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault(); event.dataTransfer.dropEffect = 'copy';
  }
  function dropFiles(event: DragEvent) {
    if (!event.dataTransfer?.files.length) return;
    event.preventDefault(); event.stopPropagation();
    const element = event.target instanceof Element ? event.target.closest('[data-upload-asset-id]') : null;
    const assetId = element?.getAttribute('data-upload-asset-id');
    if (assetId) { void requestIntake(Array.from(event.dataTransfer.files), { projectId, assetId, dateKey: '', assetClass: importOptions.assetClass }, assetId); return; }
    importFiles(event.dataTransfer.files);
  }

  function select(id: string | null) {
    if (id === null) focusedReview = false;
    cancelOrderedStart();
    stopPreview();
    if (id === activeId) return;
    phoneReviewTab = 'media';
    navigationRevision += 1;
    inboxSeek = null; readySource = '';
    review({ type: 'select', assetId: id });
    currentTime = 0;
  }
  async function openReview(id: string, event: MouseEvent) {
    select(id);
    if (event.detail >= 2 && !phoneViewport.current) focusedReview = true;
    // Keyboard and assistive activation enter the newly opened review; pointer browsing stays put.
    if (phoneViewport.current || event.detail === 0 || event.detail >= 2) {
      await tick();
      if (activeId === id) {
        if (phoneViewport.current) { window.scrollTo(0, 0); reviewHeading?.focus({ preventScroll: true }); }
        else reviewHeading?.focus();
      }
    }
  }
  async function returnToFolder() {
    focusedReview = false;
    await tick();
    const card = activeId ? document.querySelector<HTMLButtonElement>(`button[data-asset-id="${CSS.escape(activeId)}"]`) : null;
    if (card?.getClientRects().length) card.focus();
    else explorerHeading?.focus();
  }
  async function closeReview() {
    const previous = activeId;
    select(null);
    await tick();
    if (activeId !== null) return;
    const card = previous ? document.querySelector<HTMLButtonElement>(`button[data-asset-id="${CSS.escape(previous)}"]`) : null;
    if (card?.getClientRects().length) card.focus();
    else explorerHeading?.focus();
  }
  function stopPreview() {
    if (preview) { preview = null; player?.pause(); }
  }
  function applyPreview(next: ShortlistPreview | null) {
    if (!next) { stopPreview(); return; }
    if (activeId !== next.currentId) readySource = '';
    review({ type: 'select', assetId: next.currentId });
    currentTime = 0; preview = next;
  }
  function startPreview() {
    const ids = [...shortlistIds];
    const alreadyReady = readySource;
    const firstSource = allAssets.find(asset => asset.id === ids[0])?.url;
    openFolder(projectId, 'selected');
    applyPreview(startShortlistPreview(ids));
    // Svelte keeps the existing media node when the final selection is unchanged.
    if (firstSource === alreadyReady) readySource = alreadyReady;
  }
  function advancePreview(source: string) {
    if (!preview || active?.url !== source || active.id !== preview.currentId) return;
    applyPreview(advanceShortlistPreview(preview, shortlistIds, loopPreview));
  }
  function previewFailed(source: string) {
    if (orderedStart?.source === source) cancelOrderedStart();
    if (!preview || active?.url !== source) return;
    stopPreview(); feedback = 'Preview stopped because this media could not be loaded.';
  }
  function mediaReady(source: string) {
    readySource = source; applyInboxSeek(source);
    const request = orderedStart;
    if (!request || request.source !== source) return;
    if (reviewPlaybackMode !== 'order' || activeId !== request.id || !visibleIds.includes(request.id) || preview) {
      cancelOrderedStart(); return;
    }
    void player?.playFromStart(source).then(started => {
      if (orderedStart !== request) return;
      orderedStart = null;
      if (!visibleIds.includes(request.id)) player?.pause();
      else if (!started) feedback = 'Playback paused. Press Play to continue.';
    });
  }
  $effect(() => {
    const eligible = shortlistIds;
    if (preview && !eligible.includes(preview.currentId)) {
      untrack(() => { if (preview) applyPreview(advanceShortlistPreview(preview, eligible, loopPreview)); });
    }
  });
  $effect(() => {
    const run = preview;
    const source = readySource;
    if (!run || !source) return;
    // Metadata and review edits must not restart a running preview.
    return untrack(() => {
      if (!active || active.id !== run.currentId || active.url !== source) return;
      if (active.type === 'image') {
        const timer = setTimeout(() => { if (preview === run) advancePreview(source); }, 2500);
        return () => clearTimeout(timer);
      }
      void player?.playFromStart(source).then(started => {
        if (!started && preview === run) {
          stopPreview(); feedback = 'Preview stopped. Press Play to review this clip, or try Preview shortlist again.';
        }
      });
    });
  });
  function navigate(direction: -1 | 1) {
    const next = stepInList(visibleIds, activeId, direction);
    if (next && next !== activeId) select(next);
  }
  async function mediaKeydown(event: KeyboardEvent) {
    if (focusedReview && event.key === 'Escape' && !event.defaultPrevented
      && event.target instanceof HTMLElement && !event.target.closest('input, textarea, [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]')) {
      event.preventDefault(); void returnToFolder(); return;
    }
    if (project.archived || event.defaultPrevented || event.isComposing
      || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
      || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight' && event.key !== ' ')) return;
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    // Portal overlays and navigation own their keyboard focus. Only the workspace browses media.
    if (target !== document.body && !target.closest('main')) return;
    if (target.isContentEditable || target.closest('input, textarea, select, [contenteditable], [role="slider"], [role="separator"], [role="tablist"], [role="menu"], [role="listbox"], [role="combobox"], [role="tree"], [role="application"], [role="dialog"], [role="alertdialog"]')) return;
    const opener = target.closest('button[data-asset-id], button.card-name');
    if (event.key === ' ') {
      if (!player || active?.type !== 'video') return;
      // Only override native button activation on the already open video.
      const control = target.closest('button, a, summary, [role="button"], [role="checkbox"], [role="radio"], [role="switch"]');
      if (control && opener?.closest('[data-upload-asset-id]')?.getAttribute('data-upload-asset-id') !== active.id) return;
      event.preventDefault();
      if (!event.repeat) void player.toggle();
      return;
    }
    const next = stepInList(visibleIds, activeId, event.key === 'ArrowRight' ? 1 : -1);
    if (next && next !== activeId) {
      event.preventDefault(); select(next);
      if (opener) {
        await tick();
        if (activeId === next && document.activeElement === opener) {
          document.querySelector<HTMLButtonElement>(`button[data-asset-id="${CSS.escape(next)}"]`)?.focus();
        }
      }
    }
  }
  function updateDraft(body: string) {
    if (!active) return;
    review({ type: 'draft', assetId: active.id, body, timecodeSec: active.draft.body ? active.draft.timecodeSec : pinTime && active.type === 'video' ? currentTime : null });
  }
  function comment() {
    if (!active?.draft.body.trim()) return;
    if (live) {
      const assetId = active.id;
      const body = active.draft.body;
      const timecodeSec = active.draft.timecodeSec;
      void fetch('/api/owner-comment', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ assetId, body, timecodeSec }) })
        .then(async response => {
          if (!response.ok) throw new Error(await response.text());
          const saved = await response.json();
          review({ type: 'publish-comment', assetId, commentId: saved.id, author: { name: 'Owner', role: 'admin' }, createdAt: Date.now() });
        }).catch(cause => feedback = `Comment was not saved: ${String(cause)}`);
      return;
    }
    review({ type: 'publish-comment', assetId: active.id, commentId: crypto.randomUUID(), author: { name: 'You', role: 'admin' }, createdAt: Date.now() });
  }
  function openFolder(id: string, collection: 'all' | 'video' | 'image' | 'selected') {
    if (!activeProjects.some(item => item.id === id)) return;
    select(null);
    projectId = id;
    if (appearancePreferences) appearance = appearancePreferences.load(id);
    activeCollectionId = null; activeFolderId = null; archived = false; importOptions.folderId = null;
    mediaType = collection === 'video' || collection === 'image' ? collection : 'all';
    filters = { ...defaultFilters(), selectedOnly: collection === 'selected' };
    query = ''; checked = transitionSelection(checked, { type: 'clear' });
    navigationRevision += 1; navOpen = false; feedback = '';
  }
  function focusInboxDestination() {
    if (!notesTrigger?.getClientRects().length) return false;
    if (phoneViewport.current) { window.scrollTo(0, 0); notesTrigger.focus({ preventScroll: true }); }
    else notesTrigger.focus();
    return true;
  }
  function openInboxNote(note: FeedbackNote) {
    const asset = allAssets.find(item => item.id === note.assetId && item.projectId === note.projectId && !item.archived);
    if (!asset || !inbox.some(group => group.comments.some(item => item.commentId === note.commentId && item.assetId === note.assetId))) return;
    const sameAsset = activeId === asset.id;
    openFolder(asset.projectId, 'all');
    activeFolderId = asset.folderId ?? null;
    importOptions.folderId = activeFolderId;
    select(asset.id); showInspector = true; inspectorTab = 'notes';
    if (phoneViewport.current) { phoneReviewTab = 'notes'; phoneToolsOpen = false; }
    if (asset.type === 'video' && note.timecodeSec !== null) {
      inboxSeek = { assetId: asset.id, time: note.timecodeSec };
      if (sameAsset && player?.seek(note.timecodeSec)) inboxSeek = null;
    }
  }
  // The address (?project=&folder=&asset=&version=&t=) follows what is open, so a link or a reload lands on the same thing.
  let addressLive = $state(false);
  let addressSeek: { assetId: string; t: number } | null = null;
  let addressTurn = 0;
  /** Opens what the address names once the workspace data is loaded: project, folder, asset, version, then an optional seek. */
  function applyAddress() {
    const target = resolveWorkspaceAddress(parseWorkspaceAddress(location.search), {
      projects, folders: organization.folders, versions: knownVersions,
      assets: (data.snapshot?.assets ?? []).map(item => ({ id: item._id, projectId: item.projectId, folderId: item.folderId, code: item.assetCode, archived: item.status === 'archived', copy: !!item.copiedFromAssetId })),
    });
    if (target.projectId) {
      openFolder(target.projectId, 'all');
      activeFolderId = target.folderId; importOptions.folderId = target.folderId;
      if (target.assetId) {
        select(target.assetId);
        if (target.versionId) selectAssetVersion(target.assetId, target.versionId);
        if (target.t !== null) {
          addressSeek = { assetId: target.assetId, t: target.t };
          if (media.find(item => item.id === target.assetId)?.type === 'video') inboxSeek = { assetId: target.assetId, time: target.t };
        }
      }
    }
    addressLive = true;
  }
  function writeAddress(address: WorkspaceAddress) {
    const turn = ++addressTurn;
    // Shallow routing: the server load does not depend on the URL, so the snapshot is not refetched.
    // Deferred a tick because the first write is asked for while the router is still starting.
    void tick().then(() => {
      if (turn !== addressTurn || disposed) return;
      const search = workspaceSearch(location.search, address);
      if (search === location.search) return;
      try { replaceState(location.pathname + search + location.hash, page.state); }
      catch { /* The router is not ready; the next change writes the address. */ }
    });
  }
  $effect(() => {
    if (!addressLive) return;
    if (addressSeek && addressSeek.assetId !== activeId) addressSeek = null;
    const chosen = activeId ? selectedVersions[activeId] : undefined;
    const pinned = chosen && chosen !== '__current__' ? chosen : undefined;
    const number = pinned ? knownVersions.find(version => version.id === pinned)?.version : undefined;
    const open = projectId !== '__empty__' && projects.some(item => item.id === projectId && !item.archived);
    writeAddress(open ? { project: projectId, folder: activeFolderId ?? undefined, asset: activeId ?? undefined,
      version: number ? formatVersion(number) : pinned, t: addressSeek?.t } : {});
  });
  function applyInboxSeek(source: string) {
    if (!inboxSeek || active?.id !== inboxSeek.assetId || active.url !== source) return;
    if (player?.seek(inboxSeek.time)) inboxSeek = null;
  }
  function toggleInboxNote(note: FeedbackNote) {
    if (!inbox.some(group => group.comments.some(item => item.commentId === note.commentId && item.assetId === note.assetId))) return;
    review({ type: 'toggle-comment-complete', assetId: note.assetId, commentId: note.commentId, actorId: 'local-reviewer', at: Date.now() });
  }
  const locationName = $derived(archived ? 'Archived' : activeCollection?.title ?? (mediaType === 'video' ? 'Videos' : mediaType === 'image' ? 'Images' : filter === 'selected' ? 'Shortlist' : activeFolder?.title ?? project.name));
  function changeCollections(action: CollectionAction) { collections = transitionCollectionState(collections, action, collectionAccess, organization.folders); }
  function openCollection(id: string, collectionId: string) {
    const collection = collections.collections.find(item => item.id === collectionId && item.projectId === id);
    if (!collection) return;
    openFolder(id, 'all');
    activeCollectionId = collectionId;
    filters = collection.filters ? { ...collection.filters } : defaultFilters();
    query = filters.search;
    mediaType = collection.mediaType ?? 'all';
  }
  function createCollection(title: string) {
    const id = crypto.randomUUID();
    changeCollections({ type: 'create', id, projectId, title });
    openCollection(projectId, id);
  }
  function saveCollection(collectionId: string, sourceFolderId: string | undefined) {
    changeCollections({ type: 'settings', collectionId, sourceFolderId, filters: { ...filters, search: query }, mediaType: mediaType === 'all' ? undefined : mediaType });
    feedback = 'Collection rules saved for this session.';
  }
  function removeCollection(collectionId: string) {
    changeCollections({ type: 'remove', collectionId });
    if (activeCollectionId === collectionId) openFolder(projectId, 'all');
    feedback = 'Collection deleted. Your media is unchanged.';
  }
  function organize(action: FolderAction) { organization = transitionFolderState(organization, action, folderAccess); }
  function openRealFolder(id: string, folderId: string) { openFolder(id, 'all'); activeFolderId = folderId; importOptions.folderId = folderId; }
  function openScopedCollection(collection: 'all' | 'video' | 'image' | 'selected') {
    const folderId = activeFolderId; openFolder(projectId, collection);
    activeFolderId = folderId; importOptions.folderId = folderId;
  }
  function openProject(id: string) { openFolder(id, 'all'); }
  async function editProject(id: string) {
    openProject(id);
    if (phoneViewport.current) phoneToolsOpen = true;
    await tick();
    identityDialogOpen = true;
  }
  function openArchived(id: string) { openFolder(id, 'all'); archived = true; }
  async function createFolder(title: string, designation = '') {
    if (live) { await ownerAction('createFolder', { projectId, title, isShow: String(designation === 'new'), ...(designation && designation !== 'new' ? { showId: designation } : {}), ...(activeFolderId ? { parentFolderId: activeFolderId } : {}) }); return; }
    const id = crypto.randomUUID();
    organize({ type: 'create', id, projectId, title, parentFolderId: activeFolderId ?? undefined, showId: localShow(title, designation) });
    openRealFolder(projectId, id);
  }
  async function renameFolder(folderId: string, title: string) {
    if (live) { await ownerAction('renameFolder', { folderId, title }); return; }
    organize({ type: 'rename', folderId, title });
  }
  async function setFolderCover(folderId: string, file: File | null) {
    if (file && !file.type.startsWith('image/')) throw new Error('Choose an image for the folder cover.');
    const request = Symbol();
    coverRequests.set(folderId, request);
    let url: string | undefined;
    try {
      if (file) {
        const source = URL.createObjectURL(file);
        try {
          const image = new window.Image();
          image.src = source;
          await image.decode();
          const scale = Math.min(1, 512 / Math.max(image.naturalWidth, image.naturalHeight));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
          canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
          const context = canvas.getContext('2d');
          if (!context) throw new Error('Image preview is unavailable.');
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(result => result ? resolve(result) : reject(new Error('Could not prepare the cover.')), 'image/webp', 0.85));
          url = URL.createObjectURL(blob);
        } catch {
          throw new Error('This image could not be opened. Choose another image.');
        } finally { URL.revokeObjectURL(source); }
      }
      if (disposed || coverRequests.get(folderId) !== request) throw new Error('This cover request is no longer active.');
      const previous = organization.folders.find(folder => folder.id === folderId)?.coverImageUrl;
      organize({ type: 'cover-image', folderId, url });
      if (previous) URL.revokeObjectURL(previous);
    } catch (cause) {
      if (url) URL.revokeObjectURL(url);
      throw cause;
    } finally {
      if (coverRequests.get(folderId) === request) coverRequests.delete(folderId);
    }
  }
  async function removeFolder(folderId: string, disposition: 'move_to_root' | 'archive_assets') {
    if (live) { await ownerAction('removeFolder', { folderId, assetDisposition: disposition }); return; }
    const previous = organization.folders.find(folder => folder.id === folderId)?.coverImageUrl;
    organize({ type: 'remove', folderId, disposition });
    coverRequests.delete(folderId);
    if (previous) URL.revokeObjectURL(previous);
    if (activeFolderId === folderId) openFolder(projectId, 'all');
  }
  let moveBusy = $state(false);
  async function moveFolder(folderId: string, parentFolderId: string | null) {
    if (live) { await ownerAction('moveFolder', { folderId, parentFolderId: parentFolderId ?? '' }); return; }
    organize({ type: 'reparent', folderId, parentFolderId: parentFolderId ?? undefined });
  }
  const foldersOf = (id: string) => organization.folders.filter(folder => folder.projectId === id);
  const canManageFoldersIn = (id: string) => folderAccess.isAdmin && folderAccess.editableProjectIds.includes(id) && activeProjects.some(item => item.id === id);
  function moveFolderInTree(id: string, folderId: string, parentFolderId: string | null) {
    if (!canManageFoldersIn(id) || !canDropFolder(foldersOf(id), folderId, parentFolderId)) return;
    const title = organization.folders.find(folder => folder.id === folderId)?.title ?? 'Folder';
    const parent = parentFolderId ? organization.folders.find(folder => folder.id === parentFolderId)?.title : undefined;
    void moveFolder(folderId, parentFolderId).then(() => { feedback = `Moved ${title} to ${parent ?? 'the project root'}.`; }).catch(cause => { feedback = cause instanceof Error ? cause.message : 'Could not move the folder.'; });
  }
  async function moveAssets(assetIds: readonly string[], folderId: string | null) {
    if (!assetIds.length) return;
    if (moveBusy) throw new Error('A media move is already in progress.');
    if (live) {
      moveBusy = true;
      const sourceProjectId = projectId;
      const sourceAccess = folderAccess;
      const ids = [...new Set(assetIds)];
      let moved = 0;
      try {
        for (let offset = 0; offset < ids.length; offset += 50) {
          const batch = ids.slice(offset, offset + 50);
          await ownerAction('moveAssets', { projectId: sourceProjectId, folderId: folderId ?? '', assetIds: batch }, false);
          organization = transitionFolderState(organization, { type: 'move', projectId: sourceProjectId, folderId: folderId ?? undefined, assetIds: batch }, sourceAccess);
          const confirmed = new Set(batch);
          checked = { ...checked, ids: checked.ids.filter(id => !confirmed.has(id)) };
          moved += batch.length;
        }
        feedback = `Moved ${moved} assets.`;
      } catch (cause) {
        if (projectId === sourceProjectId) checked = { ...checked, ids: [...new Set([...checked.ids, ...ids.slice(moved)])] };
        feedback = `Moved ${moved} of ${ids.length} assets. Remaining assets stay selected. ${cause instanceof Error ? cause.message : String(cause)}`;
        throw new Error(feedback);
      } finally { moveBusy = false; }
      return;
    }
    organize({ type: 'move', projectId, folderId: folderId ?? undefined, assetIds });
    checked = transitionSelection(checked, { type: 'clear' });
    feedback = `Moved ${assetIds.length} ${assetIds.length === 1 ? 'asset' : 'assets'} to ${projectFolders.find(folder => folder.id === folderId)?.title ?? 'Project root'}.`;
  }
  function moveChecked(folderId: string | null) {
    return moveAssets(checked.ids.filter(id => visibleIds.includes(id)), folderId);
  }
  let dragged = $state<AssetDrag | null>(null);
  let dragToken = '';
  function endAssetDrag() { dragged = null; dragToken = ''; }
  function startAssetDrag(event: DragEvent, id: string) {
    endAssetDrag();
    if (!event.dataTransfer || !folderAccess.isAdmin || archived) { event.preventDefault(); return; }
    dragged = beginAssetDrag(id, checked.ids, visibleIds, organization);
    if (!dragged || !folderAccess.editableProjectIds.includes(dragged.projectId)) { event.preventDefault(); endAssetDrag(); return; }
    dragToken = crypto.randomUUID();
    event.dataTransfer.setData(ASSET_DRAG_TYPE, dragToken);
    event.dataTransfer.effectAllowed = 'move';
  }
  function canDropAssets(targetProjectId: string, folderId: string | null) {
    return !!folderDropAction(dragged, targetProjectId, folderId, organization, folderAccess);
  }
  function dropAssets(event: DragEvent, targetProjectId: string, folderId: string | null) {
    const action = folderDropAction(dragged, targetProjectId, folderId, organization, folderAccess);
    const ownDrag = !!dragToken && event.dataTransfer?.getData(ASSET_DRAG_TYPE) === dragToken;
    endAssetDrag();
    if (!action || !ownDrag) return;
    void moveAssets(action.assetIds, folderId).catch(cause => { feedback = cause instanceof Error ? cause.message : 'Could not move media.'; });
  }
  function restoreChecked() {
    const assetIds = checked.ids.filter(id => visibleIds.includes(id));
    organize({ type: 'restore', projectId, assetIds });
    select(null); checked = transitionSelection(checked, { type: 'clear' });
    feedback = `Restored ${assetIds.length} ${assetIds.length === 1 ? 'asset' : 'assets'} to Project root.`;
  }
  async function focusProjectHeading() {
    const id = projectId;
    await tick();
    if (projectId === id) projectHeading?.focus();
  }
  function archiveProject(id: string) {
    if (live) { void ownerAction('archiveProject', { projectId: id, archived: 'true' }).catch(cause => feedback = String(cause)); return; }
    const original = projects.find(item => item.id === id);
    if (!original) return;
    const next = setProjectArchived(original, true, projectOwnerAccess);
    if (projectId === id) projectOverview();
    identityRequests.delete(id);
    for (const folder of organization.folders) if (folder.projectId === id) coverRequests.delete(folder.id);
    projects = projects.map(item => item.id === id ? next : item);
    for (const job of importJobs) if (job.target.projectId === id && (job.status === 'queued' || job.status === 'preparing')) importQueue.cancel(job.id);
    feedback = '';
  }
  function restoreProject(id: string) {
    if (live) { void ownerAction('archiveProject', { projectId: id, archived: 'false' }).catch(cause => feedback = String(cause)); return; }
    const original = projects.find(item => item.id === id);
    if (!original) return;
    const next = setProjectArchived(original, false, projectOwnerAccess);
    restoringFromNavigation = navOpen;
    projects = projects.map(item => item.id === id ? next : item);
    openProject(id);
    feedback = 'Project restored.';
  }
  function changeAppearance(value: typeof appearance) {
    appearance = appearancePreferences?.save(projectId, value) ?? normalizeAppearance(value);
  }
  onMount(() => {
    if (data.snapshot) {
      knownVersions = data.snapshot.versions.map(version => ({ id: version._id, assetId: version.assetId, version: version.version,
        processingState: version.processingState, hasPoster: !!version.posterKey, hasSprite: data.snapshot?.mediaJobs.some(job => job.versionId === version._id && job.status === "ready" && !!job.spriteKey), sizeBytes: version.sizeBytes,
        mimeType: version.mimeType, excluded: !!version.excluded, metadata: version.creativeMetadata ?? null, metadataUpdatedAt: version.metadataUpdatedAt ?? null,
        originalFilename: version.originalFilename ?? data.snapshot?.assets.find(asset => asset._id === version.assetId)?.originalFilename ?? null, rating: version.rating, source_revision: version.source_revision }));
      processing = data.snapshot.assets.map(item => {
        const job = data.snapshot.mediaJobs.find(job => job.assetId === item._id && job.versionId === item.currentVersionId);
        const version = data.snapshot.versions.find(version => version._id === item.currentVersionId);
        return { assetId: item._id, versionId: item.currentVersionId ?? null, versionNumber: version?.version ?? 0,
          updatedAt: Math.max(item.updatedAt, job?.updatedAt ?? 0), job,
          ready: item.processingStatus === 'ready' && version?.processingState === 'ready',
          hasPoster: !!version?.posterKey, hasSprite: !!(job?.status === "ready" && job.spriteKey), duration: item.durationSec, width: item.width, height: item.height };
      });
      organization = {
        folders: data.snapshot.folders.map(folder => ({ id: folder._id, projectId: folder.projectId,
          title: folder.title, order: folder.order, parentFolderId: folder.parentFolderId, showId: folder.showId,
          ...(folder.ownerApp ? { locked: true, ...(folder.externalUrl ? { externalUrl: folder.externalUrl } : {}) } : {}), ...(data.snapshot.connectedFolderIds.includes(folder._id) ? { connected: true } : {}) })),
        placements: Object.fromEntries(data.snapshot.assets.map(asset => [asset._id,
          { projectId: asset.projectId, ...(asset.folderId ? { folderId: asset.folderId } : {}) }]))
      };
      importedMetadata = data.snapshot.importedMetadata;
      const processingByAsset = new Map(processing.map(item => [item.assetId, item]));
      const fromServer = data.snapshot.assets.map(item => ({
        id: item._id, projectId: item.projectId, name: item.assetCode ?? item.title,
        url: processingSource(processingByAsset.get(item._id)!), type: item.mimeType?.startsWith('image/') ? 'image' as const : 'video' as const,
        poster: processingPoster(processingByAsset.get(item._id)!), sprite: processingSprite(processingByAsset.get(item._id)!),
        availability: processingAvailability(processingByAsset.get(item._id)!),
        ...(processingByAsset.get(item._id)?.ready ? { duration: item.durationSec, width: item.width, height: item.height } : {}),
        size: item.sizeBytes ?? 0, sourceFile: { name: data.snapshot.versions.find(version => version._id === item.currentVersionId)?.originalFilename ?? item.originalFilename ?? item.title, type: item.mimeType ?? 'video/mp4' },
        assetClass: item.mimeType?.startsWith('image/') ? 'IMG' as const : 'VID' as const, importedAt: item.uploadedAt,
        tags: item.tags, assetCode: item.assetCode ?? '',
        ...(item.misfiled ? { misfiled: true } : {}),
        versionId: item.currentVersionId, versionNumber: data.snapshot.versions.find(version => version._id === item.currentVersionId)?.version, metadataUpdatedAt: data.snapshot.versions.find(version => version._id === item.currentVersionId)?.metadataUpdatedAt ?? null,
        metadata: displayVersionMetadata(
          data.snapshot.versions.find(version => version._id === item.currentVersionId)?.creativeMetadata ?? null,
          importedMetadata,
          item._id,
          item.currentVersionId,
          knownVersions,
        )
      }));
      session = createReviewSession(data.snapshot.assets.map(item => ({
        id: item._id, status: item.status as VideoStatus,
        rating: item.rating, shortlisted: item.isSelect, viewed: item.viewed,
        comments: (data.snapshot.comments ?? []).filter(comment => comment.videoId === item._id).map(comment => ({
          id: comment._id, body: comment.body, timecodeSec: comment.timecodeSec ?? null,
          authorName: comment.authorName, authorRole: comment.authorRole,
          createdAt: comment.createdAt, completedAt: comment.completedAt
        }))
      })));
      media = fromServer;
      applyAddress();
      processingObserver = observeProcessing(() => processing
        .filter(item => !item.ready || item.assetId === activeId).map(item => item.assetId), applyProcessing);
      liveObserver = observeChanges(liveReads.read);
      return () => { processingObserver?.stop(); liveObserver?.stop(); for (const controller of versionReads.values()) controller.abort(); };
    }
    applyAddress();
  });
  /**
   * The server's report of each asset's current version (the pick) and its media. `settled`: read after every change
   * saved in this workspace, so a report that repeats the known pick also drops a local Make current mark.
   */
  function applyProcessing(updates: ProcessingUpdate[], settled = false) {
    for (const update of updates) {
      const previous = processing.find(item => item.assetId === update.assetId);
      if (!previous) continue;
      const displayed = media.find(item => item.id === update.assetId);
      const chosen = selectedVersions[update.assetId];
      const unsaved = !!displayed?.versionId && (versionDrafts.has(displayed.versionId) || !!metadataSaves[displayed.versionId]?.busy);
      const pick = receivePick({ current: previous, displayedVersionId: displayed?.versionId ?? null, pinned: !!chosen && chosen !== '__current__', unsaved }, update, settled);
      if (!pick) continue;
      processing = processing.map(item => item.assetId === update.assetId ? update : item);
      if (pick.clearOverride) delete currentOverrides[update.assetId];
      if (pick.follow && displayed) {
        // The asset shows its current version again, whatever take was chosen before.
        delete selectedVersions[update.assetId];
        const version = knownVersions.find(item => item.id === update.versionId && item.assetId === update.assetId);
        media = media.map(item => item.id === update.assetId ? { ...item, versionId: update.versionId ?? undefined, versionNumber: update.versionNumber || undefined,
          metadata: version ? metadataForVersion(version) : undefined, metadataUpdatedAt: version?.metadataUpdatedAt ?? null,
          ...(version ? { size: version.sizeBytes, sourceFile: versionedSourceFile(item.sourceFile, version.mimeType, version.originalFilename), type: version.mimeType.startsWith('image/') ? 'image' as const : 'video' as const } : {}),
          duration: undefined, width: undefined, height: undefined, fps: undefined, codec: undefined } : item);
      }
      media = media.map(item => item.id === update.assetId ? { ...item,
        ...((item.versionId ?? null) === update.versionId ? {
          url: processingSource(update), poster: processingPoster(update), sprite: processingSprite(update), availability: processingAvailability(update),
          ...(update.ready ? { duration: update.duration ?? item.duration, width: update.width ?? item.width,
            height: update.height ?? item.height } : {})
        } : {}) } : item);
      if (update.versionId && !knownVersions.some(version => version.id === update.versionId)) void refreshVersion(update.versionId);
      const selected = media.find(item => item.id === activeId && item.id === update.assetId);
      if (selected?.versionId) void refreshVersion(selected.versionId);
    }
  }
  // Live refresh: what Creative Studio Pro or another tab changed is merged into the open workspace (rules in $lib/live-refresh).
  let liveObserver: ReturnType<typeof observeChanges> | undefined;
  const liveReads = liveReader({
    target() {
      const id = projectId;
      if (!data.snapshot || disposed || id === '__empty__' || !projects.some(item => item.id === id && !item.archived)) return null;
      return { projectId: id, known: media.filter(asset => organization.placements[asset.id]?.projectId === id).length };
    },
    start: id => liveCursor((data.snapshot?.assets ?? []).filter(asset => asset.projectId === id)),
    apply: applyLiveChanges,
  });
  // A project is read when it is opened, not up to ten seconds later.
  let followedProjectId: string | undefined;
  $effect(() => {
    const id = projectId;
    if (followedProjectId !== undefined && followedProjectId !== id) untrack(() => liveObserver?.refresh());
    followedProjectId = id;
  });
  function mediaFromLive(asset: LiveAsset) {
    const update = asset.processing, image = asset.mimeType.startsWith('image/');
    const version = knownVersions.find(item => item.id === update.versionId);
    return {
      id: asset.id, projectId: asset.projectId, name: asset.name, url: processingSource(update), type: image ? 'image' as const : 'video' as const,
      poster: processingPoster(update), sprite: processingSprite(update), availability: processingAvailability(update),
      ...(update.ready ? { duration: update.duration, width: update.width, height: update.height } : {}),
      size: asset.sizeBytes, sourceFile: { name: version?.originalFilename ?? asset.originalFilename, type: asset.mimeType }, assetClass: image ? 'IMG' as const : 'VID' as const,
      importedAt: asset.importedAt, tags: asset.tags, assetCode: asset.assetCode, ...(asset.misfiled ? { misfiled: true } : {}),
      versionId: update.versionId ?? undefined, versionNumber: update.versionNumber || undefined, metadataUpdatedAt: version?.metadataUpdatedAt ?? null,
      metadata: displayVersionMetadata(version?.metadata ?? null, importedMetadata, asset.id, update.versionId ?? undefined, knownVersions),
    };
  }
  function applyLiveChanges(readProjectId: string, changes: LiveChanges) {
    if (disposed) return;
    const plan = planLiveRefresh({
      projectId: readProjectId,
      assets: media.map(asset => ({ id: asset.id, projectId: organization.placements[asset.id]?.projectId ?? '', displayedVersionId: asset.versionId ?? null })),
      versions: knownVersions,
      unsaved: new Set([...versionDrafts.keys(), ...Object.keys(metadataSaves).filter(id => metadataSaves[id]?.busy)]),
    }, changes);
    if (plan.removed.length) forgetAssets(plan.removed);
    if (changes.versions.length) knownVersions = plan.versions;
    const reviewOf = (asset: LiveAsset) => ({ status: asset.status as VideoStatus, rating: asset.rating, shortlisted: asset.shortlisted, viewed: asset.viewed });
    const added = plan.added.filter(asset => !media.some(item => item.id === asset.id));
    if (added.length) {
      organization = { ...organization, placements: { ...organization.placements,
        ...Object.fromEntries(added.map(asset => [asset.id, { projectId: asset.projectId, ...(asset.folderId ? { folderId: asset.folderId } : {}) }])) } };
      processing = [...processing.filter(item => !added.some(asset => asset.id === item.assetId)), ...added.map(asset => asset.processing)];
      session = { ...session, assets: { ...session.assets, ...createReviewSession(added.map(asset => ({ id: asset.id, ...reviewOf(asset) }))).assets } };
      media = [...media, ...added.map(mediaFromLive)];
    }
    const reviewed = plan.updated.filter(asset => {
      const held = session.assets[asset.id];
      return held && (held.status !== asset.status || held.rating !== asset.rating || held.shortlisted !== asset.shortlisted || held.viewed !== asset.viewed);
    });
    if (reviewed.length) session = { ...session, assets: { ...session.assets, ...Object.fromEntries(reviewed.map(asset => [asset.id, { ...session.assets[asset.id], ...reviewOf(asset) }])) } };
    applyProcessing(plan.updated.map(asset => asset.processing), true);
    for (const version of plan.details) {
      media = media.map(item => item.versionId === version.id ? { ...item, metadata: metadataForVersion(version), metadataUpdatedAt: version.metadataUpdatedAt,
        sourceFile: versionedSourceFile(item.sourceFile, version.mimeType, version.originalFilename) } : item);
    }
  }
  onMount(() => {
    const query = window.matchMedia('(max-width: 760px)');
    const sync = () => { compactInspector = query.matches; };
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  });
  onMount(() => {
    let storage: Storage | undefined;
    try { storage = localStorage; } catch { /* Some browsers deny storage entirely. */ }
    appearancePreferences = createAppearancePreferences(projectId, storage);
    appearance = appearancePreferences.load(projectId);
  });
  function projectOverview() {
    select(null); activeCollectionId = null; activeFolderId = null; archived = false; importOptions.folderId = null; navigationRevision += 1; mediaType = 'all'; filters = defaultFilters(); query = ''; checked = transitionSelection(checked, { type: 'clear' }); navOpen = false;
  }
  function createProject(event: SubmitEvent) {
    event.preventDefault();
    const name = projectName.trim(); if (!name) return;
    if (live) { void ownerAction('createProject', { title: name, description: '', isShow: String(projectDesignation === 'new'), ...(projectDesignation && projectDesignation !== 'new' ? { showId: projectDesignation } : {}) }).catch(cause => feedback = String(cause)); return; }
    const id = crypto.randomUUID();
    projects = [...projects, { id, name, showId: localShow(name, projectDesignation) }];
    openFolder(id, 'all');
    projectName = ''; projectDesignation = ''; projectDialog = false;
  }
  async function saveProjectIdentity(id: string, draft: ProjectIdentityDraft) {
    if (live) { await ownerAction('updateProject', { projectId: id, title: draft.name, description: draft.description, clientName: draft.clientName, brandColor: draft.brandColor }); return; }
    const original = projects.find(item => item.id === id);
    if (!original || disposed) throw new Error('Project editing is unavailable.');
    updateProjectIdentity(original, draft, folderAccess);
    const request = Symbol(id);
    identityRequests.set(id, request);
    let prepared: string | undefined;
    try {
      if (draft.banner) prepared = await prepareProjectBanner(draft.banner);
      if (disposed || identityRequests.get(id) !== request) return;
      const current = projects.find(item => item.id === id);
      if (!current) throw new Error('Project editing is unavailable.');
      const next = updateProjectIdentity(current, { ...draft, bannerUrl: draft.banner === null ? null : prepared }, folderAccess);
      projects = projects.map(item => item.id === id ? next : item);
      if (current.bannerUrl && current.bannerUrl !== next.bannerUrl) URL.revokeObjectURL(current.bannerUrl);
      prepared = undefined;
      feedback = 'Project settings saved for this session.';
    } finally {
      if (prepared) URL.revokeObjectURL(prepared);
      if (identityRequests.get(id) === request) identityRequests.delete(id);
    }
  }
  function filterBy(value: FilterId) { stopPreview(); if (project.archived) return; activeCollectionId = null; importOptions.folderId = null; activeFolderId = null; archived = false; filters = { ...defaultFilters(), statuses: value === 'all' || value === 'selected' ? [] : [value], selectedOnly: value === 'selected' }; query = ''; mediaType = 'all'; navigationRevision += 1; navOpen = false; }
  onDestroy(() => {
    disposed = true;
    coverRequests.clear();
    identityRequests.clear();
    for (const item of projects) if (item.bannerUrl) URL.revokeObjectURL(item.bannerUrl);
    importQueue.dispose();
    thumbnails.dispose();
    for (const folder of organization.folders) if (folder.coverImageUrl) URL.revokeObjectURL(folder.coverImageUrl);
    uploadQuestion?.resolve(null); uploadPreview?.resolve(null);
    for (const asset of new Set([...media, ...Object.values(localVersions).flat()])) {
      URL.revokeObjectURL(asset.url);
      if (asset.poster) URL.revokeObjectURL(asset.poster);
    }
  });
</script>
<svelte:window onkeydown={mediaKeydown}/>
<svelte:head><title>Review Room — Studio</title><meta name="description" content="A focused space to watch, consider, and refine your work."/></svelte:head>
<input class="visually-hidden" tabindex="-1" aria-label="Choose local media" bind:this={picker} type="file" accept="video/*,image/*" multiple onchange={() => { importFiles(picker.files); picker.value = ''; }}/>
{#snippet projectControls()}<ImportQueue persistent={live} jobs={importJobs} onRetry={importQueue.retry} onCancel={importQueue.cancel} onClear={importQueue.clearFinished}/>{#if !project.archived}{#if !live}<ProjectAccessDialog projectId={project.id} projectTitle={project.name}/><ShareDialog projectId={project.id} projectTitle={project.name} canManage={projectOwnerAccess.isAdmin && projectOwnerAccess.ownedProjectIds.includes(project.id)} {appearance}/>{/if}<ProjectIdentityDialog bind:open={identityDialogOpen} {project} persistent={live} canEdit={folderAccess.isAdmin && folderAccess.editableProjectIds.includes(project.id)} canArchive={projectOwnerAccess.isAdmin && projectOwnerAccess.ownedProjectIds.includes(project.id)} onArchive={() => archiveProject(project.id)} onArchiveFocus={focusProjectHeading} onSave={draft => saveProjectIdentity(project.id, draft)}/>{#if !archived}<FolderActions onSendTo={live ? sendFolder : undefined} {shows} coverUrl={activeFolder ? folderCoverUrl(activeFolder, allAssets) : undefined} hasCustomCover={!!(activeFolder?.coverImageUrl || activeFolder?.coverAssetId)} onCover={setFolderCover} folders={projectFolders} folderLabels={folderDestinations} onMoveFolder={moveFolder} onCopy={live ? () => beginCopy(checked.ids.filter(id => visibleIds.includes(id))) : undefined} persistent={live} {activeFolderId} canManage={true} selectedCount={checked.ids.length} onCreate={createFolder} onRename={renameFolder} onRemove={removeFolder} onMove={moveChecked}/>{:else if checked.ids.length}<button class="secondary-button" onclick={restoreChecked}>Restore {checked.ids.length}</button>{/if}{#if active}<button class="secondary-button" aria-pressed={phoneViewport.current ? phoneReviewTab === 'notes' : showInspector} title="Notes & info" onclick={() => { if (phoneViewport.current) { phoneReviewTab = 'notes'; phoneToolsOpen = false; } else showInspector = !showInspector; }}><PanelRightOpen size={16}/> Notes & info</button>{/if}{#if !activeFolder?.locked && !(activeFolder?.showId ?? project.showId)}<button class="secondary-button" onclick={() => { showDesignation = 'new'; showIdentityOpen = true; }}>Set as Show</button>{/if}<ImportOptions persistent={live} folders={folderDestinations} folderId={importOptions.folderId} assetClass={importOptions.assetClass} onChange={value => importOptions = value}/><button class="primary-button" title={`Add media to ${projectFolders.find(folder => folder.id === importOptions.folderId)?.title ?? "project root"}`} onclick={() => picker.click()}><Plus size={18}/> Add media</button>{/if}{/snippet}
{#snippet accountControls()}<DocumentationLink/>{#if live}<WorkActivity feed={activityFeed} onOpen={openActivity}/>{/if}{#if folderAccess.isAdmin}<FeedbackNotifications groups={inbox} onNavigateFocus={focusInboxDestination} onOpenNote={openInboxNote} onToggleComplete={toggleInboxNote}/>{/if}{#if live}<OwnerAccountMenu/>{:else}<AccountDialog/>{/if}{/snippet}
{#snippet sharingControl()}{#if data.snapshot}<Stage1SharingDialog snapshot={data.snapshot} onVersionFile={queueReplacement} uploadContext={!project.archived && projectId !== "__empty__" ? {folders:folderDestinations,...importOptions,onChange:value => importOptions = value,onChoose:() => picker.click()} : undefined} destinationContext={!project.archived && projectId !== "__empty__" && projectOwnerAccess.ownedProjectIds.includes(projectId) ? {projectId,folderId:activeFolderId,selectedVersionIds:destinationSelection} : undefined}/>{/if}{/snippet}
{#snippet childFolderLinks()}{#each childFolders as folder (folder.id)}
          <button class="library-folder" class:locked={folder.locked} class:connected={folder.connected && !folder.locked} title={folder.locked ? `${folder.title} · Locked, managed by Creative Studio Pro` : folder.connected ? `${folder.title} · Connected to Trailer Feed` : folder.title} onclick={() => openRealFolder(projectId, folder.id)}>{#if folder.locked}<FolderLock size={14}/>{:else if folder.connected}<FolderSync size={14}/>{:else}<Folder size={14}/>{/if}<span class="library-folder-name">{folder.title}</span><span class="library-folder-count">{assets.filter(asset => asset.folderId && folderScopes.get(folder.id)?.has(asset.folderId)).length}</span></button>
        {/each}{/snippet}
{#snippet navigationHeader()}
  <div class="brand"><BrandLogo/><button class="icon-button sidebar-collapse" aria-label="Collapse navigation" title="Collapse navigation" aria-expanded="true" onclick={() => navCollapsed = true}><PanelLeft size={18} strokeWidth={1.6}/></button></div>
  <WorkspaceSwitcher/>
{/snippet}
{#snippet navigation(desktop = false)}
  <ProjectTree scrollable={true} scrollId={desktop ? "review-room-navigation" : undefined} bind:scrollElement={() => desktop ? navigationElement : undefined, value => { if (desktop) navigationElement = value; }} canDragFolder={(id, folderId) => canManageFoldersIn(id) && canRestructureFolder(foldersOf(id), folderId)} canDropFolder={(id, folderId, parentFolderId) => canManageFoldersIn(id) && canDropFolder(foldersOf(id), folderId, parentFolderId)} onMoveFolder={moveFolderInTree} onEditProject={editProject} canEditProject={id => folderAccess.isAdmin && folderAccess.editableProjectIds.includes(id)} {canDropAssets} onDropAssets={dropAssets} dragActive={!!dragged} selectedCustomCollectionId={activeCollectionId} onCollection={openCollection} overview={isProjectRoot} selectedFolderId={activeFolderId} {archived} onFolder={openRealFolder} onArchive={openArchived} onProject={openProject} projects={treeProjects} selectedProjectId={projectId} selectedCollection={filter === 'selected' ? 'selected' : mediaType} onOpen={openFolder} onCreate={() => { navOpen = false; projectDialog = true; }}/>
{/snippet}
{#snippet navigationFooter()}
{#if phoneViewport.current}
  <div class="navigation-footer">
  <ArchivedProjects projects={archivedProjects} onRestore={restoreProject} closeOnRestore={navOpen} onNavigateFocus={focusProjectHeading}/>
  {#if folderAccess.isAdmin}<FeedbackInbox groups={inbox} onNavigateFocus={focusInboxDestination} onOpenNote={openInboxNote} onToggleComplete={toggleInboxNote}/>{/if}
  <details class="navigation-status">
  <summary>Review status <ChevronDown size={14}/></summary>
  <div class="navigation-status-options">
  <button class:nav-active={!activeCollection && filter === 'awaiting_review'} class="nav-item" disabled={!!project.archived} onclick={() => filterBy('awaiting_review')}><span class="status-dot pending"></span> Awaiting review <span>{reviewCounts.awaiting_review}</span></button>
  <button class:nav-active={!activeCollection && filter === 'needs_changes'} class="nav-item" disabled={!!project.archived} onclick={() => filterBy('needs_changes')}><span class="status-dot changes"></span> Needs changes <span>{reviewCounts.needs_changes}</span></button>
  <button class:nav-active={!activeCollection && filter === 'approved'} class="nav-item" disabled={!!project.archived} onclick={() => filterBy('approved')}><span class="status-dot approved"></span> Approved <span>{reviewCounts.approved}</span></button>
  </div>
  </details>
  <div class="sidebar-bottom"><p>{live ? 'Projects and videos saved privately.' : 'Stored in this tab until reload.'}</p></div>
  </div>
{:else}
  <div class="navigation-footer">
  <ArchivedProjects projects={archivedProjects} onRestore={restoreProject} closeOnRestore={navOpen} onNavigateFocus={focusProjectHeading}/>
  {#if folderAccess.isAdmin}<FeedbackInbox groups={inbox} onNavigateFocus={focusInboxDestination} onOpenNote={openInboxNote} onToggleComplete={toggleInboxNote}/>{/if}
  {#if live && !project.archived && projectId !== "__empty__" && projectOwnerAccess.ownedProjectIds.includes(projectId)}<div class="nav-divider"></div><span class="nav-heading">DESTINATIONS</span><button class="nav-item" onclick={openDestinations}><ArrowUpRight size={16}/> Trailer Feed</button>{/if}
  <div class="nav-divider"></div><span class="nav-heading">REVIEW STATUS</span>
  <button class:nav-active={!activeCollection && filter === 'awaiting_review'} class="nav-item" disabled={!!project.archived} onclick={() => filterBy('awaiting_review')}><span class="status-dot pending"></span> Awaiting review <span>{reviewCounts.awaiting_review}</span></button>
  <button class:nav-active={!activeCollection && filter === 'needs_changes'} class="nav-item" disabled={!!project.archived} onclick={() => filterBy('needs_changes')}><span class="status-dot changes"></span> Needs changes <span>{reviewCounts.needs_changes}</span></button>
  <button class:nav-active={!activeCollection && filter === 'approved'} class="nav-item" disabled={!!project.archived} onclick={() => filterBy('approved')}><span class="status-dot approved"></span> Approved <span>{reviewCounts.approved}</span></button>
  <div class="sidebar-bottom"><span class="mode-label"><span class="status-dot"></span> {live ? 'V1su4 workspace' : 'Local session'}</span><p>{live ? 'Projects and videos saved privately.' : 'Stored in this tab until reload.'}</p></div>
  </div>
{/if}
{/snippet}
<div class="app-shell" class:nav-collapsed={navCollapsed || focusedReview} class:focused-review={focusedReview} class:phone-review={phoneViewport.current && !!active} class:phone-review-notes={phoneReviewTab === 'notes'} style:--project-accent={project.brandColor ?? "#14b8a6"}>
  <aside class="sidebar" inert={navCollapsed || focusedReview} aria-hidden={navCollapsed || focusedReview}>
    {@render navigationHeader()}
    {@render navigation(true)}
    {@render navigationFooter()}
    <NavigationScrollHandle target={navigationElement}/>
  </aside>
  {#if navCollapsed && !focusedReview}<button class="nav-reopen" aria-label="Expand navigation" title="Expand navigation" aria-expanded="false" onclick={() => navCollapsed = false}><span class="nav-reopen-line" aria-hidden="true"></span><span class="nav-reopen-label">Menu</span></button>{/if}
  <main ondragover={dragFiles} ondrop={dropFiles}>
    <header class="topbar">
      <Dialog.Root bind:open={navOpen}><Dialog.Trigger class="icon-button mobile-menu" aria-label="Open navigation" title="Open navigation"><Menu size={20}/></Dialog.Trigger><Dialog.Portal><Dialog.Overlay class="dialog-overlay navigation-overlay"/><Dialog.Content class="nav-drawer" onCloseAutoFocus={event => { if (restoringFromNavigation) { event.preventDefault(); restoringFromNavigation = false; void focusProjectHeading(); } }} style={`--project-accent: ${project.brandColor ?? "#14b8a6"}`}><Dialog.Title class="visually-hidden">Workspace navigation</Dialog.Title><Dialog.Description class="visually-hidden">Browse local media and review status</Dialog.Description><Dialog.Close class="icon-button drawer-close" aria-label="Close navigation"><X size={20}/></Dialog.Close>{@render navigationHeader()}{@render navigation()} {@render navigationFooter()}</Dialog.Content></Dialog.Portal></Dialog.Root>
      <div class="breadcrumb" class:phone-hidden={phoneViewport.current}><button onclick={projectOverview}>{project.name}</button>{#each focusedReview ? ancestors : [] as ancestor (ancestor.id)}<ChevronRight size={13}/><button onclick={() => openRealFolder(projectId, ancestor.id)}>{ancestor.title}</button>{/each}{#if (focusedReview || mediaType !== 'all' || filter === 'selected' || activeCollectionId || archived)}<ChevronRight size={13}/>{#if focusedReview}{#if !activeFolderId && locationName !== project.name}<button aria-label={`Return to ${locationName}`} onclick={returnToFolder}>{locationName}</button><ChevronRight size={13}/>{/if}<strong>{active?.name}</strong>{:else}<strong>{locationName}</strong>{/if}{/if}</div>{#if !phoneViewport.current}{@render sharingControl()}{/if}{#if !phoneViewport.current}<div class="header-account-tools">{@render accountControls()}</div>{/if}
      {#if phoneViewport.current}
        <div class="phone-location">
          {#if active}<button class="phone-back" onclick={closeReview}><ArrowLeft size={16}/><span>Back to folder</span></button>
          {:else if activeFolderId}<button class="phone-back" title={ancestors.at(-2)?.title ?? project.name} onclick={() => ancestors.at(-2) ? openRealFolder(projectId, ancestors.at(-2)!.id) : projectOverview()}><ArrowLeft size={16}/><span>{ancestors.at(-2)?.title ?? project.name}</span></button>
          {:else}<span>{project.name}</span>{/if}
        </div>
        <button class="secondary-button phone-tools-trigger" onclick={() => phoneToolsOpen = true}>Tools</button>
        {#if !project.archived}<button class="primary-button phone-add" aria-label="Add media" title="Add media" onclick={() => picker.click()}><Plus size={16}/><span>Add</span></button>{/if}
      {/if}
    </header>
    {#if phoneViewport.current && active}<div class="phone-review-tabs" role="group" aria-label="Review sections"><button aria-pressed={phoneReviewTab === 'media'} onclick={() => phoneReviewTab = 'media'}>Media</button><button aria-pressed={phoneReviewTab === 'notes'} onclick={() => phoneReviewTab = 'notes'}>Notes &amp; info <span>{active.comments.length}</span></button></div>{/if}
    <div class="page-content folder-workspace">
      <section class="project-heading" class:identity-banner={showsProjectIdentity && !!project.bannerUrl} style:--project-accent={project.brandColor ?? "#14b8a6"}>{#if showsProjectIdentity && project.bannerUrl}<img class="project-banner" src={project.bannerUrl} alt=""/>{/if}<div class="project-heading-copy">{#if ancestors.length && !archived}<nav class="folder-path" aria-label="Folder path" bind:this={folderPathBar}><ol><li><button type="button" onclick={projectOverview}><span>{project.name}</span></button></li>{#each ancestors as ancestor, index (ancestor.id)}<li><span class="folder-path-separator" aria-hidden="true">/</span>{#if index === ancestors.length - 1 && !activeCollectionId}<span class="folder-path-current" class:locked={ancestor.locked} aria-current="page">{#if ancestor.locked}<FolderLock size={13}/>{/if}<span>{ancestor.title}</span></span>{:else}<button type="button" class:locked={ancestor.locked} onclick={() => openRealFolder(projectId, ancestor.id)}>{#if ancestor.locked}<FolderLock size={13}/>{/if}<span>{ancestor.title}</span></button>{/if}</li>{/each}{#if activeFolderLink && !activeCollectionId}<li><a class="folder-path-link" href={activeFolderLink.href} target="_blank" rel="noopener noreferrer" title={`Opens ${activeFolderLink.host} in a new tab`}><span>Open in Creative Studio Pro</span><ArrowUpRight size={12}/></a></li>{/if}</ol></nav>{/if}<h1 bind:this={projectHeading} tabindex="-1">{locationName}</h1>{#if project.archived || project.clientName || project.description}<p class="subtitle" class:subtitle-placeholder={!isProjectRoot} aria-hidden={!isProjectRoot} title={project.description}>{project.archived ? "Archived project" : project.clientName || project.description}</p>{/if}</div>{#if !phoneViewport.current}<div class="project-tools">{@render projectControls()}</div>{/if}</section>
      {#if feedback}<div class="notice" role="status">{feedback}<button class="icon-button" aria-label="Dismiss message" onclick={() => feedback = ''}><X size={16}/></button></div>{/if}
      {#if live && deliveryMessage}<p role="status">{deliveryMessage}</p>{/if}
      {#if project.archived}<section class="archived-project-state" aria-label="Archived project">
        <h2>This project is archived.</h2><p>Your media, folders and feedback are retained.</p>
        <div><button class="primary-button" onclick={() => { restoreProject(project.id); void focusProjectHeading(); }}>Restore project</button><button class="secondary-button" onclick={() => projectDialog = true}>New project</button></div>
      </section>{:else if !activeCollectionId && !archived && !focusedReview}<nav class="library-navigation" aria-label="Folders and media filters"><div class="library-filter-group">
        <button class="library-filter" class:chosen={mediaType === 'all' && !filters.statuses.length && !filters.selectedOnly} aria-pressed={mediaType === 'all' && !filters.statuses.length && !filters.selectedOnly} onclick={() => openScopedCollection('all')}>All media<span>{folderAssets.length}</span></button>
        <button class="library-filter" class:chosen={mediaType === 'video'} aria-pressed={mediaType === 'video'} onclick={() => openScopedCollection('video')}><Film size={14}/>Videos<span>{folderAssets.filter(asset => asset.type === 'video').length}</span></button>
        <button class="library-filter" class:chosen={mediaType === 'image'} aria-pressed={mediaType === 'image'} onclick={() => openScopedCollection('image')}><Image size={14}/>Images<span>{folderAssets.filter(asset => asset.type === 'image').length}</span></button>
        <button class="library-filter" class:chosen={filter === 'selected'} aria-pressed={filter === 'selected'} onclick={() => openScopedCollection('selected')}><Bookmark size={14}/>Shortlist<span>{folderAssets.filter(asset => asset.shortlisted).length}</span></button>
        </div>
        {#if phoneViewport.current}
          {#if childFolders.length}<details class="phone-folder-list" open><summary><Folder size={16}/><span>Folders</span><span class="count">{childFolders.length}</span><ChevronDown size={14}/></summary><div>{@render childFolderLinks()}
      </div></details>{/if}
        {:else}{#if childFolders.length}<span class="library-divider" aria-hidden="true"></span>{/if}{@render childFolderLinks()}
      {/if}
      </nav>{/if}
      {#snippet explorer()}
      <div class="collection-bar"><div class="collection-title"><h2 bind:this={explorerHeading} tabindex="-1">Media</h2><span class="count">{visible.length}</span>{#if showCodeLegend}<CodeLegend/>{/if}</div><CollectionActions {activeCollection} folders={projectFolders} canEdit={true} onCreate={createCollection} onRename={(collectionId, title) => changeCollections({ type: 'rename', collectionId, title })} onRemove={removeCollection} onSave={saveCollection}/></div>
      <div class="toolbar explorer-toolbar"><label class="search" class:has-query={!!query} title={query ? `Search media: ${query}` : "Search media"}><Search size={16}/><input aria-label="Search media" placeholder="Find a clip or image…" bind:value={query} onkeydown={event => { if (event.key === "Escape") { event.stopPropagation(); event.currentTarget.blur(); } }}/><kbd>⌕</kbd></label>
        <WorkspaceFilters value={filters} onChange={values => { filters = values; }}/>

        <AppearanceMenu value={appearance} onChange={changeAppearance}/>
        <div class="view-switch" aria-label="Media layout"><button class:chosen={view === 'grid'} aria-label="Grid view" title="Grid view" aria-pressed={view === 'grid'} onclick={() => view = 'grid'}><Grid2X2 size={16}/></button><button class:chosen={view === 'list'} aria-label="List view" title="List view" aria-pressed={view === 'list'} onclick={() => view = 'list'}><List size={18}/></button><button class:chosen={view === 'table'} aria-label="Table view" title="Table view" aria-pressed={view === 'table'} onclick={() => view = 'table'}><Table2 size={17}/></button></div>
        <DropdownMenu.Root>
          <DropdownMenu.Trigger class="secondary-button compact-view-trigger" aria-label={`Media layout: ${view}`} title="Media layout">{#if view === 'grid'}<Grid2X2 size={16}/>{:else if view === 'list'}<List size={18}/>{:else}<Table2 size={17}/>{/if}</DropdownMenu.Trigger>
          <DropdownMenu.Portal><DropdownMenu.Content class="compact-view-menu" sideOffset={6} align="end" aria-label="Media layout">
            <DropdownMenu.Item class="compact-view-option" onSelect={() => view = 'grid'}><Grid2X2 size={16}/>Grid view{#if view === 'grid'}<Check size={14}/>{/if}</DropdownMenu.Item>
            <DropdownMenu.Item class="compact-view-option" onSelect={() => view = 'list'}><List size={18}/>List view{#if view === 'list'}<Check size={14}/>{/if}</DropdownMenu.Item>
            <DropdownMenu.Item class="compact-view-option" onSelect={() => view = 'table'}><Table2 size={17}/>Table view{#if view === 'table'}<Check size={14}/>{/if}</DropdownMenu.Item>
          </DropdownMenu.Content></DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
      {#if !archived && (shortlistIds.length || preview)}
        <div class="shortlist-preview" aria-label="Shortlist playback">
          <button class="secondary-button" onclick={preview ? stopPreview : startPreview}>{#if preview}<Square size={12} fill="currentColor"/>Stop preview{:else}<Play size={13}/>Preview shortlist{/if}</button>
          <button class="preview-loop" aria-label="Loop shortlist" title="Loop shortlist" aria-pressed={loopPreview} onclick={() => loopPreview = !loopPreview}><Repeat size={14}/></button>
          <span role="status">{preview ? `${preview.ids.indexOf(preview.currentId) + 1} / ${preview.ids.length}` : `${shortlistIds.length} selected`}</span>
        </div>
      {/if}
      {#if checked.ids.length}
            <SelectionBar count={checked.ids.length} visibleCount={visible.length} access={localAccess} canEditMetadata={true} onTags={batchTags} onSendTo={live ? () => sendTo(destinationSelection) : undefined}
              selectedAssets={allAssets.filter(asset => checked.ids.includes(asset.id)).map(asset => ({id:asset.id,title:asset.name,shortlisted:asset.shortlisted}))} onDelete={deleteChecked}
              onselectvisible={() => checked = transitionSelection(checked, { type: 'select-visible', visibleIds })}
              onclear={() => checked = transitionSelection(checked, { type: 'clear' })}
              onshortlist={shortlisted => batchReview({ type: 'shortlist', shortlisted })}
              onstatus={status => batchReview({ type: 'status', status })}
              onrate={rating => batchReview({ type: 'rate', rating })}/>
      {/if}
        <section class="library" aria-label="Media collection">
          {#if activeCollection && !collectionIsConfigured(activeCollection)}<div class="empty-state compact"><Folder size={28}/><h2>Configure this collection</h2><p>Set your filters, then choose Save collection rules in the collection menu. You can also scope it to a folder.</p></div>
          {:else if activeCollection?.sourceFolderId && !projectFolders.some(folder => folder.id === activeCollection.sourceFolderId)}<div class="empty-state compact"><Folder size={28}/><h2>Source folder unavailable</h2><p>Choose another source in the collection settings.</p></div>
          {:else if archived && !assets.length}<div class="empty-state compact"><Folder size={28}/><h2>No archived media</h2><p>Restored assets are available in All media.</p><button class="secondary-button" onclick={() => openFolder(projectId, 'all')}>All media</button></div>
          {:else if !folderAssets.length}<div class="empty-state"><div class="empty-art"><Folder size={58} strokeWidth={1}/><span class="empty-plus"><Plus size={20}/></span></div><h2>{activeFolderId ? 'This folder is empty' : 'Add your first media'}</h2><p>Open a video or image to start reviewing. {live ? 'Videos are saved privately to this workspace.' : 'Media stays on this device.'}</p><button class="primary-button" onclick={() => picker.click()}><Upload size={17}/> {live ? 'Add video' : 'Open local media'}</button></div>
          {:else if !visible.length}<div class="empty-state compact"><Search size={28}/><h2>No matching media</h2><p>Try another search or clear your filters.</p><button class="secondary-button" onclick={() => { query = ''; filters = defaultFilters(); mediaType = 'all'; }}>Clear filters</button></div>
          {:else}
            {#if !checked.ids.length}<div class="selection-tools"><button class="select-visible-button" onclick={() => checked = transitionSelection(checked, { type: 'select-visible', visibleIds })}>Select all {visible.length}</button></div>{/if}

            {#each groups as group (group.id)}
              <section class="media-group" aria-label={filters.groupBy === 'none' ? 'Assets' : group.label}>
                {#if filters.groupBy !== 'none'}<h3 class="group-heading">{group.label}<span>{group.assets.length}</span></h3>{/if}
                {#if view === 'table'}<AssetTable onFixMisfiled={live ? id => { misfiledAssetId = id; misfiledOpen = true; } : undefined} onDragStart={startAssetDrag} onDragEnd={endAssetDrag} assets={group.assets} {activeId} checkedIds={checked.ids} onSelect={openReview} onCheck={checkAsset} onReview={review}/>
                {:else}<MediaCards deliveryFor={live ? deliveryFor : undefined} onDelivery={actOnDelivery} onFixMisfiled={live ? id => { misfiledAssetId = id; misfiledOpen = true; } : undefined} onDragStart={startAssetDrag} onDragEnd={endAssetDrag} access={localAccess} onReview={review} assets={group.assets} {activeId} checkedIds={checked.ids} {appearance} {view} onOpen={openReview} onCheck={checkAsset} versionsFor={versionsOf} currentVersionFor={currentVersionOf} onSelectVersion={chooseCardVersion}/>{/if}
              </section>
            {/each}
          {/if}
        </section>
      {/snippet}
      {#snippet viewer()}
        {#if active}<section class="review-pane" aria-label="Asset review"><div class="review-title"><div><h2 bind:this={reviewHeading} tabindex="-1" aria-live="polite">{active.name}</h2></div><div class="review-view-controls">{#if live && active.versionId}<div class="version-selector"><VersionPicker label="Asset version" versions={versionsOf(active.id)} value={active.versionId} currentId={currentVersionOf(active.id)} onChange={versionId => { if (active) selectAssetVersion(active.id, versionId); }}/></div>{#if active.versionId === currentVersionOf(active.id)}<span class="secondary-button make-current current-version-slot current-state" role="status" title="This version is the current version (the pick)"><Check size={14}/>Current</span>{:else}<button class="secondary-button make-current current-version-slot" title="Make this version the current version (the pick)" onclick={() => { if (active?.versionId) void makeCurrentVersion(active.id, active.versionId); }}>Make current</button>{/if}{#if knownVersions.find(version => version.id === active.versionId)?.excluded}<button class="secondary-button make-current secondary-version-action" title="Restore this take to Creative Studio Pro selections" onclick={() => toggleVersionExcluded(active.versionId!, false)}>Restore take</button>{:else}<button class="secondary-button make-current secondary-version-action" title="Exclude this take from Creative Studio Pro selections without deleting it" onclick={() => toggleVersionExcluded(active.versionId!, true)}>Exclude take</button>{/if}<button class="secondary-button make-current secondary-version-action" title="Copy this asset (the selected version) to an ordinary folder" onclick={() => beginCopy([active.id])}>Copy to folder</button><DropdownMenu.Root><DropdownMenu.Trigger class="secondary-button compact-version-actions" aria-label="More asset actions">Actions<ChevronDown size={13}/></DropdownMenu.Trigger><DropdownMenu.Portal><DropdownMenu.Content class="selection-menu" align="end" sideOffset={6} collisionPadding={12}><DropdownMenu.Item onSelect={() => { if (active?.versionId) toggleVersionExcluded(active.versionId, !knownVersions.find(version => version.id === active.versionId)?.excluded); }}>{knownVersions.find(version => version.id === active.versionId)?.excluded ? 'Restore take' : 'Exclude take'}</DropdownMenu.Item><DropdownMenu.Item onSelect={() => { if (active) beginCopy([active.id]); }}>Copy to folder</DropdownMenu.Item></DropdownMenu.Content></DropdownMenu.Portal></DropdownMenu.Root>{/if}{#if focusedReview}<button class="icon-button" aria-label="Notes & info" title="Notes & info" aria-pressed={showInspector} onclick={() => showInspector = !showInspector}><PanelRightOpen size={18}/></button>{/if}<button class="icon-button" aria-label={focusedReview ? "Return to folder" : "Expand review"} title={focusedReview ? "Return to folder (Esc)" : "Expand review"} onclick={() => focusedReview ? void returnToFolder() : focusedReview = true}>{#if focusedReview}<Minimize2 size={18}/>{:else}<Maximize2 size={18}/>{/if}</button><button class="icon-button" aria-label="Close review" title="Close review" onclick={closeReview}><PanelRightClose size={18}/></button></div></div>
          {#if activeMediaJob}<div class="media-job" class:phone-hide-ready-job={activeMediaJob.status === 'ready'} role="status"><span>Processing: {activeMediaJob.status === 'ready' ? 'Ready' : activeMediaJob.status === 'cancelled' ? 'Cancelled' : activeMediaJob.status === 'error' ? 'Needs attention' : activeMediaJob.status === 'queued' ? 'Queued' : `${activeMediaJob.stage} in progress`}</span>{#if activeMediaJob.runId}<a href={`https://trigger.v1su4.dev/orgs/v1su4-91d9/projects/review-room-YXaz/env/prod/runs/${activeMediaJob.runId}`} target="_blank" rel="noopener noreferrer">Run {activeMediaJob.runId.slice(-8)}</a>{/if}{#if activeMediaJob.status === 'error' || activeMediaJob.status === 'cancelled' || (activeMediaJob.status === 'queued' && !activeMediaJob.runId)}<button onclick={() => retryMediaJob(activeMediaJob._id)}>{activeMediaJob.status === 'queued' ? 'Start processing' : 'Retry'}</button>{:else if activeMediaJob.status === 'running'}<button onclick={() => processingObserver?.refresh()}>Refresh</button>{/if}</div>{/if}
          {#if active.type === 'video'}<Player bind:this={player} onready={mediaReady} onended={reviewEnded} loop={!preview && reviewPlaybackMode === 'loop'} onfailure={previewFailed} sourceBlob={active.sourceFile instanceof File ? active.sourceFile : undefined} onViewed={() => { if (!active.viewed) review({ type: 'mark-viewed', assetId: active.id }); }} diagnostics={false} src={active.url} poster={active.poster} availability={active.availability ?? 'ready'} name={active.name} onmetadata={info => updateAsset(active.id, { duration: info.duration, width: info.width, height: info.height, fps: info.estimatedFps, codec: info.codec })} ontime={t => currentTime = t}/>{:else}<StillViewer onfailure={previewFailed} assetId={active.id} src={active.url} name={active.name} strokes={active.annotations.draft} dirty={!annotationsEqual(active.annotations.draft, active.annotations.saved)} canAnnotate={!preview}
              canDownload={true} onChange={strokes => review({ type: 'annotate', assetId: active.id, action: { type: 'replace', strokes } })} onSave={() => review({ type: 'annotate', assetId: active.id, action: { type: 'save' } })} onViewed={() => { if (!active.viewed) review({ type: 'mark-viewed', assetId: active.id }); }} onmetadata={info => { updateAsset(active.id, info); readySource = active.url; }}/>{/if}
          <div class="review-actions"><div class="review-feedback"><button class="shortlist-toggle" class:shortlisted={active.shortlisted} aria-label={active.shortlisted ? 'Remove from shortlist' : 'Add to shortlist'} aria-pressed={active.shortlisted} title={active.shortlisted ? 'Remove from shortlist' : 'Add to shortlist'} onclick={() => review({ type: 'shortlist', assetId: active.id, shortlisted: !active.shortlisted })}><Bookmark size={17} fill={active.shortlisted ? 'currentColor' : 'none'}/></button><div class="rating" aria-label="Rating">{#each [1,2,3,4,5] as rating (rating)}<button aria-label={`Rate ${rating} stars`} title={active.rating === rating ? "Clear rating" : `Rate ${rating} stars`} aria-pressed={active.rating === rating} onclick={() => review({ type: 'rate', assetId: active.id, rating: active.rating === rating ? 0 : rating })}><Star size={17} fill={active.rating >= rating ? 'currentColor' : 'none'}/></button>{/each}</div></div><div class="review-outcome"><button class:decision-active={active.status === 'needs_changes'} class="secondary-button" onclick={() => review({ type: 'status', assetId: active.id, status: active.status === 'needs_changes' ? 'awaiting_review' : 'needs_changes' })}>Request changes</button><button class="primary-button" onclick={() => review({ type: 'status', assetId: active.id, status: active.status === 'approved' ? 'awaiting_review' : 'approved' })}><Check size={16}/>{active.status === 'approved' ? 'Approved' : 'Approve'}</button><div class="asset-nav" role="group" aria-label="Playback and asset navigation">{#if active.type === 'video'}<ReviewPlaybackMenu mode={reviewPlaybackMode} onChange={changePlaybackMode} disabled={!!preview}/>{/if}{#if phoneViewport.current && visibleIds.includes(activeId ?? '')}<span class="phone-asset-position" aria-label="Asset position">{visibleIds.indexOf(activeId ?? '') + 1} / {visibleIds.length}</span>{/if}<div class="asset-step-pair"><button class="asset-step" aria-label="Previous asset" aria-keyshortcuts="ArrowLeft" title="Previous asset (←)" disabled={visibleIds.indexOf(activeId ?? '') <= 0} onclick={() => navigate(-1)}><ArrowLeft size={14}/>{#if phoneViewport.current}<span>Previous</span>{/if}</button><button class="asset-step" aria-label="Next asset" aria-keyshortcuts="ArrowRight" title="Next asset (→)" disabled={visibleIds.indexOf(activeId ?? '') >= visibleIds.length - 1} onclick={() => navigate(1)}>{#if phoneViewport.current}<span>Next</span>{/if}<ArrowRight size={14}/></button></div></div></div></div>
        </section>{/if}
      {/snippet}
      {#snippet inspector()}
        {#if active}<section class="feedback-pane" aria-label="Asset inspector">
          <Tabs.Root value={compactInspector ? 'notes' : inspectorTab} onValueChange={value => { if (!compactInspector) inspectorTab = value; }}>
            <div class="inspector-heading">
              <Tabs.List class="inspector-tabs" aria-label="Asset inspector panels"><Tabs.Trigger value="notes" bind:ref={notesTrigger}>Notes <span>{active.comments.length}</span></Tabs.Trigger>{#if !compactInspector}<Tabs.Trigger value="fields">Fields</Tabs.Trigger>{/if}</Tabs.List>
              <MetadataSheet asset={active} review={active} {knownTags} canEdit={true} onChange={updateAsset} onSave={live ? saveVersionMetadata : undefined} onReload={live ? reloadVersionMetadata : undefined} saveState={metadataSaves[active.versionId ?? active.id]} {referenceImages} onOpen={stopPreview} onDesktopClose={() => notesTrigger?.focus()}/>
            </div>
            <Tabs.Content value="notes">
          <ReviewNotes showHeader={false} comments={active.comments} draft={active.draft.body} time={active.draft.body && active.draft.timecodeSec !== null ? active.draft.timecodeSec : currentTime} isVideo={active.type === 'video'} pinTime={active.draft.body ? active.draft.timecodeSec !== null : pinTime} onPinTime={value => { pinTime = value; review({type:'draft',assetId:active.id,body:active.draft.body,timecodeSec:value && active.type === 'video' ? currentTime : null}); }} onDraft={updateDraft} onPublish={comment} onSeek={time => player?.seek(time)} onComplete={commentId => review({type:'toggle-comment-complete',assetId:active.id,commentId,actorId:'local-reviewer',at:Date.now()})} onReact={(commentId,emoji) => review({type:'toggle-comment-reaction',assetId:active.id,commentId,actorId:'local-reviewer',emoji})}/>
          </Tabs.Content>
            <Tabs.Content value="fields"><AssetDetails asset={active} review={active} {knownTags} canEdit={true} onChange={updateAsset} onSave={live ? saveVersionMetadata : undefined} onReload={live ? reloadVersionMetadata : undefined} saveState={metadataSaves[active.versionId ?? active.id]} {referenceImages}/></Tabs.Content>
          </Tabs.Root>
        </section>{/if}
      {/snippet}
      <div hidden={!!project.archived}><WorkspacePanes {explorer} {viewer} {inspector} hasActive={!!active} focused={focusedReview} showInspector={phoneViewport.current ? true : showInspector}/></div>
      <footer class="workspace-footer"><span>{live ? 'Projects and videos saved privately' : 'Local workspace · unsaved session'}</span><span>review room.</span></footer>
    </div>
  </main>
</div>

{#if live}<CopyToFolderDialog bind:open={copyOpen} count={copyIds.length} folders={copyFolders} onCopy={copyToFolder}/>{/if}
{#if misfiledAsset}<MisfiledDialog bind:open={misfiledOpen} assetName={misfiledAsset.name} filename={misfiledAsset.sourceFile.name} shots={misfiledShots} folders={misfiledFolders} onFileAsTake={shotId => ownerAction('fileMisfiledAsTake', { assetId: misfiledAsset.id, shotId })} onMove={folderId => ownerAction('moveMisfiledAsset', { assetId: misfiledAsset.id, folderId: folderId ?? '' })}/>{/if}
{#if phoneViewport.current}
<Dialog.Root bind:open={phoneToolsOpen}><Dialog.Portal><Dialog.Overlay class="dialog-overlay"/><Dialog.Content class="filter-sheet phone-tools-panel" onCloseAutoFocus={event => { if (active && phoneReviewTab === 'notes') { event.preventDefault(); void tick().then(focusInboxDestination); } }}>
  <div class="phone-panel-heading"><div><Dialog.Title class="dialog-title">Workspace tools</Dialog.Title><Dialog.Description class="visually-hidden">Project, publishing and account controls</Dialog.Description></div><Dialog.Close class="publishing-close" aria-label="Close workspace tools"><X size={18}/></Dialog.Close></div>
  <div class="phone-tools-content"><div class="phone-tools-sharing">{@render sharingControl()}</div><div class="project-tools">{@render projectControls()}</div><div class="header-account-tools">{@render accountControls()}</div></div>
</Dialog.Content></Dialog.Portal></Dialog.Root>
{/if}
<Dialog.Root bind:open={projectDialog}>
  <Dialog.Portal><Dialog.Overlay class="dialog-overlay"/><Dialog.Content class="filter-sheet phone-panel">
    <Dialog.Title class="dialog-title">New project</Dialog.Title>
    <Dialog.Description class="dialog-description">Includes Videos, Images, and Shortlist.</Dialog.Description>
    <form onsubmit={createProject}>
      <label class="filter-field">Project name<input class="project-name-input" bind:value={projectName} placeholder="Untitled project" required maxlength="100"/></label>
      <ShowDesignation bind:value={projectDesignation} {shows}/>
      <div class="filter-actions"><Dialog.Close class="secondary-button">Cancel</Dialog.Close><button class="primary-button" type="submit" disabled={!projectName.trim()}><Plus size={16}/> Create project</button></div>
    </form>
  </Dialog.Content></Dialog.Portal>
</Dialog.Root>

{#if live && projectId !== '__empty__'}<DestinationSyncDialog bind:open={destinationDialogOpen} {projectId} folderId={destinationShortcut ? destinationShortcut.folderId : activeFolderId} preselectOnly={!!destinationShortcut} requestedAction={destinationShortcut?.action} selectedVersionIds={destinationShortcut?.versionIds ?? destinationSelection}/>{/if}
{#key uploadPreview ?? uploadQuestion}<UploadConfirmation question={uploadQuestion} preview={uploadPreview} destination={uploadDestination}/>{/key}
<Dialog.Root bind:open={showIdentityOpen}><Dialog.Portal><Dialog.Overlay class="dialog-overlay"/><Dialog.Content class="filter-sheet"><Dialog.Title class="dialog-title">Set {activeFolder?.title ?? project.name} as Show</Dialog.Title><Dialog.Description class="dialog-description">Create a stable show identity or link an existing show. Existing media and codes stay unchanged.</Dialog.Description><form onsubmit={designateLocation}><ShowDesignation bind:value={showDesignation} {shows}/>{#if showIdentityError}<p role="alert">{showIdentityError}</p>{/if}<div class="filter-actions"><Dialog.Close class="secondary-button">Cancel</Dialog.Close><button class="primary-button" disabled={!showDesignation}>Set as Show</button></div></form></Dialog.Content></Dialog.Portal></Dialog.Root>
<style>
  .library-navigation { display: flex; align-items: center; flex-wrap: nowrap; gap: 6px; min-width: 0; max-width: 100%; overflow-x: auto; overscroll-behavior-x: contain; padding: 0 0 8px; margin: 0 0 10px; scrollbar-width: thin; }
  .folder-path { margin: 0 0 6px 0; overflow-x: auto; scrollbar-width: none; }
  .folder-path::-webkit-scrollbar { display: none; }
  .folder-path ol { display: flex; align-items: center; gap: 2px; width: max-content; margin: 0; padding: 0; list-style: none; white-space: nowrap; }
  .folder-path li { display: flex; flex-shrink: 0; align-items: center; gap: 2px; }
  .folder-path button, .folder-path-current { display: inline-flex; align-items: center; gap: 5px; max-width: 280px; padding: 2px 5px; border: 0; border-radius: 5px; background: transparent; color: var(--muted); font: inherit; font-size: 12px; cursor: pointer; }
  .folder-path button span, .folder-path-current span { overflow: hidden; text-overflow: ellipsis; }
  .folder-path button:hover { background: var(--raised); color: var(--ink); }
  .folder-path button:focus-visible { outline: 1px solid var(--focus-ring); outline-offset: 1px; }
  .folder-path-current { color: var(--ink); cursor: default; }
  .folder-path .locked { color: var(--folder-locked); }
  .folder-path-link { display: inline-flex; align-items: center; gap: 4px; margin-left: 8px; padding: 2px 5px; border-radius: 5px; color: var(--muted); font-size: 12px; text-decoration: none; }
  .folder-path-link:hover { background: var(--raised); color: var(--ink); }
  .folder-path-link:focus-visible { outline: 1px solid var(--focus-ring); outline-offset: 1px; }
  .folder-path-separator { color: #ffffff2e; font-size: 12px; }
  .library-folder.locked { color: var(--folder-locked); border-color: color-mix(in srgb, var(--folder-locked) 28%, transparent); }
  .library-folder.connected { color: var(--folder-connected); border-color: color-mix(in srgb, var(--folder-connected) 24%, transparent); }
  .library-filter, .library-folder { display: inline-flex; align-items: center; flex: 0 0 auto; gap: 6px; height: 32px; padding: 0 10px; border: 1px solid var(--border); border-radius: 5px; background: transparent; color: var(--muted); font: inherit; font-size: 11px; white-space: nowrap; cursor: pointer; }
  .library-filter { border:0; }
  .library-filter.chosen { background: var(--raised); color: var(--ink); }
  .library-filter:hover, .library-folder:hover { background: var(--raised); color: var(--ink); }
  .library-filter > span, .library-folder-count { font-size: 10px; color: var(--muted); }
  .library-folder-name { max-width: 180px; overflow: hidden; text-overflow: ellipsis; }
  .library-divider { flex: 0 0 1px; height: 20px; margin: 0 4px; background: var(--border); }
  .library-filter:focus-visible, .library-folder:focus-visible { outline: 1px solid var(--teal); outline-offset: 2px; }
  @media (pointer: coarse) and (min-width: 641px) { .library-filter, .library-folder { height: 44px; } }
  @media (max-width: 640px) { .library-folder.locked:hover { color:var(--folder-locked); } .library-folder.connected:hover { color:var(--folder-connected); } .library-filter, .library-folder { height:var(--control-height);padding-inline:12px;border:0;border-radius:var(--control-radius); } }

  .media-job { display:flex; flex-wrap:wrap; align-items:center; gap:8px; padding:7px 12px; border-block:1px solid var(--border); background:color-mix(in srgb, var(--teal) 7%, var(--panel)); color:var(--muted); font-size:11px; }
  .media-job span { color:var(--ink); }
  .media-job a { color:var(--teal); }
  .media-job button { border:0; background:transparent; color:var(--teal); cursor:pointer; font:inherit; padding:3px; }
  .shortlist-preview { display: flex; align-items: center; gap: 7px; padding: 0 0 12px; }
  .shortlist-preview .secondary-button,.preview-loop { height: 28px; min-height: 28px; padding: 0 9px; font-size: 11px; }
  .preview-loop { display: inline-flex; align-items: center; justify-content: center; border: 1px solid var(--border); border-radius: 5px; color: var(--muted); background: var(--panel); cursor: pointer; }
  .preview-loop[aria-pressed='true'] { color: var(--teal); background: var(--raised); }
  .preview-loop:focus-visible { outline: 1px solid var(--teal); outline-offset: 2px; }
  .shortlist-preview > span { color: var(--muted); font: 10px monospace; }
  @media (pointer: coarse) { .shortlist-preview .secondary-button,.preview-loop { min-width: 44px; min-height: 44px; } }

  .archived-project-state { padding: clamp(28px, 6vw, 72px) 0; }
  .archived-project-state h2 { font-size: 18px; font-weight: 500; }
  .archived-project-state p { margin: 8px 0 20px; color: var(--muted); font-size: 12px; }
  .archived-project-state > div { display: flex; flex-wrap: wrap; gap: 8px; }
  .project-heading { position: relative; isolation: isolate; }
  .project-heading-copy { min-width: 0; }
  .project-heading-copy .subtitle { max-width: 52ch; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .project-heading-copy .subtitle-placeholder { visibility: hidden; }
  .identity-banner { padding: 16px; border-radius: 8px; background: color-mix(in srgb, var(--project-accent) 18%, #030605); }
  .project-banner { position: absolute; inset: 0; z-index: -1; width: 100%; height: 100%; object-fit: cover; opacity: .2; border-radius: inherit; pointer-events: none; }
</style>


