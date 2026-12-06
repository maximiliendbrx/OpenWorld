import { supabase } from './supabase';
import type { CatalogEntry, CatalogFolder, CatalogList, CatalogListEntry, CatalogRoute } from './catalog';

const PAGE = 1000;
type Row = Record<string, any>;

/** Lit une table entière, par pages (l’API renvoie au plus 1 000 lignes à la fois). */
async function readAll(table: string, columns: string): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from(table).select(columns).order('id').range(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...(data as unknown as Row[]));
    if (data.length < PAGE) return rows;
  }
}

/** Les droits sont vérifiés par la base : une écriture refusée ne touche aucune ligne, ce qu’on signale ici. */
async function changed(request: PromiseLike<{ data: unknown[] | null; error: unknown }>): Promise<void> {
  const { data, error } = await request;
  if (error) throw error;
  if (!data?.length) throw new Error('Modification refusée.');
}

export async function isCatalogAdmin(userId: string): Promise<boolean> {
  const { data, error } = await supabase.from('openworld_admins').select('user_id').eq('user_id', userId).maybeSingle();
  return !error && Boolean(data);
}

/** Dossiers où un administrateur a autorisé cette personne à ajouter (vide si le script des contributeurs n’est pas en place). */
export async function contributorFolders(userId: string): Promise<string[]> {
  const { data, error } = await supabase.from('openworld_catalog_contributors').select('folder_id').eq('user_id', userId);
  return error || !data ? [] : data.map(row => row.folder_id as string);
}

export type Contributor = { userId: string; email: string };
export async function listContributors(folderId: string): Promise<Contributor[]> {
  const { data, error } = await supabase.rpc('openworld_catalog_contributors_list', { target: folderId });
  if (error) throw error;
  return (data as Row[]).map(row => ({ userId: row.user_id, email: row.email }));
}
/** « not_found » : aucun compte confirmé n’utilise cette adresse. */
export async function addContributor(folderId: string, address: string): Promise<'ok' | 'not_found'> {
  const { data, error } = await supabase.rpc('openworld_catalog_contributor_add', { target: folderId, address });
  if (error) throw error;
  return data === 'ok' ? 'ok' : 'not_found';
}
export async function removeContributor(folderId: string, userId: string): Promise<void> {
  const { error } = await supabase.rpc('openworld_catalog_contributor_remove', { target: folderId, member: userId });
  if (error) throw error;
}

export async function listCatalog(): Promise<{ folders: CatalogFolder[]; routes: CatalogRoute[]; lists: CatalogList[] }> {
  // L’auteur (created_by) n’existe qu’une fois le script des contributeurs exécuté : sans lui, la bibliothèque reste lisible.
  const withAuthor = (table: string, columns: string) => readAll(table, `${columns},created_by`).catch(() => readAll(table, columns));
  const [folders, routes, lists] = await Promise.all([
    readAll('openworld_catalog_folders', 'id,parent_id,name'),
    withAuthor('openworld_catalog_routes', 'id,folder_id,name,activity,distance_m,ascent_m,stages'),
    withAuthor('openworld_catalog_lists', 'id,folder_id,name,point_count,icons'),
  ]);
  return {
    folders: folders.map(f => ({ id: f.id, parentId: f.parent_id, name: f.name })),
    routes: routes.map(r => ({ id: r.id, folderId: r.folder_id, name: r.name, activity: r.activity, distance: r.distance_m, ascent: r.ascent_m, stages: r.stages, createdBy: r.created_by ?? null })),
    lists: lists.map(l => ({ id: l.id, folderId: l.folder_id, name: l.name, count: l.point_count, icons: l.icons, createdBy: l.created_by ?? null })),
  };
}

export async function readCatalogRoute(id: string): Promise<unknown> {
  const { data, error } = await supabase.from('openworld_catalog_routes').select('snapshot').eq('id', id).single();
  if (error) throw error;
  return data.snapshot;
}

export const createFolder = (name: string, parentId: string | null) => changed(supabase.from('openworld_catalog_folders').insert({ name, parent_id: parentId }).select('id'));
export const renameFolder = (id: string, name: string) => changed(supabase.from('openworld_catalog_folders').update({ name }).eq('id', id).select('id'));
export const moveFolder = (id: string, parentId: string | null) => changed(supabase.from('openworld_catalog_folders').update({ parent_id: parentId }).eq('id', id).select('id'));
export const deleteFolder = (id: string) => changed(supabase.from('openworld_catalog_folders').delete().eq('id', id).select('id'));

export const publishRoute = (folderId: string | null, entry: CatalogEntry) => changed(supabase.from('openworld_catalog_routes').insert({ folder_id: folderId, name: entry.name, activity: entry.activity, distance_m: entry.distance, ascent_m: entry.ascent, stages: entry.stages, snapshot: entry.snapshot }).select('id'));
export const renameRoute = (id: string, name: string) => changed(supabase.from('openworld_catalog_routes').update({ name }).eq('id', id).select('id'));
export const moveRoute = (id: string, folderId: string | null) => changed(supabase.from('openworld_catalog_routes').update({ folder_id: folderId }).eq('id', id).select('id'));
export const deleteRoute = (id: string) => changed(supabase.from('openworld_catalog_routes').delete().eq('id', id).select('id'));

export async function readCatalogList(id: string): Promise<unknown> {
  const { data, error } = await supabase.from('openworld_catalog_lists').select('points').eq('id', id).single();
  if (error) throw error;
  return data.points;
}

export const publishList = (folderId: string | null, entry: CatalogListEntry) => changed(supabase.from('openworld_catalog_lists').insert({ folder_id: folderId, name: entry.name, point_count: entry.count, icons: entry.icons, points: entry.points }).select('id'));
export const renameList = (id: string, name: string) => changed(supabase.from('openworld_catalog_lists').update({ name }).eq('id', id).select('id'));
export const moveList = (id: string, folderId: string | null) => changed(supabase.from('openworld_catalog_lists').update({ folder_id: folderId }).eq('id', id).select('id'));
export const deleteList = (id: string) => changed(supabase.from('openworld_catalog_lists').delete().eq('id', id).select('id'));
