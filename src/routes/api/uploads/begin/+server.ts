import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import type { FunctionReturnType } from 'convex/server';
import type { Id } from '../../../../../convex/_generated/dataModel';
import { requireOwner } from '$lib/server/owner-auth';
import { db, personal, posterKey, stagingKey, uploadUrl } from '$lib/server/personal';

export const POST: RequestHandler = async ({ cookies, request }) => {
  requireOwner(cookies);
  const body = await request.json();
  let session: FunctionReturnType<typeof personal.beginUpload>;
  try {
    session = await db().mutation(personal.beginUpload, {
      projectId: String(body.projectId) as Id<'projects'>,
      folderId: body.folderId ? String(body.folderId) as Id<'projectFolders'> : undefined,
      assetId: body.assetId ? String(body.assetId) as Id<'videos'> : undefined,
      confirmedAssetCode: body.confirmedAssetCode === undefined ? undefined : String(body.confirmedAssetCode),
      originalFilename: String(body.name), mimeType: String(body.type), sizeBytes: Number(body.size)
    });
  } catch (cause) {
    if (cause instanceof Error && cause.message.includes('Name already reserved')) return json({ error: 'That name was reserved by another upload. Cancel this import and choose the file again to review a fresh name.' }, { status: 409 });
    throw cause;
  }
  const url = await uploadUrl(stagingKey(session.objectKey), String(body.type));
  const posterUrl = await uploadUrl(stagingKey(posterKey(session.objectKey)), 'image/jpeg');
  return json({ sessionId: session.sessionId, url, posterUrl, expiresAt: session.expiresAt }, { headers: { 'cache-control': 'no-store' } });
};
