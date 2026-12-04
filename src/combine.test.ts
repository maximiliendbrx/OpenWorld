import { DOMParser as XmlParser } from '@xmldom/xmldom';
import { beforeAll, describe, expect, it } from 'vitest';
import { appendStages, combinedName, importGpxFiles, sortByName, type Trace } from './combine';
import { importGpx, MAX_STAGES } from './gpx';
import { createGpx, MAX_POINTS, routeKey, type Point } from './routing';
import { stageRange, stageRanges } from './stages';
import { isSnapshot, readSaved, writeSaved, type Snapshot } from './storage';

beforeAll(() => { globalThis.DOMParser = XmlParser as unknown as typeof DOMParser; });

/** Une trace sinueuse de `count` points, décalée pour chaque étape. */
const gpx = (stage: number, count = 40, name = `Jour ${stage}`) => `<gpx xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${name}</name><trkseg>${Array.from({ length: count }, (_, i) => `<trkpt lat="${(45 + stage / 10 + i * 0.001).toFixed(6)}" lon="${(6 + Math.sin(i / 3) * 0.002).toFixed(6)}"><ele>${100 + stage + i}</ele></trkpt>`).join('')}</trkseg></trk></gpx>`;
const file = (stage: number, count?: number) => ({ name: `tour-etape-${stage}.gpx`, xml: gpx(stage, count) });
const snapshotOf = (trace: Trace): Snapshot => ({ version: 1, name: 'Tour', activity: 'road', points: trace.points, boundaries: trace.boundaries, cached: { activity: 'road', points: trace.points, key: routeKey('road', trace.points), route: trace.route } });

describe('plusieurs GPX dans un même parcours', () => {
  it('range les fichiers dans l’ordre des numéros d’étape', () => {
    expect(sortByName([{ name: 'etape-10.gpx' }, { name: 'etape-2.gpx' }, { name: 'etape-1.gpx' }]).map(f => f.name)).toEqual(['etape-1.gpx', 'etape-2.gpx', 'etape-10.gpx']);
  });

  it('propose un nom commun, sinon le nombre d’étapes', () => {
    expect(combinedName(['tour-etape-01.gpx', 'tour-etape-02.gpx'], 2)).toBe('tour');
    expect(combinedName(['Tour des Alpes - Étape 1.gpx', 'Tour des Alpes - Étape 2.gpx'], 2)).toBe('Tour des Alpes');
    expect(combinedName(['annecy.gpx', 'chamonix.gpx'], 2)).toBe('Parcours en 2 étapes');
  });

  it('fait de chaque fichier une étape, sans liaison inventée, en gardant les tracés exacts', () => {
    const trace = importGpxFiles([file(2), file(1), file(3)], null);
    expect(trace.name).toBe('tour');
    expect(trace.added).toBe(3);
    expect(trace.boundaries).toHaveLength(2);
    expect(trace.route.coordinates).toHaveLength(120);
    expect(trace.route.elevations).toHaveLength(120);
    expect(trace.route.coordinates[0]).toEqual([45.1, 6]);
    expect(trace.route.distance).toBeCloseTo([1, 2, 3].reduce((sum, i) => sum + importGpx(gpx(i), 'x').route.distance, 0), 6);
    expect(isSnapshot(snapshotOf(trace))).toBe(true);
    stageRanges(trace.points, trace.boundaries).forEach(({ start }, stage) => { if (stage) expect(trace.points[start].startsNewStage).toBe(true); });
  });

  it('ajoute des étapes après le parcours ouvert, y compris après une étape créée mais encore vide', () => {
    const base = importGpx(gpx(1), 'Base');
    const added = importGpxFiles([file(2)], base);
    expect(added.boundaries).toHaveLength(1);
    const arrival = base.points[base.points.length - 1].id;
    const withEmptyStage = importGpxFiles([file(2)], { ...base, boundaries: [arrival] });
    expect(withEmptyStage.boundaries).toEqual([arrival]);
    expect(isSnapshot(snapshotOf(withEmptyStage))).toBe(true);
  });

  it('ajoute à la suite d’un tracé dont les étapes se touchent', () => {
    const points: Point[] = [{ id: 'a', lat: 45, lng: 6 }, { id: 'b', lat: 45.01, lng: 6 }, { id: 'c', lat: 45.02, lng: 6 }];
    const base = { points, boundaries: ['b'], route: { coordinates: points.map(p => [p.lat, p.lng] as [number, number]), legs: [[[45, 6], [45.01, 6]], [[45.01, 6], [45.02, 6]]] as [number, number][][], distance: 2200, legDistances: [1100, 1100], legAscents: [5, 6] } };
    const trace = appendStages(base, [importGpx(gpx(1), 'x')]);
    expect(trace.boundaries).toHaveLength(2);
    expect(isSnapshot(snapshotOf(trace))).toBe(true);
    const exported = createGpx(trace.route, 'Mon tour', stageRanges(trace.points, trace.boundaries));
    expect(exported.match(/<trk>/g)).toHaveLength(3);
    expect(exported).toContain('<name>Mon tour – Étape 3</name>');
  });

  it('exporte un seul fichier avec une trace nommée par étape, relisible tel quel', () => {
    const trace = importGpxFiles(Array.from({ length: 21 }, (_, i) => file(i + 1)), null);
    const exported = createGpx(trace.route, 'Grand tour', stageRanges(trace.points, trace.boundaries));
    expect(exported.match(/<trk>/g)).toHaveLength(21);
    expect(exported).toContain('<name>Grand tour – Étape 21</name>');
    const again = importGpx(exported, 'fichier');
    expect(again.name).toBe('Grand tour');
    expect(again.boundaries).toHaveLength(20);
    expect(again.route.coordinates).toEqual(trace.route.coordinates);
    expect(again.route.elevations).toEqual(trace.route.elevations);
  });

  it('n’exporte pas d’étape vide', () => {
    const base = importGpx(gpx(1), 'Base');
    const arrival = base.points[base.points.length - 1].id;
    const exported = createGpx(base.route, 'Seul', stageRanges(base.points, [arrival]));
    expect(stageRange(base.points, [arrival], 1)).toEqual({ start: base.points.length - 1, end: base.points.length - 1 });
    expect(exported.match(/<trk>/g)).toHaveLength(1);
    expect(exported).toContain('<name>Seul</name>');
  });

  it('refuse au-delà du nombre d’étapes permis et nomme le fichier illisible', () => {
    expect(() => importGpxFiles(Array.from({ length: MAX_STAGES + 1 }, (_, i) => file(i + 1)), null)).toThrow(`${MAX_STAGES} étapes`);
    expect(() => importGpxFiles([file(1), { name: 'abime.gpx', xml: '<kml/>' }], null)).toThrow('abime.gpx : ');
  });

  it('partage la limite de points de passage entre les fichiers', () => {
    const trace = importGpxFiles(Array.from({ length: MAX_STAGES }, (_, i) => file(i + 1, 400)), null);
    expect(trace.points.length).toBeLessThanOrEqual(MAX_POINTS);
    expect(isSnapshot(snapshotOf(trace))).toBe(true);
  });

  it('garde davantage de précision à l’enregistrement quand il y a beaucoup d’étapes', () => {
    const trace = importGpxFiles(Array.from({ length: 21 }, (_, i) => file(i + 1, 3000)), null);
    const data = new Map<string, string>();
    const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); }, removeItem: (k: string) => { data.delete(k); } } as unknown as Storage;
    writeSaved(storage, [{ id: 'x', updatedAt: '2026-12-04T10:00:00Z', snapshot: snapshotOf(trace) }]);
    const [saved] = readSaved(storage);
    expect(saved.snapshot.boundaries).toHaveLength(20);
    const kept = saved.snapshot.cached!.route.legs.reduce((sum, leg) => sum + leg.length, 0);
    expect(kept).toBeGreaterThan(15_000);
    expect(kept).toBeLessThanOrEqual(40_000);
  });
});
