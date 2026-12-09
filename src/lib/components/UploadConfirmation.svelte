<script lang="ts">
  import { Dialog } from 'bits-ui';
  import { untrack } from 'svelte';
  import PhoneSelect from './PhoneSelect.svelte';
  import type { UploadAssetTarget, UploadPreview } from '$lib/upload-intake';
  import { parseProductionCode } from '../../../convex/lib/shotCode';
  let { question, preview, destination = '' }: {
    question: { file: File; resolve: (kind: 'trailer' | 'episode' | null) => void } | null;
    preview: { rows: UploadPreview[]; assets: readonly UploadAssetTarget[]; card: boolean; resolve: (rows: UploadPreview[] | null) => void } | null;
    destination?: string;
  } = $props();
  let editing = $state(false);
  let error = $state('');
  // The parent keys each confirmation, so every command starts with a fresh draft.
  let drafts = $state<UploadPreview[]>(untrack(() => preview?.rows.map(row => ({ ...row, target: { ...row.target } })) ?? []));
  function cancel() { if (question) question.resolve(null); if (preview) preview.resolve(null); }
  function assign(row: UploadPreview, assetId: string) {
    row.target.assetId = assetId || undefined;
    const target = preview?.assets.find(asset => asset.id === assetId);
    row.assetCode = target?.code ?? preview?.rows.find(original => original.id === row.id)?.assetCode ?? '';
    renumber();
  }
  function renumber() {
    const counts = new Map<string, number>();
    for (const row of drafts) {
      const asset = preview?.assets.find(asset => asset.id === row.target.assetId);
      row.version = asset ? asset.nextVersion + (counts.get(asset.id) ?? 0) : 1;
      if (asset) counts.set(asset.id, (counts.get(asset.id) ?? 0) + 1);
    }
  }
  function accept() {
    const used = new Set<string>();
    for (const row of drafts) {
      if (!row.target.assetId && !row.assetCode.trim() && preview?.rows.find(original => original.id === row.id)?.assetCode) { error = 'Enter a production name for this Show deliverable.'; return; }
      if (row.target.assetId || !row.assetCode) continue;
      const parsed = parseProductionCode(row.assetCode);
      if (!parsed || used.has(parsed.code)) { error = 'Enter a valid, different production code for each new asset, without a version suffix.'; return; }
      used.add(parsed.code); row.assetCode = parsed.code;
    }
    preview?.resolve(drafts.map(row => ({ ...row, target: { ...row.target } })));
  }
</script>

<Dialog.Root open={!!question || !!preview} onOpenChange={open => { if (!open) cancel(); }}>
  <Dialog.Portal><Dialog.Overlay class="dialog-overlay"/><Dialog.Content class="filter-sheet upload-confirmation">
    <Dialog.Title class="dialog-title">{question ? 'Is this a trailer?' : preview?.card && drafts.length === 1 ? `Add this file as version ${drafts[0]?.version} of ${drafts[0]?.assetCode}?` : 'Use this name?'}</Dialog.Title>
    <Dialog.Description class="dialog-description">{question ? question.file.name : `${destination} · Review every file and target before uploading.`}</Dialog.Description>
    {#if question}
      <div class="filter-actions"><button class="secondary-button" onclick={cancel}>Cancel</button><button class="secondary-button" onclick={() => question?.resolve('episode')}>No</button><button class="primary-button" onclick={() => question?.resolve('trailer')}>Yes</button></div>
    {:else if preview}
      <ol class="upload-rows">
        {#each drafts as row, index (row.id)}
          <li><span class="source-name">{index + 1}. {row.file.name}</span>
            {#if !preview.card && preview.assets.length}
              <div class="target-field"><span>Target</span><PhoneSelect label={`Target for ${row.file.name}`} value={row.target.assetId ?? '__new__'} items={[{value:'__new__',label:'New asset'},...preview.assets.filter(asset => (asset.type === 'video') === row.file.type.startsWith('video/')).map(asset => ({value:asset.id,label:`${asset.code} — next version`}))]} onValueChange={value => assign(row, value === '__new__' ? '' : value)}/></div>
            {/if}
            {#if row.target.assetId}<strong>{row.assetCode}</strong><span>Version {row.version}</span>
            {:else}<label>Asset name<input aria-label={`Asset name for ${row.file.name}`} bind:value={row.assetCode} readonly={!editing} placeholder="Automatic asset code"/></label><span>New asset · v001</span>{/if}
          </li>
        {/each}
      </ol>
      {#if error}<p role="alert">{error}</p>{/if}
      <div class="filter-actions"><button class="secondary-button" onclick={cancel}>Cancel</button>{#if preview.card}<button class="secondary-button" onclick={cancel}>No</button>{:else if !editing}<button class="secondary-button" onclick={() => editing = true}>No</button>{/if}<button class="primary-button" onclick={accept}>{editing ? 'Use edited names' : 'Yes'}</button></div>
    {/if}
  </Dialog.Content></Dialog.Portal>
</Dialog.Root>

<style>
  :global(body .upload-confirmation) { width: min(540px, calc(100vw - 32px)); max-height: 80dvh; overflow: auto; }
  .upload-rows { padding: 0; list-style: none; display: grid; gap: 12px; }
  .upload-rows li { display: grid; gap: 5px; padding: 10px; border: 1px solid var(--border); border-radius: 5px; }
  label, .target-field { display: grid; gap: 4px; color: var(--muted); font-size: 11px; }
  input { min-width: 0; width: 100%; padding: 6px 8px; background: var(--surface); color: var(--ink); border: 1px solid var(--border); border-radius: 4px; font: inherit; }
  input[readonly] { border-color: transparent; padding-left: 0; }
  span { color: var(--muted); font-size: 11px; }
  .source-name { overflow-wrap: anywhere; }
  strong { font-size: 13px; font-weight: 550; }
  @media (max-width: 640px) and (pointer: coarse) { input { font-size: 16px; } }
</style>
