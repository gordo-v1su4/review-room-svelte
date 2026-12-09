import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import type { Id } from '../../../../../../../convex/_generated/dataModel';
import { internal } from '../../../../../../../convex/_generated/api';
import { db } from '$lib/server/personal';
import { automationError, automationRequest } from '$lib/server/automation-http';

/** Sets one version's original filename (e.g. the Higgsfield hf_… name). Other versions and the asset's other fields are untouched. */
export const PUT: RequestHandler = async (event) => {
  try {
    const body = await event.request.json();
    if (typeof body?.originalFilename !== 'string') return json({ error: 'originalFilename must be a string' }, { status: 400 });
    const versionId = event.params.versionId as Id<'assetVersions'>;
    const auth = automationRequest(event, { versionId, originalFilename: body.originalFilename });
    const result = await db().mutation(internal.automation.setVersionOriginalFilename, { ...auth, versionId, originalFilename: body.originalFilename });
    return json(result, { headers: { 'cache-control': 'no-store' } });
  } catch (cause) { return automationError(cause); }
};
