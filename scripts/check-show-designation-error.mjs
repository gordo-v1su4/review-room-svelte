import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
page.setDefaultTimeout(10000);
await page.route('**/api/owner-processing', route => route.fulfill({ json: [] }));
await page.route('**/api/owner-changes**', route => route.fulfill({ json: { cursor: String(Date.now()), assets: [], versions: [], removedAssetIds: [] } }));
await page.route('**/api/owner-media/**', route => route.fulfill({ status: 404 }));
await page.route('**/api/owner-version-metadata**', route => {
  const id = new URL(route.request().url()).searchParams.get('versionId');
  return route.fulfill({ json: { id, assetId: id[0], version: Number(id.at(-1)), processingState: 'ready', hasPoster: false, sizeBytes: 100, mimeType: 'video/mp4', excluded: false, metadata: null, metadataUpdatedAt: null, rating: 0, source_revision: 0 } });
});
await page.route('**/studio?/*', route => route.fulfill({ status: 503, body: 'Temporary test outage' }));
try {
  await page.goto(process.env.REVIEW_DESIGNATION_URL ?? 'http://127.0.0.1:5275/dev/version-ratings');
  await page.getByRole('button', { name: 'Open RATING_a', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Set as Show', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Set Version rating checks as Show', exact: true });
  await dialog.waitFor();
  await dialog.getByRole('button', { name: 'Set as Show', exact: true }).click();
  await dialog.getByRole('alert').filter({ hasText: '503' }).waitFor();
  assert.equal(await dialog.isVisible(), true);
  assert.equal((await dialog.getByRole('alert').innerText()).includes('Managed/imported'), false);
  await mkdir('output/playwright', { recursive: true });
  await page.screenshot({ path: 'output/playwright/show-designation-error.png' });
  console.log('PASS: failed Show designation retains its HTTP cause and retryable form without an invented protection diagnosis');
} finally { await browser.close(); }
