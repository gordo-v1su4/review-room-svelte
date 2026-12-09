<script lang="ts">
  let { value = $bindable(''), shows = [] }: { value?: string; shows?: readonly { id: string; title: string; abbreviation: string }[] } = $props();
</script>
<label class="show-designation">Represents<select aria-label="Represents" bind:value><option value="">Organizational container</option><option value="new">Show — create or match by name</option>{#each shows as show (show.id)}<option value={show.id}>{show.title} ({show.abbreviation})</option>{/each}</select></label>
<style>
  .show-designation { display: grid; gap: 4px; margin: 12px 0; color: var(--muted); font-size: 12px; }
  select { width: 100%; min-height: 30px; padding: 4px 8px; color: var(--ink); background: var(--surface); border: 1px solid var(--border); border-radius: 4px; font: inherit; }
</style>
