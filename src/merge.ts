import { isLibrary, type Collection } from './library';
import type { SavedRoute, Snapshot } from './storage';

/** État de chaque élément lors de la dernière synchronisation : favori et date. Sert à savoir qui a changé quoi. */
export type Stamps = Record<string, string>;
type Item = { id: string; updatedAt: string; favorite?: boolean };
const stamp = (item: Item) => `${item.favorite ? 1 : 0}|${item.updatedAt}`;
export function stamps(list: Item[]): Stamps { return Object.fromEntries(list.map(item => [item.id, stamp(item)])); }

/** Empreinte d’un document, indépendante de l’ordre des champs (la base les réordonne). */
export function fingerprint(value: unknown): string {
  const text = JSON.stringify(value, (_key, item) => item && typeof item === 'object' && !Array.isArray(item) ? Object.fromEntries(Object.keys(item).sort().map(name => [name, item[name]])) : item);
  let first = 0x811c9dc5, second = 0x01000193;
  for (let index = 0; index < text.length; index++) {
    first = Math.imul(first ^ text.charCodeAt(index), 0x01000193);
    second = Math.imul(second ^ text.charCodeAt(index), 0x5bd1e995);
  }
  return `${text.length}.${(first >>> 0).toString(36)}.${(second >>> 0).toString(36)}`;
}

/**
 * Réunit la liste de cet appareil et celle du compte. Rien de modifié n’est perdu : un élément changé des deux côtés
 * garde sa version la plus récente, et l’autre devient une copie. Une suppression est respectée si l’autre côté n’a rien changé.
 */
function mergeById<T extends Item>(base: Stamps | undefined, local: T[], remote: T[], content: (item: T) => string, copyOf: (item: T, id: string) => T): { kept: T[]; copies: T[] } {
  const here = new Map(local.map(item => [item.id, item])), there = new Map(remote.map(item => [item.id, item]));
  const kept: T[] = [], copies: T[] = [];
  for (const id of new Set([...here.keys(), ...there.keys()])) {
    const mine = here.get(id), theirs = there.get(id), known = base?.[id];
    if (!mine || !theirs) {
      const only = (mine ?? theirs)!;
      if (known !== stamp(only)) kept.push(only);
      continue;
    }
    const date = known?.slice(2);
    const [newest, oldest] = mine.updatedAt >= theirs.updatedAt ? [mine, theirs] : [theirs, mine];
    let winner = newest;
    if (content(mine) !== content(theirs)) {
      const mineChanged = mine.updatedAt !== date, theirsChanged = theirs.updatedAt !== date;
      if (mineChanged !== theirsChanged) winner = mineChanged ? mine : theirs;
      else {
        const copyId = `${id.slice(0, 36)}~${fingerprint(content(oldest)).replace(/\./g, '')}`.slice(0, 64);
        if (!here.has(copyId) && !there.has(copyId)) copies.push(copyOf(oldest, copyId));
      }
    }
    const a = Boolean(mine.favorite), b = Boolean(theirs.favorite);
    // Désaccord sur le favori : c’est le côté qui l’a changé qui compte.
    const favorite = a === b ? a : known ? !known.startsWith('1') : true;
    const { favorite: _ignored, ...rest } = winner;
    kept.push((favorite ? { ...rest, favorite } : rest) as T);
  }
  return { kept, copies };
}

const COPY_SUFFIX = ' (autre version)';
const copyName = (name: string) => name.endsWith(COPY_SUFFIX) ? name : `${(name || 'Sans nom').slice(0, 100 - COPY_SUFFIX.length)}${COPY_SUFFIX}`;

export function routeContent(s: Snapshot): string {
  return JSON.stringify([s.name, s.activity, s.avoidFastRoads ?? false, s.points.map(p => [p.id, p.lat, p.lng, Boolean(p.startsNewStage), Boolean(p.isReturn)]), s.boundaries, (s.mandatory ?? []).map(m => m.id), s.collections ?? []]);
}
const routeCopy = (entry: SavedRoute, id: string): SavedRoute => ({ id, updatedAt: entry.updatedAt, snapshot: { ...entry.snapshot, savedId: id, name: copyName(entry.snapshot.name) } });

export function mergeSaved(base: Stamps | undefined, local: SavedRoute[], remote: SavedRoute[]): SavedRoute[] {
  const { kept, copies } = mergeById(base, local, remote, entry => routeContent(entry.snapshot), routeCopy);
  return [...kept, ...copies].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 1000);
}

export function mergeLibrary(base: Stamps | undefined, local: Collection[], remote: Collection[]): Collection[] {
  const { kept, copies } = mergeById(base, local, remote, c => JSON.stringify([c.name, c.points.map(p => [p.id, p.name, p.description ?? '', p.lat, p.lng, p.icon])]), (c, id) => ({ ...c, id, name: copyName(c.name) }));
  // Les listes de points ont des limites : à défaut de place pour les copies, on garde les versions principales.
  return [[...kept, ...copies], kept].find(isLibrary) ?? local;
}

/** Brouillon en ligne remplacé par celui de cet appareil : le parcours à ajouter à la liste pour qu’il ne soit pas perdu. */
export function draftToKeep(local: Snapshot | null, remote: Snapshot | null, saved: SavedRoute[], now: string): SavedRoute | null {
  if (!remote || remote.points.length < 2) return null;
  const content = routeContent(remote);
  if (local && routeContent(local) === content) return null;
  if (saved.some(entry => entry.id === remote.savedId || routeContent(entry.snapshot) === content)) return null;
  return routeCopy({ id: '', updatedAt: now, snapshot: remote }, `autre-${fingerprint(content).replace(/\./g, '')}`);
}
