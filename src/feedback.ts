export const CONTACT_EMAIL = 'contact@horizonsgpx.com';
export const BETA_NOTICE_KEY = 'horizonsgpx.beta-notice.v1';
/** Le stockage fourni est propre au compte : l'annonce est mémorisée par utilisateur sur cet appareil. */
export function betaNoticeSeen(storage: Storage): boolean { try { return storage.getItem(BETA_NOTICE_KEY) === '1'; } catch { return false; } }
export function rememberBetaNotice(storage: Storage): void { try { storage.setItem(BETA_NOTICE_KEY, '1'); } catch { /* la fenêtre réapparaîtra, sans conséquence */ } }
/** Annonce réservée au tout premier tracé d'un nouvel utilisateur (aucun parcours encore enregistré). */
export function shouldShowBetaNotice({ editing, points, savedCount, seen }: { editing: boolean; points: number; savedCount: number; seen: boolean }): boolean {
  return editing && points > 0 && savedCount === 0 && !seen;
}
/** Temps passé dans son espace avant que l’annonce puisse apparaître. */
export const BETA_NOTICE_DELAY_MS = 15_000;
const NEW_ACCOUNT_MS = 7 * 24 * 60 * 60 * 1000;
/** Accueil d’un nouveau compte (créé depuis moins de 7 jours, le temps de confirmer son adresse), sans parcours enregistré. */
export function shouldWelcome({ createdAt, savedCount, seen, now }: { createdAt: string | undefined; savedCount: number; seen: boolean; now: number }): boolean {
  return !seen && savedCount === 0 && now - Date.parse(createdAt ?? '') < NEW_ACCOUNT_MS;
}
