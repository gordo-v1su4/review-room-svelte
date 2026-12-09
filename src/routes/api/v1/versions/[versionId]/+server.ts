import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import type { Id } from '../../../../../../convex/_generated/dataModel';
import { internal } from '../../../../../../convex/_generated/api';
import { db } from '$lib/server/personal';
import { automationError, automationRequest } from '$lib/server/automation-http';

/** Permanently delete one non-current version of an asset in a locked folder the calling credential owns. */
export const DELETE: RequestHandler = async (event) => {
  try {
    const versionId = event.params.versionId as Id<'assetVersions'>;
    const auth = automationRequest(event, { versionId });
    const result = await db().mutation(internal.automation.deleteVersion, { ...auth, versionId });
    return json(result, { headers: { 'cache-control': 'no-store' } });
  } catch (cause) { return automationError(cause); }
};
