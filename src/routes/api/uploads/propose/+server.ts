import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import type { Id } from '../../../../../convex/_generated/dataModel';
import { requireOwner } from '$lib/server/owner-auth';
import { db, personal } from '$lib/server/personal';

export const POST: RequestHandler = async ({ cookies, request }) => {
  requireOwner(cookies);
  const body = await request.json();
  if (body.kind !== 'trailer' && body.kind !== 'episode') return json({ error: 'Choose Trailer or Episode' }, { status: 400 });
  const proposal = await db().query(personal.proposeUpload, { projectId: String(body.projectId) as Id<'projects'>,
    ...(body.folderId ? { folderId: String(body.folderId) as Id<'projectFolders'> } : {}), kind: body.kind, count: Number(body.count) });
  return json(proposal, { headers: { 'cache-control': 'no-store' } });
};
