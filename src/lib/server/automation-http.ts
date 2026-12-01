import { createHash } from 'node:crypto';
import { json } from '@sveltejs/kit';
import type { RequestEvent } from '@sveltejs/kit';

export function digest(value: string) { return createHash('sha256').update(value).digest('hex'); }

export function automationBearer(event: RequestEvent) {
  const bearer = event.request.headers.get('authorization')?.match(/^Bearer (rr_v1_[A-Za-z0-9_-]{40,})$/);
  if (!bearer) throw new Error('Automation credential unavailable');
  return digest(bearer[1]);
}

export function automationRequest(event: RequestEvent, body: unknown) {
  const requestKey = event.request.headers.get('idempotency-key') ?? '';
  if (!/^[a-zA-Z0-9._:-]{8,128}$/.test(requestKey)) throw new Error('Invalid idempotency key');
  return { keyDigest: automationBearer(event), requestKey, bodyDigest: digest(JSON.stringify(body)) };
}

export function automationError(cause: unknown) {
  const message = cause instanceof Error ? cause.message : String(cause);
  const known = [
    ['Automation credential unavailable', 401],
    ['Automation scope denied', 403],
    ['Idempotency key reused', 409],
    ['Invalid idempotency key', 400],
    ['Unsupported upload', 400],
    ['Upload metadata invalid', 400],
    ['Upload class does not match', 400],
    ['Upload verification failed', 409],
    ['Uploaded original did not match', 409],
    ['Upload has not reached storage', 409],
    ['Poster size is invalid', 400],
    ['title must', 400],
    ['Folder already exists', 409],
    ['Folder must be empty and disconnected before adoption', 409],
    ['Folder adoption must be a separate request', 400],
    ['Folder is locked', 403],
    ['Folder link must be', 400],
    ['Folder link requires', 403],
    ['Version not ready', 409],
    ['Delete denied', 403],
    ['Version is current', 409],
    ['Version is the only version', 409],
    ['Version is published', 409],
    ['Processing in progress', 409],
    ['Replacement upload in progress', 409],
    ['Asset is not ready', 409],
    ['Invalid cursor', 400],
    ['Asset code must be', 400],
    ['Asset code already exists', 409],
    ['Asset code applies only to new assets', 400],
    ['Locked folders can only be created by an automation credential', 403],
    ['Move or remove subfolders first', 409],
    ['Upload in progress in this folder', 409],
    ['Parent folder belongs', 400],
    ['Folder cycle', 400],
    ['Original filename must', 400],
    ['unavailable', 404],
    ['Invalid brand color', 400],
    ['ArgumentValidationError', 400],
    ['InvalidId', 400],
    ['Unexpected end of JSON input', 400],
  ] as const;
  const result = known.find(([fragment]) => message.includes(fragment));
  // Messages written for API callers are passed through whole; everything else maps to its fragment.
  const lockDetail = message.match(/Folder is locked: .*? in Review Room/)?.[0] ?? message.match(/Asset code must be .*?BLR_S1_TRL01/)?.[0]
    ?? message.match(/Folder link must be .*?500 characters/)?.[0] ?? message.match(/Folder link requires a locked folder owned by the caller/)?.[0]
    ?? message.match(/Version not ready: processing is [a-z]+/)?.[0] ?? message.match(/Version unavailable: its asset is archived/)?.[0]
    ?? message.match(/Delete denied: .*? owned by this credential/)?.[0] ?? message.match(/Version is (?:current|the only version|published): [^\n]*/)?.[0]
    ?? message.match(/Original filename must be [^\n]*/)?.[0];
  const publicMessage = result?.[0] === 'ArgumentValidationError' || result?.[0] === 'InvalidId' ? 'Request contains an invalid ID or argument' : lockDetail ?? result?.[0] ?? 'Automation request failed';
  return json({ error: publicMessage },
    { status: result?.[1] ?? 500, headers: { 'cache-control': 'no-store' } });
}
