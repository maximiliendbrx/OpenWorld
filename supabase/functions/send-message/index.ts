// Fonction Edge Supabase : enregistre un message écrit sur le site et le transmet par e-mail à l'éditeur.
// Secret requis : RESEND_API_KEY. Facultatif : CONTACT_TO (destinataire, contact@horizonsgpx.com par défaut).
// Déployée sans vérification automatique du jeton : la fonction vérifie elle-même la session,
// ou l'inscription toute récente (le compte n'est pas encore confirmé à ce moment-là).
import { createClient } from 'npm:@supabase/supabase-js@2';

const FROM = 'HorizonsGPX <no-reply@mail.horizonsgpx.com>';
const KINDS: Record<string, string> = { suggestion: 'Idée d’amélioration', probleme: 'Problème technique' };
const SIGNUP_WINDOW_MS = 60 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
/** Texte sur une seule ligne, sans caractères de contrôle. */
const oneLine = (value: unknown, max: number) => String(value ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max);

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'invalid' }, 405);
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: 'invalid' }, 400); }
  const kind = typeof body?.kind === 'string' ? body.kind : '';
  const message = typeof body?.message === 'string' ? body.message.replaceAll('\u0000', '').trim() : '';
  if (!Object.hasOwn(KINDS, kind) || [...message].length < 5 || message.length > 3000) return json({ error: 'invalid' }, 400);

  // Pièce jointe réservée aux signalements authentifiés. Jamais stockée en base.
  const screenshot = body.screenshot;
  if (screenshot !== undefined) {
    if (kind !== 'probleme' || typeof screenshot !== 'string' || screenshot.length > 1_400_000 ||
        !screenshot.startsWith('/9j/') || screenshot.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(screenshot) ||
        !atob(screenshot).endsWith('\xff\xd9')) return json({ error: 'invalid' }, 400);
  }

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  let user = token ? (await admin.auth.getUser(token)).data.user : null;
  if (!user && !screenshot && typeof body.signupUserId === 'string' && UUID.test(body.signupUserId)) {
    const candidate = (await admin.auth.admin.getUserById(body.signupUserId)).data.user;
    if (candidate && !candidate.email_confirmed_at && Date.now() - Date.parse(candidate.created_at) < SIGNUP_WINDOW_MS) user = candidate;
  }
  if (!user?.email) return json({ error: 'unauthorized' }, 401);

  // Le nom et l'adresse viennent du compte, jamais du contenu envoyé par le navigateur.
  const name = oneLine([user.user_metadata?.first_name, user.user_metadata?.last_name].filter(Boolean).join(' '), 120);
  const page = oneLine(body.page, 300);
  const browser = oneLine(body.browser, 400);
  const { data: id, error } = await admin.rpc('openworld_record_message', { p_user: user.id, p_kind: kind, p_message: message, p_name: name, p_email: user.email, p_page: page, p_browser: browser });
  if (error) {
    if (error.message.includes('rate_limited')) return json({ error: 'rate_limited' }, 429);
    console.error('record', error.message);
    return json({ error: 'send_failed' }, 500);
  }

  const key = Deno.env.get('RESEND_API_KEY');
  if (!key) { console.error('RESEND_API_KEY manquante'); return json({ error: 'send_failed' }, 502); }
  const sender = name || 'Nom non renseigné';
  const text = [`De : ${sender} <${user.email}>`, `Type : ${KINDS[kind]}`, '', message, '', '---', `Page : ${page || 'inconnue'}`, `Navigateur : ${browser || 'inconnu'}`, 'Pour répondre à cette personne, utilisez simplement « Répondre ».'].join('\n');
  const attachments = screenshot ? [{ filename: 'capture-horizonsgpx.jpg', content: screenshot, content_type: 'image/jpeg' }] : undefined;
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: FROM, to: [Deno.env.get('CONTACT_TO') || 'contact@horizonsgpx.com'], reply_to: user.email, subject: `[HorizonsGPX] ${KINDS[kind]} — ${sender}`, text, attachments }),
  }).catch(() => null);
  if (!response?.ok) { console.error('resend', response?.status); return json({ error: 'send_failed' }, 502); }
  await admin.from('openworld_messages').update({ emailed: true }).eq('id', id);
  return json({ status: 'sent' });
});
