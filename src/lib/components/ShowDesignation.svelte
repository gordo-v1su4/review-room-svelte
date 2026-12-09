<script lang="ts">
  import PhoneSelect from './PhoneSelect.svelte';
  let { value = $bindable(''), shows = [] }: { value?: string; shows?: readonly { id: string; title: string; abbreviation: string }[] } = $props();
</script>
<div class="show-designation"><span>Represents</span><PhoneSelect label="Represents" value={value || '__container__'} items={[{value:'__container__',label:'Organizational container'},{value:'new',label:'Show — create or match by name'},...shows.map(show => ({value:show.id,label:`${show.title} (${show.abbreviation})`}))]} onValueChange={next => value = next === '__container__' ? '' : next}/></div>
<style>
  .show-designation { display: grid; gap: 4px; margin: 12px 0; color: var(--muted); font-size: 12px; }
</style>
