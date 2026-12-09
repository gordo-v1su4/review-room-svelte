import { error, json } from '@sveltejs/kit';
import { ConvexError } from 'convex/values';
import type { RequestHandler } from './$types';
import type { Id } from '../../../../convex/_generated/dataModel';
import { requireOwner } from '$lib/server/owner-auth';
import { db, personal } from '$lib/server/personal';

export const POST: RequestHandler = async ({ cookies, request }) => {
  requireOwner(cookies);
  const body = await request.json();
  let result;
  try { result = await db().mutation(personal.updateAssetReview, {
    assetId: String(body.assetId) as Id<'videos'>,
    status: body.status,
    rating: body.rating,
    versionId: body.versionId,
    expectedSourceRevision: body.expectedSourceRevision,
    shortlisted: body.shortlisted,
    viewed: body.viewed
  }); } catch (cause) {
    const data = cause instanceof ConvexError ? cause.data : null;
    if (data && typeof data === 'object' && 'code' in data && data.code === 'RATING_CONFLICT') {
      throw error(409, 'Rating changed in another session. Reload this take before saving.');
    }
    throw cause;
  }
  return json({ ok: true, ...result }, { headers: { 'cache-control': 'no-store' } });
};
