import { importGpx, MAX_STAGES } from './gpx';
import { joinLegs, MAX_POINTS, type Point, type Route } from './routing';

export type Trace = { points: Point[]; boundaries: string[]; route: Route };
export type GpxFile = { name: string; xml: string };

const fill = <T>(values: T[] | undefined, length: number, empty: (index: number) => T): T[] => values?.length === length ? values : Array.from({ length }, (_, i) => empty(i));

/** Met deux tracés bout à bout comme deux étapes : aucune liaison n’est inventée entre l’arrivée de l’un et le départ de l’autre. */
function join(first: Trace, next: Trace): Trace {
  // Une étape tout juste créée avec « + Étape » mais encore vide est remplie par le tracé ajouté.
  const arrival = first.points[first.points.length - 1].id;
  const boundaries = [...first.boundaries.filter(id => id !== arrival), arrival, ...next.boundaries];
  const parts = [first.route, next.route];
  const legs = [...first.route.legs, [], ...next.route.legs];
  const [elevationsA, elevationsB] = parts.map(route => fill(route.legElevations, route.legs.length, i => route.legs[i].map(() => null)));
  const [distancesA, distancesB] = parts.map(route => fill(route.legDistances, route.legs.length, () => route.distance / route.legs.length));
  const [ascentsA, ascentsB] = parts.map(route => fill<number | null>(route.legAscents, route.legs.length, () => null));
  const [roadsA, roadsB] = parts.map(route => fill<number | null>(route.legMajorRoadMetres, route.legs.length, () => null));
  const legElevations = [...elevationsA, [], ...elevationsB];
  const { coordinates, elevations } = joinLegs(legs, legElevations);
  return {
    points: [...first.points, ...next.points.map((point, i) => i ? point : { ...point, startsNewStage: true })],
    boundaries,
    route: {
      coordinates, elevations, legs, legElevations,
      distance: first.route.distance + next.route.distance,
      legDistances: [...distancesA, 0, ...distancesB],
      legAscents: [...ascentsA, 0, ...ascentsB],
      ...(parts.some(route => route.legMajorRoadMetres) ? { legMajorRoadMetres: [...roadsA, 0, ...roadsB] } : {}),
    },
  };
}

/** Ajoute des tracés à la suite d’un parcours (ou entre eux s’il n’y en a pas encore) : chacun devient une étape. */
export function appendStages(base: Trace | null, additions: Trace[]): Trace {
  const parts = base ? [base, ...additions] : additions;
  const result = parts.slice(1).reduce(join, parts[0]);
  if (result.boundaries.length + 1 > MAX_STAGES) throw new Error(`Un parcours ne peut pas dépasser ${MAX_STAGES} étapes.`);
  if (result.points.length > MAX_POINTS) throw new Error(`Limite de ${MAX_POINTS} points de passage dépassée pour ce parcours.`);
  return result;
}

/** Ordre « naturel » des fichiers : étape 2 avant étape 10. */
export function sortByName<T extends { name: string }>(files: T[]): T[] {
  return [...files].sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true, sensitivity: 'base' }));
}

const withoutExtension = (name: string) => name.replace(/\.gpx$/i, '');

/** Nom proposé pour un parcours né de plusieurs fichiers : le début commun de leurs noms, sinon le nombre d’étapes. */
export function combinedName(fileNames: string[], stages: number): string {
  const names = fileNames.map(withoutExtension);
  let prefix = names[0] ?? '';
  for (const name of names) while (!name.startsWith(prefix)) prefix = prefix.slice(0, -1);
  const cleaned = prefix.replace(/_+/g, ' ').replace(/[\s.\-–(#]*\d*$/, '').replace(/[\s.\-–]*(étape|etape|stage|jour|day)?[\s.\-–(#]*$/i, '').trim();
  return (cleaned.length >= 3 ? cleaned : `Parcours en ${stages} étapes`).slice(0, 100);
}

/** Lit plusieurs fichiers GPX et en fait les étapes d’un seul parcours, à la suite de `base` s’il est fourni. */
export function importGpxFiles(files: GpxFile[], base: Trace | null): Trace & { name: string; added: number } {
  const ordered = sortByName(files);
  const share = Math.floor((MAX_POINTS - (base?.points.length ?? 0)) / Math.max(1, ordered.length));
  if (share < 2) throw new Error(`Limite de ${MAX_POINTS} points de passage atteinte pour ce parcours.`);
  const imported = ordered.map(file => {
    try { return importGpx(file.xml, withoutExtension(file.name) || 'Parcours importé', share); }
    catch (error) {
      const reason = error instanceof Error ? error.message : 'Fichier illisible.';
      throw new Error(ordered.length > 1 ? `${file.name} : ${reason}` : reason);
    }
  });
  const added = imported.reduce((sum, trace) => sum + trace.boundaries.length + 1, 0);
  const result = appendStages(base, imported);
  const name = imported.length === 1 ? imported[0].name : combinedName(ordered.map(file => file.name), added);
  return { ...result, name, added };
}
