import { DOMParser as XmlParser } from '@xmldom/xmldom';
import { beforeAll, describe, expect, it } from 'vitest';
import { importGpxFiles } from './combine';
import { gpxFileName } from './download';
import { buildProfile, climb } from './ElevationProfile';
import { computedRoute, stagesOf, totalStats } from './routeStats';
import { routeKey } from './routing';
import type { Snapshot } from './storage';

beforeAll(() => { globalThis.DOMParser = XmlParser as unknown as typeof DOMParser; });

/** Étape qui monte de 100 m depuis `base`, puis redescend de 40 m ; les étapes sont très éloignées les unes des autres. */
const file = (stage: number, base: number) => ({ name: `etape-${stage}.gpx`, xml: `<gpx><trk><trkseg>${[0, 25, 50, 75, 100, 80, 60].map((rise, i) => `<trkpt lat="${45 + stage + i * 0.001}" lon="6"><ele>${base + rise}</ele></trkpt>`).join('')}</trkseg></trk></gpx>` });
const trace = () => importGpxFiles([file(1, 200), file(2, 900)], null);

describe('fiche d’un parcours', () => {
  it('donne les chiffres de chaque étape', () => {
    const { route, points, boundaries } = trace();
    const stages = stagesOf(route, points, boundaries);
    expect(stages).toHaveLength(2);
    expect(stages[0].stats).toMatchObject({ up: 100, down: 40, high: 300, low: 200 });
    expect(stages[1].stats).toMatchObject({ up: 100, down: 40, high: 1000, low: 900 });
    expect(stages[0].stats.distance + stages[1].stats.distance).toBeCloseTo(route.distance, 6);
  });

  it('ne compte ni distance ni dénivelé entre deux tracés séparés', () => {
    const { route, points, boundaries } = trace();
    expect(totalStats(route, stagesOf(route, points, boundaries))).toMatchObject({ up: 200, down: 80, high: 1000, low: 200 });
    const profile = buildProfile(route, Infinity)!;
    expect(profile[profile.length - 1].d).toBeCloseTo(route.distance, 3);
    const gap = profile.findIndex(sample => sample.jump);
    expect(profile[gap].d).toBeCloseTo(profile[gap - 1].d, 6);
    expect(Math.round(climb(profile).up)).toBe(200);
    expect(Math.round(climb(profile).down)).toBe(80);
  });

  it('signale un dénivelé inconnu et une étape encore vide', () => {
    const { route, points, boundaries } = importGpxFiles([{ name: 'plat.gpx', xml: '<gpx><trk><trkseg><trkpt lat="45" lon="6"/><trkpt lat="45.01" lon="6"/></trkseg></trk></gpx>' }], null);
    const stages = stagesOf(route, points, [...boundaries, points[points.length - 1].id]);
    expect(stages[1].route).toBeNull();
    expect(totalStats(route, stages)).toMatchObject({ up: null, down: null, high: null });
  });

  it('n’affiche pas un tracé qui ne correspond plus aux points du parcours', () => {
    const { route, points, boundaries } = trace();
    const snapshot: Snapshot = { version: 1, name: 'x', activity: 'road', points, boundaries, cached: { activity: 'road', points, key: routeKey('road', points), route } };
    expect(computedRoute(snapshot)).toBe(route);
    expect(computedRoute({ ...snapshot, points: points.map((p, i) => i ? p : { ...p, lat: p.lat + 0.1 }) })).toBeNull();
    expect(computedRoute({ ...snapshot, cached: null })).toBeNull();
  });

  it('nomme le fichier d’une étape', () => {
    expect(gpxFileName('Tour des Alpes', 2)).toBe('Tour-des-Alpes-etape-3.gpx');
    expect(gpxFileName('')).toBe('horizonsgpx.gpx');
  });
});
