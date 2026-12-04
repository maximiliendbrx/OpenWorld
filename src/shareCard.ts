import type { Activity } from './routing';

/** Côté de l’image carrée, en pixels (format des réseaux sociaux). */
export const CARD_SIZE = 1080;

/** Moyenne proposée au départ, en km/h ; chacun la remplace par celle qu’il vise. */
export const DEFAULT_SPEED: Record<Activity, number> = { road: 27, gravel: 21, mtb: 15 };

/** Moyenne saisie (« 28 » ou « 27,5 ») en km/h ; `null` si elle n’est pas plausible à vélo. */
export function parseSpeed(text: string): number | null {
  const value = /^\s*\d{1,2}([.,]\d)?\s*$/.test(text) ? Number(text.trim().replace(',', '.')) : NaN;
  return value >= 5 && value <= 60 ? value : null;
}

export const estimatedSeconds = (distance: number, speed: number) => Math.round(distance / (speed * 1000) * 3600);

/** « 2 h 39 min », « 3 h » ou « 45 min ». */
export function formatDuration(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60)), hours = Math.floor(minutes / 60), rest = minutes % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${String(rest).padStart(2, '0')} min` : `${hours} h`;
}

export type Figure = { label: string; value: string };

/** Les chiffres inscrits sur l’image. `speed` : moyenne visée pour afficher le temps estimé, `null` pour ne pas l’afficher. */
export function cardFigures({ distance, up, speed }: { distance: number; up: number | null; speed: number | null }): Figure[] {
  const figures: Figure[] = [{ label: 'Distance', value: `${(distance / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 2, useGrouping: true })} km` }];
  if (up !== null) figures.push({ label: 'D+', value: `${up.toLocaleString('fr-FR')} m` });
  if (speed !== null) figures.push({ label: `Temps à ${speed.toLocaleString('fr-FR')} km/h`, value: formatDuration(estimatedSeconds(distance, speed)) });
  return figures;
}
