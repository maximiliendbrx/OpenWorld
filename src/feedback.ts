export const CONTACT_EMAIL = 'contact@horizonsgpx.com';
export const BETA_NOTICE_KEY = 'horizonsgpx.beta-notice.v1';
/** Le stockage fourni est propre au compte : l'annonce est mémorisée par utilisateur sur cet appareil. */
export function betaNoticeSeen(storage: Storage): boolean { try { return storage.getItem(BETA_NOTICE_KEY) === '1'; } catch { return false; } }
export function rememberBetaNotice(storage: Storage): void { try { storage.setItem(BETA_NOTICE_KEY, '1'); } catch { /* la fenêtre réapparaîtra, sans conséquence */ } }
/** Annonce réservée au tout premier tracé d'un nouvel utilisateur (aucun parcours encore enregistré). */
export function shouldShowBetaNotice({ editing, points, savedCount, seen }: { editing: boolean; points: number; savedCount: number; seen: boolean }): boolean {
  return editing && points > 0 && savedCount === 0 && !seen;
}
