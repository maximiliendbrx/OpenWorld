import { supabase } from './supabase';

export type MessageKind = 'suggestion' | 'probleme';
export const MESSAGE_MIN_LENGTH = 5;
export const MESSAGE_MAX_LENGTH = 3000;
export type Sender = { name: string; email: string };
export type SendResult = { ok: true } | { ok: false; error: string };

/** Le message est-il assez long pour être envoyé ? (les espaces autour ne comptent pas) */
export function isSendable(message: string): boolean {
  const length = [...message.trim()].length;
  return length >= MESSAGE_MIN_LENGTH && message.trim().length <= MESSAGE_MAX_LENGTH;
}

export function messageError(code: string): string {
  if (code === 'rate_limited') return 'Vous avez envoyé beaucoup de messages. Réessayez un peu plus tard.';
  if (code === 'unauthorized') return 'Votre session a expiré. Reconnectez-vous puis réessayez.';
  return 'L’envoi n’a pas fonctionné. Votre texte est conservé : réessayez dans un instant.';
}

/** Adresse de la page sans ses paramètres, qui peuvent contenir des informations de connexion. */
export function currentPage(location: { origin: string; pathname: string } | undefined = typeof window === 'undefined' ? undefined : window.location): string {
  return location ? `${location.origin}${location.pathname}` : '';
}

/**
 * Envoie le message à l’équipe. Le nom et l’adresse sont ceux du compte, relus par le serveur.
 * `signupUserId` sert juste après l’inscription, avant que l’adresse soit confirmée.
 */
export async function sendMessage(kind: MessageKind, message: string, signupUserId?: string): Promise<SendResult> {
  try {
    const { error } = await supabase.functions.invoke('send-message', { body: { kind, message: message.trim(), page: currentPage(), browser: typeof navigator === 'undefined' ? '' : navigator.userAgent, ...(signupUserId ? { signupUserId } : {}) } });
    if (!error) return { ok: true };
    const detail = await (error as { context?: Response }).context?.json?.().catch(() => null);
    return { ok: false, error: messageError(typeof detail?.error === 'string' ? detail.error : '') };
  } catch { return { ok: false, error: messageError('') }; }
}
