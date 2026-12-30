import adapter from '@sveltejs/adapter-node';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { readFileSync } from 'node:fs';

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const revision = process.env.REVIEW_ROOM_BUILD_REVISION || 'local';
export default {
  preprocess: vitePreprocess(),
  kit: { adapter: adapter(), version: { name: `${version}+${revision}` } }
};
