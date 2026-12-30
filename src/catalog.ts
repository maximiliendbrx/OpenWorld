import { compactRoute } from './compact';
import { importGpx, MAX_STAGES } from './gpx';
import { readKmzContent, type LinePoint } from './kmz';
import { MAX_COLLECTION_POINTS, isLibraryPoint, pointsFromImport, type Collection, type LibraryPoint } from './library';
import { routeKey, type Activity, type Route } from './routing';
import { isSnapshot, normalizeSnapshot, type SavedRoute, type Snapshot } from './storage';

/** Bibliothèque : des dossiers imbriqués contenant des parcours et des listes de points clés, publiés par les administrateurs et par les personnes qu’ils autorisent dossier par dossier. */
export type CatalogFolder = { id: string; parentId: string | null; name: string };
export type CatalogRoute = { id: string; folderId: string | null; name: string; activity: Activity; distance: number; ascent: number | null; stages: number; createdBy?: string | null };
export type CatalogEntry = { name: string; activity: Activity; distance: number; ascent: number | null; stages: number; snapshot: Snapshot };
export type CatalogList = { id: string; folderId: string | null; name: string; count: number; icons: string; createdBy?: string | null };
export type CatalogListEntry = { name: string; count: number; icons: string; points: LibraryPoint[] };
export type CatalogSection = 'all' | 'routes' | 'kmz';
type Filed = { folderId: string | null };

/** Points de tracé conservés par parcours publié (assez pour suivre fidèlement une étape de plus de 200 km). */
const GEOMETRY_BUDGET = 40_000;
export const MAX_NAME = 100;

const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name, 'fr', { numeric: true, sensitivity: 'base' });
export const childFolders = (folders: CatalogFolder[], parentId: string | null) => folders.filter(f => f.parentId === parentId).sort(byName);
export const folderItems = <T extends Filed & { name: string }>(items: T[], folderId: string | null) => items.filter(item => item.folderId === folderId).sort(byName);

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

/** Garder les branches contenant des éléments visibles ou accessibles en écriture. */
export function catalogBranches(folders: CatalogFolder[], items: Filed[], writable: Set<string>) {
  const parents = new Map(folders.map(f => [f.id, f.parentId]));
  const visible = new Set<string>();
  const include = (id: string | null) => {
    while (id && !visible.has(id)) {
      visible.add(id);
      id = parents.get(id) ?? null;
    }
  };
  items.forEach(item => include(item.folderId));
  writable.forEach(include);
  return folders.filter(folder => visible.has(folder.id));
}

/** Le dossier et tous ses sous-dossiers. */
export function subtree(folders: CatalogFolder[], id: string): Set<string> {
  const ids = new Set([id]);
  for (const current of ids) for (const folder of folders) if (folder.parentId === current) ids.add(folder.id);
  return ids;
}

/** Dossiers où l’on peut ajouter : ceux qu’un administrateur a accordés, et tous leurs sous-dossiers. */
export function addableFolders(folders: CatalogFolder[], granted: string[]): Set<string> {
  const ids = new Set<string>();
  for (const id of granted) if (folders.some(f => f.id === id)) for (const inside of subtree(folders, id)) ids.add(inside);
  return ids;
}

/** Nombre d’éléments dans le dossier et ses sous-dossiers. */
export function itemCount(folders: CatalogFolder[], items: Filed[], id: string): number {
  const ids = subtree(folders, id);
  return items.filter(item => item.folderId && ids.has(item.folderId)).length;
}

export const isEmptyFolder = (folders: CatalogFolder[], items: Filed[], id: string) => !folders.some(f => f.parentId === id) && !items.some(item => item.folderId === id);

/** Destinations possibles, dans l’ordre de l’arborescence. Un dossier déplacé ne peut pas aller dans sa propre branche. */
export function destinations(folders: CatalogFolder[], movingFolderId?: string): { id: string | null; label: string; depth: number }[] {
  const excluded = movingFolderId ? subtree(folders, movingFolderId) : new Set<string>();
  const list: { id: string | null; label: string; depth: number }[] = [{ id: null, label: 'Bibliothèque publique (racine)', depth: 0 }];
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
 * (listes de points clés, points obligatoires, identifiant dans « Mes parcours »). `null` si le tracé n’est pas calculé.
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
  if (!entry) throw new Error('Ce fichier ne contient pas de tracé exploitable.');
  return entry;
}

/** Prépare une liste de points pour la publication. `null` si elle est vide ou trop longue. */
export function listEntry(points: LibraryPoint[], name: string): CatalogListEntry | null {
  if (!points.length || points.length > MAX_COLLECTION_POINTS) return null;
  return { name: (name.trim() || 'Sans nom').slice(0, MAX_NAME), count: points.length, icons: [...new Set(points.map(p => p.icon))].slice(0, 5).join(' '), points: points.map(({ id, name, description, lat, lng, icon }) => ({ id, name, lat, lng, icon, ...(description ? { description } : {}) })) };
}

const escapeXml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const linesToGpx = (lines: LinePoint[][], name: string) => `<gpx xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${escapeXml(name)}</name>${lines.map(line => `<trkseg>${line.map(p => `<trkpt lat="${p.lat}" lon="${p.lng}">${p.elevation === null ? '' : `<ele>${p.elevation}</ele>`}</trkpt>`).join('')}</trkseg>`).join('')}</trk></gpx>`;

/**
 * Ce qu’un fichier ajoute à la bibliothèque : un GPX donne un parcours ; un KMZ ou KML donne un parcours s’il contient
 * un tracé, une liste de points s’il contient des repères, ou les deux.
 */
export function entriesFromFile(bytes: Uint8Array, fileName: string, activity: Activity, makeId: () => string = () => crypto.randomUUID(), section: CatalogSection = 'all'): { route?: CatalogEntry; list?: CatalogListEntry } {
  if (section === 'kmz' && !/\.(kmz|kml)$/i.test(fileName)) throw new Error('Choisissez un fichier KMZ ou KML.');
  if (!/\.(kmz|kml)$/i.test(fileName)) return { route: entryFromGpx(new TextDecoder().decode(bytes), fileName, activity) };
  const content = readKmzContent(bytes, makeId);
  const points = section === 'routes' ? [] : content.points;
  const lines = section === 'kmz' ? [] : content.lines;
  if (section === 'kmz' && !points.length) throw new Error('Aucun repère trouvé. Pour un tracé, choisissez Parcours.');
  if (section === 'routes' && !lines.length) throw new Error('Aucun tracé trouvé. Pour des repères, choisissez « Points clés ».');
  const name = fileName.replace(/\.(kmz|kml)$/i, '').replace(/_+/g, ' ').trim().slice(0, MAX_NAME) || 'Sans nom';
  if (!points.length && !lines.length) throw new Error('Ce fichier ne contient ni tracé ni point.');
  if (lines.length > MAX_STAGES) throw new Error(`Ce fichier contient plus de ${MAX_STAGES} tracés séparés.`);
  if (points.length > MAX_COLLECTION_POINTS) throw new Error(`Ce fichier contient plus de ${MAX_COLLECTION_POINTS} points.`);
  return {
    ...(lines.length ? { route: entryFromGpx(linesToGpx(lines, name), `${name}.gpx`, activity) } : {}),
    ...(points.length ? { list: listEntry(pointsFromImport(points, makeId), name)! } : {}),
  };
}

/** Relit une liste de points reçue de la base ; refuse tout contenu mal formé. */
export function readCatalogPoints(value: unknown): LibraryPoint[] {
  if (!Array.isArray(value) || !value.length || value.length > MAX_COLLECTION_POINTS || !value.every(isLibraryPoint)) throw new Error('Cette liste est illisible.');
  return value;
}

/** Copie personnelle et modifiable d’une liste de la bibliothèque, pour « Mes points clés ». */
export function personalList(name: string, points: LibraryPoint[], now: string, makeId: () => string = () => crypto.randomUUID()): Collection {
  return { id: makeId(), name: name.slice(0, MAX_NAME), updatedAt: now, points: points.map(p => ({ ...p, id: makeId() })) };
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
