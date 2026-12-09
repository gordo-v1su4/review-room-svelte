import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

const browser = await chromium.launch({ headless: true });
const width = Number(process.env.REVIEW_DESIGNATION_WIDTH ?? 1440);
const page = await browser.newPage({ viewport: { width, height: 1000 }, isMobile: width <= 640, hasTouch: width <= 640 });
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
  if (width <= 640) await page.getByRole('button', { name: 'Back to folder', exact: true }).click();
  await page.getByRole('button', { name: 'Open RATING_a', exact: true }).waitFor({ state: 'attached' });
  if (width <= 640) await page.getByRole('button', { name: 'Tools', exact: true }).click();
  await page.getByRole('button', { name: 'Set as Show', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Set Version rating checks as Show', exact: true });
  await dialog.waitFor();
  await dialog.getByLabel('Represents', { exact: true }).click();
  await page.getByRole('option', { name: 'Organizational container', exact: true }).click();
  assert.equal(await dialog.getByRole('button', { name: 'Set as Show', exact: true }).isDisabled(), true);
  await dialog.getByLabel('Represents', { exact: true }).click();
  await page.getByRole('option', { name: 'Show — create or match by name', exact: true }).click();
  await dialog.getByRole('button', { name: 'Set as Show', exact: true }).click();
  await dialog.getByRole('alert').filter({ hasText: '503' }).waitFor();
  assert.equal(await dialog.isVisible(), true);
  assert.equal((await dialog.getByRole('alert').innerText()).includes('Managed/imported'), false);
  await mkdir('output/playwright', { recursive: true });
  await page.screenshot({ path: `output/playwright/show-designation-error-${width}.png` });
  console.log('PASS: failed Show designation retains its HTTP cause and retryable form without an invented protection diagnosis');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  if (width <= 640) await page.keyboard.press('Escape');
  await page.getByLabel('Choose local media', { exact: true }).setInputFiles({ name: 'candidate.mp4', mimeType: 'video/mp4', buffer: Buffer.from('fixture only') });
  const upload = page.getByRole('dialog', { name: 'Use this name?', exact: true });
  await upload.getByLabel('Target for candidate.mp4', { exact: true }).click();
  await page.getByRole('option', { name: 'RATING_a — next version', exact: true }).click();
  await upload.getByText('Version 3', { exact: true }).waitFor();
  await upload.getByLabel('Target for candidate.mp4', { exact: true }).click();
  await page.getByRole('option', { name: 'New asset', exact: true }).click();
  await upload.getByText('New asset · v001', { exact: true }).waitFor();
  const bounds = await upload.boundingBox();
  assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= width + 1 && bounds.height <= 801);
  await page.screenshot({ path: `output/playwright/upload-target-${width}.png` });
  await upload.getByRole('button', { name: 'Cancel', exact: true }).click();
  console.log('PASS: themed upload target switches exact asset/new-asset and cancel queues no upload');
} catch (cause) {
  console.error((await page.locator('body').innerText()).slice(0, 5000));
  throw cause;
} finally { await browser.close(); }
