import { compactRoute } from './compact';
import { importGpx } from './gpx';
import { routeKey, type Activity, type Route } from './routing';
import { isSnapshot, normalizeSnapshot, type SavedRoute, type Snapshot } from './storage';

/** Bibliothèque de parcours connus : des dossiers imbriqués contenant des parcours que seuls les administrateurs modifient. */
export type CatalogFolder = { id: string; parentId: string | null; name: string };
export type CatalogRoute = { id: string; folderId: string | null; name: string; activity: Activity; distance: number; ascent: number | null; stages: number };
export type CatalogEntry = { name: string; activity: Activity; distance: number; ascent: number | null; stages: number; snapshot: Snapshot };

/** Points de tracé conservés par parcours publié (assez pour suivre fidèlement une étape de plus de 200 km). */
const GEOMETRY_BUDGET = 40_000;
export const MAX_NAME = 100;

const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name, 'fr', { numeric: true, sensitivity: 'base' });
export const childFolders = (folders: CatalogFolder[], parentId: string | null) => folders.filter(f => f.parentId === parentId).sort(byName);
export const folderRoutes = (routes: CatalogRoute[], folderId: string | null) => routes.filter(r => r.folderId === folderId).sort(byName);

/** Chemin de la racine jusqu’au dossier (vide pour la racine). */
export function folderPath(folders: CatalogFolder[], id: string | null): CatalogFolder[] {
  const path: CatalogFolder[] = [];
  const seen = new Set<string>();
  while (id && !seen.has(id)) {
    seen.add(id);
    const folder = folders.find(f => f.id === id);
    if (!folder) break;
    path.unshift(folder);
    id = folder.parentId;
  }
  return path;
}

/** Le dossier et tous ses sous-dossiers. */
export function subtree(folders: CatalogFolder[], id: string): Set<string> {
  const ids = new Set([id]);
  for (const current of ids) for (const folder of folders) if (folder.parentId === current) ids.add(folder.id);
  return ids;
}

export function routeCount(folders: CatalogFolder[], routes: CatalogRoute[], id: string): number {
  const ids = subtree(folders, id);
  return routes.filter(r => r.folderId && ids.has(r.folderId)).length;
}

export const isEmptyFolder = (folders: CatalogFolder[], routes: CatalogRoute[], id: string) => !folders.some(f => f.parentId === id) && !routes.some(r => r.folderId === id);

/** Destinations possibles, dans l’ordre de l’arborescence. Un dossier déplacé ne peut pas aller dans sa propre branche. */
export function destinations(folders: CatalogFolder[], movingFolderId?: string): { id: string | null; label: string; depth: number }[] {
  const excluded = movingFolderId ? subtree(folders, movingFolderId) : new Set<string>();
  const list: { id: string | null; label: string; depth: number }[] = [{ id: null, label: 'Bibliothèque (racine)', depth: 0 }];
  const walk = (parentId: string | null, depth: number) => {
    if (depth > 20) return;
    for (const folder of childFolders(folders, parentId)) {
      if (excluded.has(folder.id)) continue;
      list.push({ id: folder.id, label: folder.name, depth });
      walk(folder.id, depth + 1);
    }
  };
  walk(null, 1);
  return list;
}

const totalAscent = (route: Route) => route.legAscents && route.legAscents.length && route.legAscents.every((v): v is number => v !== null) ? Math.round(route.legAscents.reduce<number>((sum, v) => sum + (v as number), 0)) : null;

/**
 * Prépare un parcours pour la publication : tracé conservé tel quel (allégé au-delà du budget), et rien de personnel
 * (listes de points, points obligatoires, identifiant dans « Mes parcours »). `null` si le tracé n’est pas calculé.
 */
export function catalogEntry(snapshot: Snapshot, name: string): CatalogEntry | null {
  const cached = snapshot.cached;
  if (!cached || snapshot.points.length < 2 || !(cached.route.distance > 0) || routeKey(cached.activity, cached.points, cached.avoidFastRoads) !== routeKey(snapshot.activity, snapshot.points, cached.avoidFastRoads)) return null;
  const title = (name.trim() || 'Sans nom').slice(0, MAX_NAME);
  const route = compactRoute(cached.route, GEOMETRY_BUDGET);
  const clean: Snapshot = { version: 1, name: title, activity: snapshot.activity, avoidFastRoads: cached.avoidFastRoads ?? false, points: snapshot.points, boundaries: snapshot.boundaries, cached: { activity: cached.activity, avoidFastRoads: cached.avoidFastRoads ?? false, points: snapshot.points, key: routeKey(cached.activity, snapshot.points, cached.avoidFastRoads), route } };
  return { name: title, activity: snapshot.activity, distance: Math.round(route.distance), ascent: totalAscent(route), stages: snapshot.boundaries.length + 1, snapshot: clean };
}

/** Un fichier GPX devient un parcours de la bibliothèque, sans recalcul du tracé. */
export function entryFromGpx(xml: string, fileName: string, activity: Activity): CatalogEntry {
  const imported = importGpx(xml, fileName.replace(/\.gpx$/i, '') || 'Parcours importé');
  const entry = catalogEntry({ version: 1, name: imported.name, activity, points: imported.points, boundaries: imported.boundaries, cached: { activity, points: imported.points, key: routeKey(activity, imported.points), route: imported.route } }, imported.name);
  if (!entry) throw new Error('Ce GPX ne contient pas de tracé exploitable.');
  return entry;
}

/** Relit un parcours reçu de la base ; refuse tout contenu mal formé. */
export function readCatalogSnapshot(value: unknown): Snapshot & { cached: NonNullable<Snapshot['cached']> } {
  if (!isSnapshot(value) || !value.cached) throw new Error('Ce parcours est illisible.');
  return normalizeSnapshot(value) as Snapshot & { cached: NonNullable<Snapshot['cached']> };
}

/** Copie personnelle et modifiable d’un parcours de la bibliothèque. */
export function personalCopy(snapshot: Snapshot, id: string, now: string): SavedRoute {
  return { id, updatedAt: now, snapshot: { ...snapshot, savedId: id } };
}
