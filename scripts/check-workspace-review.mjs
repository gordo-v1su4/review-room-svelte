// Run against bun dev. Hold actual workspace requests at the HTTP boundary.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';

const clip = execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=24',
  '-t', '5', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', 'frag_keyframe+empty_moov', '-f', 'mp4', 'pipe:1']);
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  page.setDefaultTimeout(10000);
  page.setDefaultNavigationTimeout(45000);
  page.on('pageerror', error => console.error(error.message));
  const writes = [];
  const first = Promise.withResolvers();
  await page.route('**/api/owner-review', async route => {
    const { status } = route.request().postDataJSON();
    if (status) {
      writes.push(status);
      if (writes.length === 1) await first.promise;
      if (status === 'omitted') return route.fulfill({ status: 503, body: 'Offline' });
    }
    await route.fulfill({ json: { ok: true } });
  });
  await page.route('**/api/owner-processing', route => route.fulfill({ json: ['a', 'b'].map(id => ({
    assetId: id, versionId: 'version-' + id, versionNumber: 1, updatedAt: 3, ready: true,
    job: { _id: 'job-' + id, assetId: id, versionId: 'version-' + id, attempt: 1, status: 'ready', stage: 'finalize', createdAt: 1, updatedAt: 3 }
  })) }));
  await page.route('**/api/owner-media/**', route => route.fulfill({ body: clip, contentType: 'video/mp4' }));
  await page.goto((process.env.PROCESSING_TEST_URL ?? 'http://127.0.0.1:5173') + '/dev/processing-workspace');
  await page.getByRole('button', { name: /20261002/ }).first().click({ timeout: 30000 });
  const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  await page.getByText('VER ' + version, { exact: true }).waitFor();
  const menu = page.getByRole('button', { name: /Change status for VID_CHECK_a/ });
  const choose = async name => {
    await menu.click();
    await page.getByRole('menuitemradio', { name, exact: true }).click();
  };
  await choose('In progress');
  assert.equal(await menu.getAttribute('data-status'), 'in_progress');
  await choose('Not started');
  await choose('Final');
  assert.equal(await menu.getAttribute('data-status'), 'final');
  assert.deepEqual(writes, ['in_progress']);
  const saved = page.waitForResponse(r => r.url().endsWith('/api/owner-review') && r.request().postDataJSON().status === 'final');
  first.resolve();
  await saved;
  assert.deepEqual(writes, ['in_progress', 'final']);
  await choose('Omitted');
  await page.getByText(/status was not saved/i).waitFor();
  assert.equal(await menu.getAttribute('data-status'), 'final');
  console.log('PASS immediate status updates, last selection saved, rollback on failure');

  const video = page.locator('.player video');
  await page.getByRole('button', { name: 'Open VID_CHECK_a', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.player video')?.readyState >= 2);
  assert.ok(await video.evaluate(v => v.paused));
  await page.keyboard.press('Space');
  await page.waitForFunction(() => {
    const player = document.querySelector('.player video');
    return player && !player.paused && player.currentTime > 0.35;
  }, undefined, { timeout: 2500 });
  await page.keyboard.press('Space');
  assert.ok(await video.evaluate(v => v.paused));
  await page.keyboard.press('ArrowRight');
  await page.locator('.player video[aria-label="VID_CHECK_b"]').waitFor();
  await page.keyboard.press('Space');
  await page.waitForFunction(() => document.querySelector('.player video[aria-label="VID_CHECK_b"]')?.paused === false, undefined, { timeout: 2500 });
  await page.keyboard.press('Space');
  assert.ok(await video.evaluate(v => v.paused));
  const search = page.getByRole('textbox', { name: 'Search media' });
  await search.press('Space');
  assert.equal(await search.inputValue(), ' ');
  assert.ok(await video.evaluate(v => v.paused));
  await search.fill('');
  await page.locator('.card-name').filter({ hasText: 'VID_CHECK_b' }).click();
  await page.keyboard.press('Space');
  await page.waitForFunction(() => document.querySelector('.player video[aria-label="VID_CHECK_b"]')?.paused === false);
  await page.keyboard.press('Space');
  assert.ok(await video.evaluate(v => v.paused));
  const layout = page.getByRole('button', { name: /Media layout:/ });
  if (await layout.isVisible()) {
    await layout.click();
    await page.getByRole('menuitem', { name: 'Table view' }).click();
  } else await page.getByRole('button', { name: 'Table view' }).click();
  await page.locator('table .asset-title').filter({ hasText: 'VID_CHECK_a' }).click();
  await page.keyboard.press('Space');
  await page.waitForFunction(() => document.querySelector('.player video[aria-label="VID_CHECK_a"]')?.paused === false);
  await page.keyboard.press('Space');
  assert.ok(await video.evaluate(v => v.paused));
  console.log('PASS no autoplay, Space toggles from card, title and table, search keeps spaces');
} finally {
  await browser.close();
}
