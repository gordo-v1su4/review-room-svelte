import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
page.on('pageerror', error => console.error('PAGE ERROR:', error.message));
const states = new Map([['a-v1', { rating: 4, source_revision: 0 }], ['a-v2', { rating: 1, source_revision: 0 }], ['b-v1', { rating: 3, source_revision: 0 }], ['b-v2', { rating: 0, source_revision: 0 }]]);
const commands = [];
let release;
await page.route('**/api/owner-processing', route => route.fulfill({ json: [] }));
await page.route('**/api/owner-changes**', route => route.fulfill({ json: { cursor: String(Date.now()), assets: [], versions: [], removedAssetIds: [] } }));
await page.route('**/api/owner-media/**', route => route.fulfill({ status: 404 }));
await page.route('**/api/owner-version-metadata**', route => {
  const id = new URL(route.request().url()).searchParams.get('versionId');
  return route.fulfill({ json: { id, assetId: id[0], version: Number(id.at(-1)), processingState: 'ready', hasPoster: false, sizeBytes: 100, mimeType: 'video/mp4', excluded: false, metadata: null, metadataUpdatedAt: null, ...states.get(id) } });
});
await page.route('**/api/owner-review', async route => {
  const command = route.request().postDataJSON();
  if (command.rating === undefined) return route.fulfill({ json: { ok: true } });
  commands.push(command);
  const previous = states.get(command.versionId);
  assert.equal(command.expectedSourceRevision, previous.source_revision);
  const next = { rating: command.rating, source_revision: previous.source_revision + 1 };
  states.set(command.versionId, next);
  if (release) await release.wait;
  await route.fulfill({ json: { ok: true, versionId: command.versionId, ...next } });
});
const star = (asset, rating) => page.getByRole('button', { name: `Rate RATING_${asset} ${rating} stars`, exact: true });
const pressed = async (asset, rating) => { await page.waitForFunction(({asset, rating}) => document.querySelector(`[aria-label="Rate RATING_${asset} ${rating} stars"]`)?.getAttribute('aria-pressed') === 'true', {asset, rating}); };
try {
  await page.goto(process.env.REVIEW_RATINGS_URL ?? 'http://127.0.0.1:5277/dev/version-ratings');
  await pressed('a', 1);
  // Version pickers retain distinct stars without changing the canonical current take.
  const pick = async version => {
    await page.getByLabel(/^Version of RATING_a:/).click();
    await page.getByRole('option', { name: new RegExp(`v00${version}`) }).click();
  };
  await pick(1);
  await pressed('a', 4);
  await pick(2);
  await pressed('a', 1);
  console.log('PASS: card v001/v002 selection restores the exact take stars');
  release = {}; release.wait = new Promise(resolve => release.done = resolve);
  const requested = page.waitForRequest(request => request.url().endsWith('/api/owner-review') && request.postDataJSON().rating === 5);
  await star('a', 5).click();
  await requested;
  await pick(1);
  await pressed('a', 4);
  const completed = page.waitForResponse(response => response.url().endsWith('/api/owner-review') && response.request().postDataJSON().rating === 5);
  release.done(); release = undefined;
  await completed;
  await pressed('a', 4);
  await pick(2);
  await pressed('a', 5);
  assert.equal(commands[0].versionId, 'a-v2');
  console.log('PASS: delayed save stays on its captured version after switching takes');
  await pick(1);
  await page.getByRole('checkbox', { name: 'Select RATING_a', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Select RATING_b', exact: true }).click();
  await page.getByRole('button', { name: 'Review selected clips', exact: true }).click();
  await page.getByRole('menuitem', { name: '2 stars', exact: true }).click();
  await pressed('a', 2); await pressed('b', 2);
  assert.deepEqual(commands.slice(-2).map(command => command.versionId).sort(), ['a-v1', 'b-v2']);
  await page.getByRole('button', { name: 'Open RATING_a', exact: true }).click();
  assert.equal(await page.getByRole('button', { name: 'Rate 2 stars', exact: true }).getAttribute('aria-pressed'), 'true');
  console.log('PASS: multi-selected rating captures each displayed version and review matches the card');
  await mkdir('output/playwright', { recursive: true });
  await page.screenshot({ path: 'output/playwright/version-ratings.png' });
} catch (cause) {
  console.error((await page.locator('body').innerText()).slice(0, 4000));
  throw cause;
} finally { release?.done(); await browser.close(); }
