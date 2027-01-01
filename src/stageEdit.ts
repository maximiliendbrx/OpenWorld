import type { Point, Route } from './routing';
import { MAX_STAGES } from './gpx';
import { stageRanges } from './stages';

export type StageDraft = { points: Point[]; boundaries: string[]; route: Route };
export function stageDistances({ points, boundaries, route }: StageDraft) {
  return stageRanges(points, boundaries).map(({ start, end }) =>
    route.legDistances!.slice(start, end).reduce((sum, d) => sum + d, 0));
}

export function separateStart(draft: StageDraft, id: string) {
  const i = draft.points.findIndex(p => p.id === id);
  return Boolean(draft.points[i + 1]?.startsNewStage);
}

/** Sans destination, retire la limite en gardant les points de passage. */
export function editBoundary(draft: StageDraft, moving: string | null, id?: string): StageDraft {
  if (moving && separateStart(draft, moving)) throw new Error('Les deux étapes ne sont pas reliées. Leur séparation est fixe.');
  const boundaries = draft.boundaries.filter(id => id !== moving);
  if (!id) return { ...draft, boundaries };
  if (boundaries.length >= MAX_STAGES - 1) throw new Error(`Maximum de ${MAX_STAGES} étapes.`);
  if (!draft.points.some(p => p.id === id)) throw new Error("Point absent du parcours.");
  const order = new Map(draft.points.map((p, i) => [p.id, i]));
  if (boundaries.includes(id)) throw new Error('Une étape se termine déjà ici.');
  boundaries.push(id);
  boundaries.sort((a, b) => order.get(a)! - order.get(b)!);
  if (moving && boundaries.indexOf(id) !== draft.boundaries.indexOf(moving)) throw new Error('Restez entre les limites voisines.');
  const result = { ...draft, boundaries };
  const n = boundaries.indexOf(id);
  const distances = stageDistances(result);
  if (!distances[n] || !distances[n+1]) throw new Error('Chaque étape doit garder une portion de tracé.');
  return result;
}
