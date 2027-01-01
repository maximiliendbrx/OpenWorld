import { compactRoute } from './compact';
import { MAX_MANDATORY, type MandatoryPoint } from './kmz';
import { joinLegs, MAX_POINTS, routeKey, type Activity, type Point, type Route } from './routing';

export type CachedRoute = { key: string; activity: Activity; points: Point[]; route: Route; avoidFastRoads?: boolean };
export type Snapshot = { version: 1; name: string; activity: Activity; points: Point[]; boundaries: string[]; cached: CachedRoute | null; savedId?: string | null; avoidFastRoads?: boolean; mandatory?: MandatoryPoint[]; collections?: string[] };
export type SavedRoute = { id: string; updatedAt: string; snapshot: Snapshot; favorite?: boolean };

/** Met un parcours en favori ou l’en retire. Le parcours lui-même, et sa date, ne changent pas. */
export function toggleFavorite(routes: SavedRoute[], id: string): SavedRoute[] {
  return routes.map(entry => {
    if (entry.id !== id) return entry;
    const { favorite, ...rest } = entry;
    return favorite ? rest : { ...rest, favorite: true };
  });
}
export const DRAFT_KEY = 'openworld.draft.v1';
export const SAVED_KEY = 'openworld.saved.v1';

function validPoints(value: unknown): value is Point[] {
  return Array.isArray(value) && value.length <= MAX_POINTS && value.every(p => p && typeof p.id === 'string' && p.id.length > 0 && Number.isFinite(p.lat) && Math.abs(p.lat) <= 90 && Number.isFinite(p.lng) && Math.abs(p.lng) <= 180) && new Set(value.map(p => p.id)).size === value.length;
}
function validMandatory(value: unknown): value is MandatoryPoint[] {
  return Array.isArray(value) && value.length <= MAX_MANDATORY && value.every(p => p && typeof p.id === 'string' && p.id.length > 0 && typeof p.name === 'string' && p.name.length <= 200 && (p.description === undefined || (typeof p.description === 'string' && p.description.length <= 1000)) && Number.isFinite(p.lat) && Math.abs(p.lat) <= 90 && Number.isFinite(p.lng) && Math.abs(p.lng) <= 180);
}
function matchesCachedKey(cache: CachedRoute): boolean {
  try {
    const key: unknown = JSON.parse(cache.key);
    if (!Array.isArray(key) || key.length < 2 || key.length > 3 || key[0] !== cache.activity || !validPoints(key[1]) || (key.length === 3 && key[2] !== true)) return false;
    return routeKey(key[0], key[1], key[2] === true) === routeKey(cache.activity, cache.points, cache.avoidFastRoads);
  } catch { return false; }
}
/** Budgets de points de géométrie conservés par parcours dans le stockage (le navigateur n'offre qu'environ 5 Mo). */
const DRAFT_GEOMETRY_BUDGET = 40_000, SAVED_GEOMETRY_BUDGET = 15_000;
/** Un parcours à étapes garde plus de précision : 2 500 points par étape, sans dépasser le budget du brouillon. */
// Fusionner des étapes ne doit pas réduire la précision d’une trace déjà enregistrée.
const savedBudgets = new WeakMap<Route, number>();
function savedBudget(snapshot: Snapshot) {
  const route = snapshot.cached?.route;
  const budget = Math.min(DRAFT_GEOMETRY_BUDGET, Math.max(SAVED_GEOMETRY_BUDGET, (snapshot.boundaries.length + 1) * 2_500));
  if (!route) return budget;
  const retained = Math.max(budget, savedBudgets.get(route) ?? 0);
  savedBudgets.set(route, retained);
  return retained;
}
export function normalizeSnapshot(snapshot: Snapshot): Snapshot {
  const cached = snapshot.cached;
  if (!cached) return snapshot;
  const route = cached.route.coordinates.length ? cached.route : { ...cached.route, ...joinLegs(cached.route.legs, cached.route.legElevations) };
  savedBudgets.set(route, Math.min(DRAFT_GEOMETRY_BUDGET, route.legs.reduce((n, leg) => n + leg.length, 0)));
  return { ...snapshot, cached: { ...cached, route, key: routeKey(cached.activity, cached.points, cached.avoidFastRoads) } };
}
function forStorage(snapshot: Snapshot, budget: number): Snapshot {
  return snapshot.cached ? { ...snapshot, cached: { ...snapshot.cached, route: compactRoute(snapshot.cached.route, budget) } } : snapshot;
}
export function isSnapshot(value: unknown): value is Snapshot {
  if (!value || typeof value !== 'object') return false;
  const s = value as Snapshot;
  if (s.version !== 1 || typeof s.name !== 'string' || s.name.length > 100 || !['road', 'gravel', 'mtb'].includes(s.activity) || !validPoints(s.points) || !Array.isArray(s.boundaries) || (s.savedId != null && typeof s.savedId !== 'string') || (s.avoidFastRoads !== undefined && typeof s.avoidFastRoads !== 'boolean') || (s.mandatory !== undefined && !validMandatory(s.mandatory)) || (s.collections !== undefined && !(Array.isArray(s.collections) && s.collections.length <= 50 && s.collections.every(id => typeof id === 'string' && id.length > 0 && id.length <= 64)))) return false;
  let previous = 0;
  for (const boundary of s.boundaries) {
    const index = s.points.findIndex(p => p.id === boundary);
    if (index <= previous) return false;
    previous = index;
  }
  if (s.cached !== null) {
    const c = s.cached;
    if (!c || !validPoints(c.points) || !['road', 'gravel', 'mtb'].includes(c.activity) || (c.avoidFastRoads !== undefined && typeof c.avoidFastRoads !== 'boolean') || !matchesCachedKey(c) || !c.route || !Array.isArray(c.route.legs) || c.route.legs.length !== c.points.length - 1 || !Array.isArray(c.route.coordinates) || !Number.isFinite(c.route.distance) || c.route.distance < 0) return false;
    const validCoord = (p: unknown) => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Math.abs(p[0]) <= 90 && Number.isFinite(p[1]) && Math.abs(p[1]) <= 180;
    if ((c.route.coordinates.length > 0 && (c.route.coordinates.length < 2 || !c.route.coordinates.every(validCoord))) || !c.route.legs.every((leg, index) => Array.isArray(leg) && (c.points[index + 1].startsNewStage ? leg.length === 0 : leg.length >= 2) && leg.every(validCoord))) return false;
    if (c.route.legDistances && (c.route.legDistances.length !== c.route.legs.length || !c.route.legDistances.every(n => Number.isFinite(n) && n >= 0))) return false;
    if (c.route.legAscents && (c.route.legAscents.length !== c.route.legs.length || !c.route.legAscents.every(n => n === null || (Number.isFinite(n) && n >= 0)))) return false;
    if (c.route.legMajorRoadMetres && (c.route.legMajorRoadMetres.length !== c.route.legs.length || !c.route.legMajorRoadMetres.every(n => n === null || (Number.isFinite(n) && n >= 0)))) return false;
    if (c.route.coordinates.length > 0 && c.route.elevations && (c.route.elevations.length !== c.route.coordinates.length || !c.route.elevations.every(n => n === null || Number.isFinite(n)))) return false;
    if (c.route.legElevations && (c.route.legElevations.length !== c.route.legs.length || !c.route.legElevations.every((leg, i) => Array.isArray(leg) && leg.length === c.route.legs[i].length && leg.every(n => n === null || Number.isFinite(n))))) return false;
  }
  return true;
}
export function readDraft(storage: Storage): Snapshot | null {
  try { const raw = storage.getItem(DRAFT_KEY); if (!raw) return null; const value: unknown = JSON.parse(raw); return isSnapshot(value) ? normalizeSnapshot(value) : null; } catch { return null; }
}
export function readSaved(storage: Storage): SavedRoute[] {
  try {
    const raw = storage.getItem(SAVED_KEY); if (!raw) return [];
    const values: unknown = JSON.parse(raw);
    return Array.isArray(values) ? values.filter((v): v is SavedRoute => v && typeof v.id === 'string' && typeof v.updatedAt === 'string' && isSnapshot(v.snapshot)).map(v => ({ ...v, snapshot: normalizeSnapshot(v.snapshot) })) : [];
  } catch { return []; }
}
export function writeDraft(storage: Storage, snapshot: Snapshot): void {
  if (snapshot.points.length || snapshot.mandatory?.length || snapshot.collections?.length) storage.setItem(DRAFT_KEY, JSON.stringify(forStorage(snapshot, DRAFT_GEOMETRY_BUDGET)));
  else storage.removeItem(DRAFT_KEY);
}
export function writeSaved(storage: Storage, routes: SavedRoute[]): void { storage.setItem(SAVED_KEY, JSON.stringify(routes.map(entry => ({ ...entry, snapshot: forStorage(entry.snapshot, savedBudget(entry.snapshot)) })))); }
