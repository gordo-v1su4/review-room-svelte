import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import type { Id } from '../../../../../../convex/_generated/dataModel';
import { internal } from '../../../../../../convex/_generated/api';
import { db } from '$lib/server/personal';
import { automationError, automationRequest } from '$lib/server/automation-http';

/** Permanently delete one asset that sits in a locked folder the calling credential owns. */
export const DELETE: RequestHandler = async (event) => {
  try {
    const assetId = event.params.assetId as Id<'videos'>;
    const auth = automationRequest(event, { assetId });
    const result = await db().mutation(internal.automation.deleteAsset, { ...auth, assetId });
    return json(result, { headers: { 'cache-control': 'no-store' } });
  } catch (cause) { return automationError(cause); }
};
