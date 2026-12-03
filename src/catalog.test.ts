import { DOMParser as XmlParser } from '@xmldom/xmldom';
import { beforeAll, describe, expect, it } from 'vitest';
import { catalogEntry, childFolders, destinations, entryFromGpx, folderPath, isEmptyFolder, personalCopy, readCatalogSnapshot, routeCount, subtree, type CatalogFolder, type CatalogRoute } from './catalog';
import { createGpx } from './routing';
import { readSaved, writeSaved } from './storage';

beforeAll(() => { globalThis.DOMParser = XmlParser as unknown as typeof DOMParser; });

const folders: CatalogFolder[] = [
  { id: 'tour', parentId: null, name: 'Tour de France' },
  { id: 'y26', parentId: 'tour', name: '2026' },
  { id: 'e10', parentId: 'y26', name: 'Étape 10' },
  { id: 'e2', parentId: 'y26', name: 'Étape 2' },
  { id: 'cols', parentId: null, name: 'Cols mythiques' },
];
const route = (id: string, folderId: string | null): CatalogRoute => ({ id, folderId, name: id, activity: 'road', distance: 1000, ascent: 10, stages: 1 });
const routes = [route('a', 'e2'), route('b', 'y26'), route('c', null)];

const gpx = (segments = 1) => `<gpx xmlns="http://www.topografix.com/GPX/1/1"><trk><name>Étape 1</name>${Array.from({ length: segments }, (_, s) => `<trkseg>${Array.from({ length: 60 }, (_, i) => `<trkpt lat="${45 + s + i * 0.001}" lon="${6 + (i % 3) * 0.001}"><ele>${100 + i}</ele></trkpt>`).join('')}</trkseg>`).join('')}</trk></gpx>`;

describe('dossiers de la bibliothèque', () => {
  it('classe les dossiers par nom en respectant les nombres', () => {
    expect(childFolders(folders, 'y26').map(f => f.name)).toEqual(['Étape 2', 'Étape 10']);
    expect(childFolders(folders, null).map(f => f.id)).toEqual(['cols', 'tour']);
  });
  it('donne le chemin, la branche, le nombre de parcours et la vacuité', () => {
    expect(folderPath(folders, 'e2').map(f => f.id)).toEqual(['tour', 'y26', 'e2']);
    expect([...subtree(folders, 'tour')].sort()).toEqual(['e10', 'e2', 'tour', 'y26']);
    expect(routeCount(folders, routes, 'tour')).toBe(2);
    expect(isEmptyFolder(folders, routes, 'e10')).toBe(true);
    expect(isEmptyFolder(folders, routes, 'e2')).toBe(false);
    expect(isEmptyFolder(folders, routes, 'tour')).toBe(false);
  });
  it('ne propose pas de ranger un dossier dans sa propre branche', () => {
    expect(destinations(folders, 'y26').map(d => d.id)).toEqual([null, 'cols', 'tour']);
    expect(destinations(folders).map(d => d.id)).toEqual([null, 'cols', 'tour', 'y26', 'e2', 'e10']);
  });
  it('ne boucle pas sur des données incohérentes', () => {
    const loop: CatalogFolder[] = [{ id: 'x', parentId: 'y', name: 'x' }, { id: 'y', parentId: 'x', name: 'y' }];
    expect(folderPath(loop, 'x')).toHaveLength(2);
    expect(subtree(loop, 'x').size).toBe(2);
  });
});

describe('parcours de la bibliothèque', () => {
  it('conserve le tracé du GPX et se relit après un passage par la base', () => {
    const entry = entryFromGpx(gpx(), 'fichier.gpx', 'road');
    expect(entry.name).toBe('Étape 1');
    expect(entry.ascent).toBe(59);
    expect(entry.stages).toBe(1);
    expect(entry.distance).toBeGreaterThan(5000);
    const read = readCatalogSnapshot(JSON.parse(JSON.stringify(entry.snapshot)));
    expect(read.cached.route.coordinates[0]).toEqual([45, 6]);
    expect(read.cached.route.coordinates.at(-1)).toEqual([45.059, 6.002]);
    expect(createGpx(read.cached.route, entry.name)).toContain('<ele>159</ele>');
  });
  it('garde les étapes séparées', () => {
    const entry = entryFromGpx(gpx(2), 'fichier.gpx', 'gravel');
    expect(entry.stages).toBe(2);
    expect(readCatalogSnapshot(entry.snapshot).boundaries).toHaveLength(1);
  });
  it('ne publie rien de personnel', () => {
    const base = entryFromGpx(gpx(), 'fichier.gpx', 'road').snapshot;
    const entry = catalogEntry({ ...base, savedId: 'perso', collections: ['liste-privee'], mandatory: [{ id: 'm', name: 'Chez moi', lat: 45, lng: 6 }] }, '  Publié  ')!;
    expect(entry.name).toBe('Publié');
    expect(entry.snapshot.savedId).toBeUndefined();
    expect(entry.snapshot.collections).toBeUndefined();
    expect(entry.snapshot.mandatory).toBeUndefined();
    expect(JSON.stringify(entry)).not.toContain('Chez moi');
  });
  it('refuse un parcours dont le tracé n’est pas à jour, et un contenu mal formé', () => {
    const base = entryFromGpx(gpx(), 'fichier.gpx', 'road').snapshot;
    expect(catalogEntry({ ...base, cached: null }, 'x')).toBeNull();
    expect(catalogEntry({ ...base, points: base.points.map((p, i) => i ? p : { ...p, lat: 40 }) }, 'x')).toBeNull();
    expect(() => readCatalogSnapshot({ version: 1 })).toThrow('illisible');
  });
  it('produit une copie personnelle enregistrable dans « Mes parcours »', () => {
    const data = new Map<string, string>();
    const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); }, removeItem: (k: string) => { data.delete(k); } } as Storage;
    const copy = personalCopy(entryFromGpx(gpx(), 'fichier.gpx', 'road').snapshot, 'nouveau', '2026-12-03T10:00:00.000Z');
    writeSaved(storage, [copy]);
    expect(readSaved(storage)[0].snapshot.savedId).toBe('nouveau');
    expect(readSaved(storage)[0].snapshot.cached?.route.coordinates.length).toBeGreaterThan(2);
  });
});
