import { buildProfile, climb } from './ElevationProfile';
import { joinLegs, routeKey, type Point, type Route } from './routing';
import { stageRange } from './stages';
import type { Snapshot } from './storage';

export type Stats = { distance: number; up: number | null; down: number | null; high: number | null; low: number | null };
export type StageInfo = { start: number; end: number; route: Route | null; stats: Stats };

const total = (values: number[]) => values.reduce((sum, value) => sum + value, 0);
const allNumbers = (values: (number | null)[]): values is number[] => values.every(value => value !== null);

/** Le morceau du tracé qui correspond à une étape ; `null` si l’étape n’a pas encore de tracé. */
function slice(route: Route, start: number, end: number): Route | null {
  const legs = route.legs.slice(start, end);
  if (!legs.some(leg => leg.length >= 2)) return null;
  const legElevations = route.legElevations?.slice(start, end);
  const { coordinates, elevations } = joinLegs(legs, legElevations);
  const legDistances = route.legDistances?.slice(start, end);
  return { legs, legElevations, coordinates, elevations, legDistances, legAscents: route.legAscents?.slice(start, end), distance: legDistances ? total(legDistances) : route.distance * legs.length / route.legs.length };
}

function statsOf(route: Route | null): Stats {
  if (!route) return { distance: 0, up: 0, down: 0, high: null, low: null };
  const samples = buildProfile(route, Infinity);
  const climbs = samples ? climb(samples) : null;
  const official = route.legAscents?.length && allNumbers(route.legAscents) ? total(route.legAscents) : null;
  // Même alignement que sur le profil : le dénivelé annoncé par le calcul est plus fin que les relevés bruts.
  const scale = official && climbs && climbs.up > 50 ? official / climbs.up : 1;
  let high: number | null = null, low: number | null = null;
  for (const { ele } of samples ?? []) { if (high === null || ele > high) high = ele; if (low === null || ele < low) low = ele; }
  const up = official ?? climbs?.up ?? null;
  return { distance: route.distance, up: up === null ? null : Math.round(up), down: climbs ? Math.round(climbs.down * scale) : null, high: high === null ? null : Math.round(high), low: low === null ? null : Math.round(low) };
}

/** Chaque étape d’un parcours, avec son tracé et ses chiffres. */
export function stagesOf(route: Route, points: Point[], boundaries: string[]): StageInfo[] {
  return Array.from({ length: boundaries.length + 1 }, (_, stage) => {
    const { start, end } = stageRange(points, boundaries, stage);
    const part = boundaries.length ? slice(route, start, end) : route;
    return { start, end, route: part, stats: statsOf(part) };
  });
}

/** Chiffres du parcours entier : la somme des étapes, pour ne rien compter entre deux tracés séparés. */
export function totalStats(route: Route, stages: StageInfo[]): Stats {
  const drawn = stages.filter(stage => stage.route).map(stage => stage.stats);
  const sum = (values: (number | null)[]) => values.length && allNumbers(values) ? total(values) : null;
  const known = (values: (number | null)[]) => values.filter((value): value is number => value !== null);
  const highs = known(drawn.map(s => s.high)), lows = known(drawn.map(s => s.low));
  return { distance: route.distance, up: sum(drawn.map(s => s.up)), down: sum(drawn.map(s => s.down)), high: highs.length ? Math.max(...highs) : null, low: lows.length ? Math.min(...lows) : null };
}

/** Le tracé enregistré, seulement s’il correspond bien aux points actuels du parcours. */
export function computedRoute(snapshot: Snapshot): Route | null {
  const cached = snapshot.cached;
  if (!cached || snapshot.points.length < 2 || cached.route.coordinates.length < 2) return null;
  return routeKey(cached.activity, cached.points, cached.avoidFastRoads) === routeKey(snapshot.activity, snapshot.points, cached.avoidFastRoads) ? cached.route : null;
}
