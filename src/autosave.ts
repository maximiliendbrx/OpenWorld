import type { SavedRoute, Snapshot } from './storage';

/** Empreinte du contenu éditable d'un parcours (hors position sur la carte et brouillon). */
export function routeSignature(s: Pick<Snapshot, 'name' | 'activity' | 'avoidFastRoads' | 'points' | 'boundaries' | 'mandatory' | 'cached' | 'collections'>): string {
  return JSON.stringify([s.name, s.activity, s.avoidFastRoads ?? false, s.points.map(p => [p.id, p.lat, p.lng, p.startsNewStage ?? false]), s.boundaries, (s.mandatory ?? []).map(m => m.id), s.cached?.key ?? null, s.cached?.route.distance, s.cached?.route.legDistances, s.collections ?? []]);
}

export const AUTOSAVE_DELAY_MS = 1500;
/** Un nouveau parcours n'est enregistré automatiquement qu'à partir de 2 points. */
export const AUTOSAVE_MIN_POINTS = 2;

/**
 * Liste des parcours une fois le parcours ouvert enregistré, ou `null` s’il n’y a rien à écrire.
 * `modified` : changé depuis son ouverture. Un parcours inchangé n’écrase pas sa version enregistrée, et un parcours
 * supprimé ailleurs n’est pas recréé tant qu’il n’est pas retouché ici.
 */
export function savedWithCurrent(list: SavedRoute[], snapshot: Snapshot, modified: boolean, newId: () => string, now: string): { list: SavedRoute[]; id: string; isNew: boolean } | null {
  const existing = snapshot.savedId ? list.find(route => route.id === snapshot.savedId) : undefined;
  if (existing) { if (!modified || routeSignature(existing.snapshot) === routeSignature(snapshot)) return null; }
  else if (snapshot.points.length < AUTOSAVE_MIN_POINTS || (snapshot.savedId && !modified)) return null;
  const id = existing ? existing.id : newId();
  const entry: SavedRoute = { ...existing, id, updatedAt: now, snapshot: { ...snapshot, savedId: id } };
  return { list: [entry, ...list.filter(route => route.id !== id)], id, isNew: !existing };
}
