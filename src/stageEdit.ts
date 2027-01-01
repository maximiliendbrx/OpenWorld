import { MAX_POINTS, haversine, joinLegs, type Point, type Route } from './routing';
import { MAX_STAGES } from './gpx';
import { stageRanges } from './stages';

type Coord = [number, number];
export type StageDraft = { points: Point[]; boundaries: string[]; route: Route };
export type Cut = { leg: number; segment: number; fraction: number };

export function stageDistances({ points, boundaries, route }: StageDraft) {
  return stageRanges(points, boundaries).map(({ start, end }) =>
    route.legDistances!.slice(start, end).reduce((sum, d) => sum + d, 0));
}

export function separateStart(draft: StageDraft, id: string) {
  const i = draft.points.findIndex(p => p.id === id);
  return Boolean(draft.points[i + 1]?.startsNewStage);
}

// La limite est posée sur une portion existante. Les deux côtés partagent
// la même coordonnée, sans aucun appel au moteur de calcul.
function split(draft: StageDraft, cut: Cut): [StageDraft, string] {
  const { points, route } = draft;
  const { leg: i, segment: j, fraction: f } = cut;
  const line = route.legs[i];
  const a = line[j], b = line[j + 1];
  const position: Coord = [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])];
  if (haversine(position, line[0]) < 1 && j === 0) return [draft, points[i].id];
  if (haversine(position, line[line.length - 1]) < 1 && j === line.length - 2) return [draft, points[i + 1].id];
  if (points.length >= MAX_POINTS) throw new Error('Limite de points atteinte. Choisissez un point existant.');
  const point: Point = { id: crypto.randomUUID(), lat: position[0], lng: position[1], ...(points[i+1].isReturn ? { isReturn: true } : {}) };
  const heights = route.legElevations?.[i] ?? line.map(() => null);
  const low = heights[j], high = heights[j + 1];
  const elevation = low == null || high == null ? null : low + f * (high - low);
  const divide = <T>(values: T[], mid: T): [T[], T[]] => [
    [...values.slice(0, j + 1), ...(f > 0 ? [mid] : [])],
    [...(f < 1 ? [mid] : []), ...values.slice(j + 1)],
  ];
  const replace = <T>(values: T[], pair: [T, T]) => [...values.slice(0, i), ...pair, ...values.slice(i + 1)];
  const lines = divide(line, position);
  const elevations = divide(heights, elevation);
  const lengths = lines.map(part => part.reduce((sum, p, k) => k ? sum + haversine(part[k-1], p) : sum, 0));
  const ratio = lengths[0] / (lengths[0] + lengths[1]);
  if (!(ratio > 0 && ratio < 1)) throw new Error('Choisissez un autre emplacement sur le tracé.');
  const gains = elevations.map(part => part.reduce<number>((sum, h, k) => {
    const prev = part[k - 1];
    return prev == null || h == null ? sum : sum + Math.max(0, h - prev);
  }, 0));
  const climbRatio = gains[0] + gains[1] ? gains[0] / (gains[0] + gains[1]) : ratio;
  const portion = (total: number, share: number): [number, number] => [total * share, total - total * share];
  const legs = replace(route.legs, lines);
  const legElevations = replace(route.legElevations ?? route.legs.map(l => l.map(() => null)), elevations);
  const ascent = route.legAscents?.[i];
  const major = route.legMajorRoadMetres?.[i];
  const distance = route.legDistances!;
  const updated: Route = {
    ...route, legs, legElevations, ...joinLegs(legs, legElevations),
    legDistances: replace(distance, portion(distance[i], ratio)),
    legAscents: route.legAscents && replace(route.legAscents, ascent == null ? [null, null] : portion(ascent, climbRatio)),
    legMajorRoadMetres: route.legMajorRoadMetres && replace(route.legMajorRoadMetres, major == null ? [null, null] : portion(major, ratio)),
  };
  return [{ ...draft, points: [...points.slice(0, i+1), point, ...points.slice(i+1)], route: updated }, point.id];
}

/** Sans destination, retire la limite en gardant les points de passage. */
export function editBoundary(draft: StageDraft, moving: string | null, cut?: Cut): StageDraft {
  if (moving && separateStart(draft, moving)) throw new Error('Les deux étapes ne sont pas reliées. Leur séparation est fixe.');
  const boundaries = draft.boundaries.filter(id => id !== moving);
  if (!cut) return { ...draft, boundaries };
  if (boundaries.length >= MAX_STAGES - 1) throw new Error(`Maximum de ${MAX_STAGES} étapes.`);
  const [next, id] = split(draft, cut);
  const order = new Map(next.points.map((p, i) => [p.id, i]));
  if (boundaries.includes(id)) throw new Error('Une étape se termine déjà ici.');
  boundaries.push(id);
  boundaries.sort((a, b) => order.get(a)! - order.get(b)!);
  if (moving && boundaries.indexOf(id) !== draft.boundaries.indexOf(moving)) throw new Error('Restez entre les limites voisines.');
  const result = { ...next, boundaries };
  const n = boundaries.indexOf(id);
  const distances = stageDistances(result);
  if (!distances[n] || !distances[n+1]) throw new Error('Chaque étape doit garder une portion de tracé.');
  return result;
}
