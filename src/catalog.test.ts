import { DOMParser as XmlParser } from '@xmldom/xmldom';
import { beforeAll, describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { catalogBranches, addableFolders, catalogEntry, childFolders, destinations, entriesFromFile, entryFromGpx, folderPath, isEmptyFolder, itemCount, listEntry, personalCopy, personalList, readCatalogPoints, readCatalogSnapshot, subtree, type CatalogFolder, type CatalogRoute } from './catalog';
import { isCollection } from './library';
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

describe('dossiers où l’on peut ajouter', () => {
  it('accorde le dossier et tous ses sous-dossiers, rien de plus', () => {
    expect([...addableFolders(folders, ['y26'])].sort()).toEqual(['e10', 'e2', 'y26']);
    expect(addableFolders(folders, ['y26']).has('tour')).toBe(false);
    expect(addableFolders(folders, ['y26']).has('cols')).toBe(false);
  });
  it('combine plusieurs accords et ignore un dossier disparu', () => {
    expect([...addableFolders(folders, ['cols', 'e2', 'supprimé'])].sort()).toEqual(['cols', 'e2']);
    expect(addableFolders(folders, []).size).toBe(0);
  });
});

describe('dossiers de la bibliothèque', () => {
  it('classe les dossiers par nom en respectant les nombres', () => {
    expect(childFolders(folders, 'y26').map(f => f.name)).toEqual(['Étape 2', 'Étape 10']);
    expect(childFolders(folders, null).map(f => f.id)).toEqual(['cols', 'tour']);
  });
  it('donne le chemin, la branche, le nombre de parcours et la vacuité', () => {
    expect(folderPath(folders, 'e2').map(f => f.id)).toEqual(['tour', 'y26', 'e2']);
    expect([...subtree(folders, 'tour')].sort()).toEqual(['e10', 'e2', 'tour', 'y26']);
    expect(itemCount(folders, routes, 'tour')).toBe(2);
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

const kml = (body: string) => `<kml xmlns="http://www.opengis.net/kml/2.2"><Document>${body}</Document></kml>`;
const kmz = (body: string) => zipSync({ 'doc.kml': strToU8(kml(body)) });
const mark = '<Placemark><name>Col du Galibier</name><description>2642 m</description><Point><coordinates>6.4078,45.0642,2642</coordinates></Point></Placemark>';
const line = (from: number, count: number, altitude: (i: number) => number) => `<Placemark><LineString><coordinates>${Array.from({ length: count }, (_, i) => `${6 + (i % 2) * 0.0005},${(from + i * 0.002).toFixed(4)},${altitude(i)}`).join(' ')}</coordinates></LineString></Placemark>`;
let counter = 0;
const nextId = () => `n${counter++}`;

describe('fichiers KMZ de la bibliothèque', () => {
  it('fait une liste de points d’un KMZ de repères, relue à l’identique', () => {
    const { route, list } = entriesFromFile(kmz(mark), 'Cols_des_Alpes.kmz', 'road', nextId);
    expect(route).toBeUndefined();
    expect(list).toMatchObject({ name: 'Cols des Alpes', count: 1, icons: '🏔️' });
    expect(readCatalogPoints(JSON.parse(JSON.stringify(list!.points)))).toEqual(list!.points);
  });
  it('fait un parcours des lignes, en recollant les morceaux qui se suivent', () => {
    const { route, list } = entriesFromFile(kmz(line(45, 30, i => 100 + i) + line(45.058, 30, i => 129 + i)), 'Étape 3.kmz', 'road', nextId);
    expect(list).toBeUndefined();
    expect(route).toMatchObject({ name: 'Étape 3', stages: 1, ascent: 58 });
    expect(route!.distance).toBeGreaterThan(10_000);
  });
  it('donne les deux quand le fichier contient les deux, et sépare les lignes éloignées en étapes', () => {
    const { route, list } = entriesFromFile(strToU8(kml(mark + line(45, 20, () => 0) + line(46, 20, () => 0))), 'Tour.kml', 'gravel', nextId);
    expect(route).toMatchObject({ stages: 2, ascent: null });
    expect(list!.count).toBe(1);
  });
  it('lit aussi un GPX, et refuse un fichier sans contenu', () => {
    expect(entriesFromFile(strToU8(gpx()), 'a.gpx', 'road').route!.name).toBe('Étape 1');
    expect(() => entriesFromFile(kmz(''), 'vide.kmz', 'road')).toThrow('ni tracé ni point');
    expect(() => readCatalogPoints([{ id: 'x' }])).toThrow('illisible');
    expect(listEntry([], 'vide')).toBeNull();
  });
  it('produit une copie personnelle valable pour « Mes points clés », avec ses propres identifiants', () => {
    const { list } = entriesFromFile(kmz(mark), 'Cols.kmz', 'road', nextId);
    const copy = personalList('Cols', list!.points, '2026-12-03T10:00:00.000Z', nextId);
    expect(isCollection(copy)).toBe(true);
    expect(copy.points[0].id).not.toBe(list!.points[0].id);
    expect(copy.points[0].name).toBe('Col du Galibier');
  });
  it('compte les listes pour décider si un dossier est vide', () => {
    expect(isEmptyFolder(folders, [...routes, { folderId: 'e10' }], 'e10')).toBe(false);
  });
});

describe('rubriques de la bibliothèque publique', () => {
  it('ne publie que le contenu choisi dans un KMZ mixte', () => {
    const file = kmz(mark + line(45, 30, () => 0));
    const points = entriesFromFile(file, 'Tour.kmz', 'road', nextId, 'kmz');
    expect(points.list?.count).toBe(1);
    expect(points.route).toBeUndefined();
    const routes = entriesFromFile(file, 'Tour.kmz', 'road', nextId, 'routes');
    expect(routes.route).toBeDefined();
    expect(routes.list).toBeUndefined();
    expect(() => entriesFromFile(kmz(line(45, 30, () => 0)), 'Tour.kmz', 'road', nextId, 'kmz')).toThrow('Aucun repère');
  });

  it('affiche uniquement les branches contenant le type choisi, même en profondeur', () => {
    expect(catalogBranches(folders, routes).map(f => f.id)).toEqual(['tour', 'y26', 'e2']);
    expect(catalogBranches(folders, [{ folderId: 'cols' }]).map(f => f.id)).toEqual(['cols']);
    expect(catalogBranches(folders, [{ folderId: 'e10' }]).map(f => f.id)).toEqual(['tour', 'y26', 'e10']);
  });

  it('masque tous les dossiers sans résultat et conserve les destinations de classement', () => {
    expect(catalogBranches(folders, [])).toEqual([]);
    expect(catalogBranches(folders, [{ folderId: null }])).toEqual([]);
    expect(destinations(folders).map(d => d.id)).toContain('e10');
  });
});
