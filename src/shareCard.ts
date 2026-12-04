import type { Activity } from './routing';

/** Côté de l’image carrée, en pixels (format des réseaux sociaux). */
export const CARD_SIZE = 1080;

/** Allure moyenne prise pour estimer un temps : vitesse sur le plat (m/h) et dénivelé grimpé par heure supplémentaire (m). */
const PACE: Record<Activity, { flat: number; climb: number }> = { road: { flat: 27_000, climb: 1200 }, gravel: { flat: 21_000, climb: 1000 }, mtb: { flat: 15_000, climb: 800 } };

export function estimatedSeconds(distance: number, up: number | null, activity: Activity): number {
  const { flat, climb } = PACE[activity];
  return Math.round((distance / flat + (up ?? 0) / climb) * 3600);
}

/** « 2 h 39 min », « 3 h » ou « 45 min ». */
export function formatDuration(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60)), hours = Math.floor(minutes / 60), rest = minutes % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${String(rest).padStart(2, '0')} min` : `${hours} h`;
}

export type Figure = { label: string; value: string };

/** Les chiffres inscrits sur l’image ; un dénivelé inconnu ou un temps vidé ne sont pas affichés. */
export function cardFigures({ distance, up, time, estimated }: { distance: number; up: number | null; time: string; estimated: boolean }): Figure[] {
  const figures: Figure[] = [{ label: 'Distance', value: `${(distance / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 2, useGrouping: true })} km` }];
  if (up !== null) figures.push({ label: 'D+', value: `${up.toLocaleString('fr-FR')} m` });
  if (time.trim()) figures.push({ label: estimated ? 'Temps estimé' : 'Temps', value: time.trim().slice(0, 20) });
  return figures;
}
