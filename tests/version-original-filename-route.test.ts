import { test, expect, mock } from 'bun:test';

// Route seam: the SvelteKit handler with Convex replaced, so the request shape, idempotency key and errors are checked.
const calls: { args: Record<string, unknown> }[] = [];
let reply: () => Promise<unknown> = async () => ({});
mock.module('$lib/server/personal', () => ({ db: () => ({ mutation: async (_fn: unknown, args: Record<string, unknown>) => { calls.push({ args }); return await reply(); } }) }));
const automationHttp = await import('../src/lib/server/automation-http');
mock.module('$lib/server/automation-http', () => automationHttp);
const route = await import('../src/routes/api/v1/versions/[versionId]/original-filename/+server');
const bearer = 'rr_v1_' + 'a'.repeat(43);
const put = (body: unknown, headers: Record<string, string> = { authorization: `Bearer ${bearer}`, 'idempotency-key': 'rename-0001' }) =>
  route.PUT({ params: { versionId: 'version-1' }, request: new Request('http://test/api/v1/versions/version-1/original-filename', { method: 'PUT', headers, body: JSON.stringify(body) }) } as never);

test('PUT /api/v1/versions/{versionId}/original-filename forwards one version and name with the idempotency key', async () => {
  calls.length = 0;
  reply = async () => ({ versionId: 'version-1', assetId: 'asset-1', originalFilename: 'hf_abc.mp4' });
  const response = await put({ originalFilename: 'hf_abc.mp4' });
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(await response.json()).toEqual({ versionId: 'version-1', assetId: 'asset-1', originalFilename: 'hf_abc.mp4' });
  expect(calls[0].args).toMatchObject({ versionId: 'version-1', originalFilename: 'hf_abc.mp4', requestKey: 'rename-0001' });
  expect(calls[0].args.keyDigest).toMatch(/^[a-f0-9]{64}$/);
  expect(calls[0].args.bodyDigest).toMatch(/^[a-f0-9]{64}$/);
});

test('the route rejects a missing name, a missing key or credential, and passes setter errors through', async () => {
  calls.length = 0;
  expect((await put({})).status).toBe(400);
  expect((await put({ originalFilename: 5 })).status).toBe(400);
  expect((await put({ originalFilename: 'a.mp4' }, { authorization: `Bearer ${bearer}` })).status).toBe(400);
  expect((await put({ originalFilename: 'a.mp4' }, { 'idempotency-key': 'rename-0001' })).status).toBe(401);
  expect(calls).toHaveLength(0);
  reply = async () => { throw new Error('Uncaught Error: Original filename must be 1–240 characters with no slashes or control characters\n  at handler'); };
  const bad = await put({ originalFilename: 'a/b.mp4' });
  expect(bad.status).toBe(400);
  expect(await bad.json()).toEqual({ error: 'Original filename must be 1–240 characters with no slashes or control characters' });
  reply = async () => { throw new Error('Version unavailable'); };
  expect((await put({ originalFilename: 'a.mp4' })).status).toBe(404);
});
