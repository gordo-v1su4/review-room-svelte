import type { MutationCtx, QueryCtx } from '../_generated/server';
import type { Id } from '../_generated/dataModel';
import { allocateShowAbbreviation, proposeDeliverableCodes } from './showNaming';
import { parseProductionCode } from './shotCode';

export type ShowDesignation = { isShow?: boolean; showId?: Id<'shows'> };

/** Creation and linking happen in the same transaction as the location. */
export async function designateShow(ctx: MutationCtx, ownerId: Id<'appUsers'>, name: string, input: ShowDesignation) {
  if (input.showId) {
    const show = await ctx.db.get(input.showId);
    if (!show || show.createdBy !== ownerId) throw new Error('Show unavailable');
    return show._id;
  }
  if (!input.isShow) return undefined;
  const title = name.trim();
  const nameKey = title.normalize('NFKC').toLocaleLowerCase('en').replace(/\s+/g, ' ');
  const shows = await ctx.db.query('shows').withIndex('by_creator', q => q.eq('createdBy', ownerId)).collect();
  const existing = shows.find(show => show.nameKey === nameKey);
  if (existing) return existing._id;
  // Do not assign the prefix of a pre-existing imported production code to a new show.
  const projects = await ctx.db.query('projects').withIndex('by_creator', q => q.eq('createdBy', ownerId)).collect();
  const assets = (await Promise.all(projects.map(project => ctx.db.query('videos').withIndex('by_project', q => q.eq('projectId', project._id)).collect()))).flat();
  const folders = (await Promise.all(projects.map(project => ctx.db.query('projectFolders').withIndex('by_project', q => q.eq('projectId', project._id)).collect()))).flat();
  const matchesName = (value: string) => value.normalize('NFKC').trim().toLocaleLowerCase('en').replace(/\s+/g, ' ') === nameKey;
  const matchingProjects = new Set(projects.filter(project => matchesName(project.title)).map(project => project._id));
  const matchingFolders = new Set(folders.filter(folder => matchesName(folder.title)).map(folder => folder._id));
  let expanded = true;
  while (expanded) { expanded = false; for (const folder of folders) if (folder.parentFolderId && matchingFolders.has(folder.parentFolderId) && !matchingFolders.has(folder._id)) { matchingFolders.add(folder._id); expanded = true; } }
  const prefixOf = (code?: string) => { const prefix = code ? parseProductionCode(code)?.show : undefined; return prefix?.length === 3 && /^[A-Z]{3}$/.test(prefix) ? [prefix] : []; };
  const legacy = new Set(assets.filter(asset => matchingProjects.has(asset.projectId) || !!asset.folderId && matchingFolders.has(asset.folderId)).flatMap(asset => prefixOf(asset.assetCode)));
  if (legacy.size > 1) throw new Error('This imported show has several declared prefixes; resolve its identity before creating another location');
  const declared = [...legacy][0];
  if (declared && shows.some(show => show.abbreviation === declared && show.nameKey !== nameKey)) throw new Error('Imported prefix already belongs to another show');
  const used = new Set([...shows.map(show => show.abbreviation), ...assets.flatMap(asset => prefixOf(asset.assetCode))]);
  const abbreviation = declared ?? allocateShowAbbreviation(title, used);
  return await ctx.db.insert('shows', { title, nameKey, abbreviation, createdBy: ownerId, createdAt: Date.now() });
}

/** Nearest explicitly designated folder wins; ordinary descendants inherit their show. */
export async function showForLocation(ctx: QueryCtx | MutationCtx, projectId: Id<'projects'>, folderId?: Id<'projectFolders'>) {
  const project = await ctx.db.get(projectId);
  if (!project) throw new Error('Project unavailable');
  const seen = new Set<string>();
  let current = folderId;
  while (current) {
    if (seen.has(current)) throw new Error('Invalid folder hierarchy');
    seen.add(current);
    const folder = await ctx.db.get(current);
    if (!folder || folder.projectId !== projectId) throw new Error('Folder unavailable');
    if (folder.showId) return await ctx.db.get(folder.showId);
    current = folder.parentFolderId;
  }
  return project.showId ? await ctx.db.get(project.showId) : null;
}

/** Includes live reservations, so concurrent starts cannot silently become versions of one another. */
export async function occupiedShowCodes(ctx: QueryCtx | MutationCtx, ownerId: Id<'appUsers'>) {
  const projects = await ctx.db.query('projects').withIndex('by_creator', q => q.eq('createdBy', ownerId)).collect();
  const codes = new Set<string>();
  for (const project of projects) {
    for (const asset of await ctx.db.query('videos').withIndex('by_project', q => q.eq('projectId', project._id)).collect()) {
      if (asset.assetCode) codes.add(asset.assetCode);
    }
    for (const session of await ctx.db.query('uploadSessions').withIndex('by_project', q => q.eq('projectId', project._id)).collect()) {
      if (session.assetCode && session.expiresAt > Date.now() && ['pending', 'finalizing'].includes(session.status)) codes.add(session.assetCode);
    }
  }
  return codes;
}

export async function proposeWholeWork(ctx: QueryCtx, ownerId: Id<'appUsers'>, input: { projectId: Id<'projects'>; folderId?: Id<'projectFolders'>; kind: 'trailer' | 'episode'; count: number }) {
  if (!Number.isInteger(input.count) || input.count < 1 || input.count > 100) throw new Error('Choose 1–100 files');
  const show = await showForLocation(ctx, input.projectId, input.folderId);
  if (!show || show.createdBy !== ownerId) return { show: null, codes: [] };
  const used = await occupiedShowCodes(ctx, ownerId);
  // Existing declared production context is inherited, never inferred from a container such as Trailer Feed.
  let folder = input.folderId ? await ctx.db.get(input.folderId) : null;
  let context = '';
  while (folder) {
    if (/^(?:TR\d{3}|EP\d{3}|S\d)(?:\b|_)/.test(folder.title)) { context = folder.title; break; }
    if (folder.showId) break;
    folder = folder.parentFolderId ? await ctx.db.get(folder.parentFolderId) : null;
  }
  const codes = proposeDeliverableCodes(show.abbreviation, used, input.kind, input.count, context);
  return { show: { id: show._id, title: show.title, abbreviation: show.abbreviation }, codes };
}
