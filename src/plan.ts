import { supabase } from './supabase';

export type Plan = 'free' | 'pro';
/**
 * Interrupteur des abonnements. `false` : le service est entièrement gratuit, sans limite ni mention d'offre Pro.
 * Pour les réactiver : passer à `true`, réactiver le trigger SQL (supabase/free-service.sql) et `proOuvert` dans legal-config.js.
 */
export const SUBSCRIPTIONS_ENABLED: boolean = false;
/** Nombre de parcours enregistrés autorisés au plan gratuit (aussi appliqué côté serveur par un trigger SQL). */
export const FREE_SAVED_LIMIT = 3;

export function canSaveMore(plan: Plan, savedCount: number, isNew: boolean, subscriptions: boolean = SUBSCRIPTIONS_ENABLED): boolean {
  return !subscriptions || plan === 'pro' || !isNew || savedCount < FREE_SAVED_LIMIT;
}

export async function loadPlan(userId: string): Promise<Plan> {
  if (!SUBSCRIPTIONS_ENABLED) return 'free';
  try {
    const { data, error } = await supabase.from('openworld_subscriptions').select('plan,status,current_period_end').eq('user_id', userId).maybeSingle();
    if (error || !data) return 'free';
    const active = data.status === 'active' || data.status === 'trialing';
    const valid = !data.current_period_end || new Date(data.current_period_end).getTime() > Date.now();
    return data.plan === 'pro' && active && valid ? 'pro' : 'free';
  } catch { return 'free'; }
}

/** Ouvre le paiement Stripe via la fonction Edge `create-checkout`. */
export async function startCheckout(): Promise<string> {
  const { data, error } = await supabase.functions.invoke('create-checkout', { body: { returnUrl: window.location.href.split('#')[0] } });
  if (error || !data?.url || typeof data.url !== 'string') throw new Error('Le paiement n’est pas encore disponible. Réessayez plus tard.');
  return data.url;
}

export async function deleteAccount(): Promise<void> {
  const { error } = await supabase.rpc('openworld_delete_account');
  if (error) throw error;
}
