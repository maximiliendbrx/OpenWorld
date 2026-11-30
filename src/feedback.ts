export const CONTACT_EMAIL = 'contact@horizonsgpx.com';
/** Lien « envoyer un e-mail » prérempli pour proposer une amélioration. */
export const feedbackLink = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('Idée d’amélioration pour HorizonsGPX')}&body=${encodeURIComponent('Bonjour,\n\nVoici ce que j’aimerais voir amélioré (ou le problème rencontré) :\n\n\nMerci !')}`;
/** E-mail prérempli pour un problème technique, avec la page et le navigateur (modifiables avant l'envoi). */
export function problemLink(page: string = typeof window === 'undefined' ? '' : window.location.href, browser: string = typeof navigator === 'undefined' ? '' : navigator.userAgent): string {
  const body = `Bonjour,\n\nCe qui ne fonctionne pas :\n\n\nCe que je faisais juste avant :\n\n\n---\nPage : ${page}\nNavigateur : ${browser}`;
  return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('Problème technique sur HorizonsGPX')}&body=${encodeURIComponent(body)}`;
}
export const BETA_NOTICE_KEY = 'horizonsgpx.beta-notice.v1';
/** Le stockage fourni est propre au compte : l'annonce est mémorisée par utilisateur sur cet appareil. */
export function betaNoticeSeen(storage: Storage): boolean { try { return storage.getItem(BETA_NOTICE_KEY) === '1'; } catch { return false; } }
export function rememberBetaNotice(storage: Storage): void { try { storage.setItem(BETA_NOTICE_KEY, '1'); } catch { /* la fenêtre réapparaîtra, sans conséquence */ } }
/** Annonce réservée au tout premier tracé d'un nouvel utilisateur (aucun parcours encore enregistré). */
export function shouldShowBetaNotice({ editing, points, savedCount, seen }: { editing: boolean; points: number; savedCount: number; seen: boolean }): boolean {
  return editing && points > 0 && savedCount === 0 && !seen;
}
