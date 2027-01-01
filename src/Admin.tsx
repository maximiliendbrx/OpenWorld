import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ShieldCheck,
  Users,
  LayoutDashboard,
  Inbox,
  ScrollText,
  RefreshCw,
  ChevronRight,
  Settings,
  Search,
} from 'lucide-react';
import { supabase } from './supabase';
import { SUBSCRIPTIONS_ENABLED } from './plan';
import './admin.css';

type Person = {
  id: string;
  email: string;
  first: string;
  last: string;
  phone: string;
  joined: string;
  seen: string;
  verified: boolean;
  banned: boolean;
  privilege: 'owner' | 'admin' | 'user';
  plan: string;
  status: string;
  ends: string;
  subscribed: boolean;
  previous: boolean;
  gifted: boolean;
  expires: string;
  routes: number;
};
type Data = {
  role: 'owner' | 'admin';
  people: Person[];
  tickets: number;
  catalog: number;
  lists: number;
};
type Detail = {
  km: number;
  points: number;
  gifts: {
    created: string;
    expires: string;
    revoked: string;
    reason: string;
  }[];
  history: { created: string; plan: string; status: string; ends: string }[];
};
type Ticket = {
  id: string;
  kind: string;
  created_at: string;
  sender_email: string;
  sender_name: string;
  message: string;
  resolution: string;
  page: string;
  browser: string;
  emailed: boolean;
};
type Log = {
  created: string;
  who: string;
  actor: string;
  recipient: string;
  target: string;
  action: string;
  detail: string;
};
const roles = { owner: 'Super admin', admin: 'Admin', user: 'Membre' };
const statuses: Record<string, string> = {
  new: 'Nouveau',
  pending: 'En cours',
  done: 'Résolu',
};
const actions: Record<string, string> = {
  gift: 'Offrir Pro',
  revoke: 'Retirer le cadeau',
  promote: 'Nommer administrateur',
  demote: 'Retirer les droits admin',
  suspend: 'Suspendre',
  restore: 'Réactiver',
  delete: 'Supprimer le compte',
  profile: 'Modifier le nom',
  ticket: 'Suivi du message',
  reset: 'Envoyer un lien de réinitialisation',
};
const tabs = [
  'Vue d’ensemble',
  'Utilisateurs',
  'Messages',
  'Équipe',
  'Journal',
  'Réglages',
];
const icons = [
  LayoutDashboard,
  Users,
  Inbox,
  ShieldCheck,
  ScrollText,
  Settings,
];
const date = (v: string, time = false) =>
  v
    ? new Date(v).toLocaleDateString(
        'fr-FR',
        time ? { hour: '2-digit', minute: '2-digit' } : {},
      )
    : '—';
const nameOf = (p: Person) =>
  [p.first, p.last].filter(Boolean).join(' ') || 'Sans nom';
const offer = (p: Person) =>
  p.subscribed
    ? 'Pro · abonnement'
    : p.gifted
      ? 'Pro offert'
      : p.previous
        ? 'Ancien Pro'
        : 'Gratuit';
const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
async function read(section: string, target?: string, page_no = 0) {
  const { data, error } = await supabase.rpc('hgp_read', {
    section,
    target,
    page_no,
  });
  if (error) throw error;
  return data;
}

function Verification({ unlock }: { unlock: () => void }) {
  const [factor, setFactor] = useState<string>();
  const [qr, setQr] = useState(''),
    [secret, setSecret] = useState(''),
    [code, setCode] = useState('');
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const mfa = supabase.auth.mfa;
  useEffect(() => {
    void mfa.listFactors().then(({ data, error }) => {
      if (error) setError('Vérification indisponible. Reconnecte-toi.');
      else setFactor(data.totp[0]?.id || '');
    });
  }, [mfa]);
  async function verify() {
    setBusy(true);
    setError('');
    try {
      if (!factor) {
        // Supabase limite le nombre de facteurs. Nettoyer uniquement les associations inachevées du dashboard.
        const listed = await mfa.listFactors();
        if (listed.error || listed.data.totp.length) throw new Error();
        for (const f of listed.data.all ?? []) {
          if (f.status === 'unverified' && f.friendly_name?.startsWith('Administration ')) {
            await mfa.unenroll({ factorId: f.id });
          }
        }
        const { data, error } = await mfa.enroll({
          factorType: 'totp',
          issuer: 'HorizonsGPX',
          friendlyName: 'Administration ' + Date.now(),
        });
        if (error) throw error;
        setFactor(data.id);
        setQr(data.totp.qr_code.replaceAll('#', '%23'));
        setSecret(data.totp.secret);
      } else {
        const { error } = await mfa.challengeAndVerify({
          factorId: factor,
          code,
        });
        if (error) throw error;
        setSecret('');
        setQr('');
        setCode('');
        unlock();
      }
    } catch {
      setError(
        factor
          ? 'Code incorrect ou expiré. Réessaie avec le prochain code.'
          : 'Activation impossible. Vérifie la configuration TOTP dans Supabase.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="hgp-console-card hgp-console-auth"
      onSubmit={(e) => {
        e.preventDefault();
        void verify();
      }}
    >
      <ShieldCheck size={36} />
      <h2>Double authentification</h2>
      {qr && (
        <>
          <p>
            Scanne ce QR code dans Google Authenticator ou Microsoft
            Authenticator.
          </p>
          <img width="200" src={qr} alt="QR code d’association" />
          <details>
            <summary>Afficher la clé de saisie manuelle</summary>
            {secret}
          </details>
        </>
      )}
      {factor ? (
        <label>
          Code à six chiffres de ton application
          <input
            autoComplete="one-time-code"
            inputMode="numeric"
            pattern="[0-9]{6}"
            maxLength={6}
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </label>
      ) : (
        <p>
          Associe une application d’authentification pour protéger l’accès aux
          données des membres.
        </p>
      )}
      <button className="solid" disabled={busy || factor === undefined}>
        {factor ? 'Vérifier le code' : 'Configurer la protection'}
      </button>
      <div role="alert">{error}</div>
    </form>
  );
}

function Overview({
  data,
  visit,
}: {
  data: Data;
  visit: (tab: number, filter?: string) => void;
}) {
  const now = new Date(),
    users = data.people;
  const months = Array.from(
    { length: 6 },
    (_, i) => new Date(now.getFullYear(), now.getMonth() - 5 + i, 1),
  );
  const counts = months.map(
    (m, i) =>
      users.filter(
        (p) =>
          new Date(p.joined) >= m &&
          new Date(p.joined) < (months[i + 1] || new Date(now.getTime() + 1)),
      ).length,
  );
  const stats: [string, number, string][] = [
    ['Inscrits', users.length, ''],
    [
      'Connectés sur 30 jours',
      users.filter((p) => Date.parse(p.seen) > Date.now() - 2592000000).length,
      'Récents',
    ],
    ['Ce mois-ci', counts[5], 'Nouveaux'],
    ['Parcours enregistrés', users.reduce((n, p) => n + p.routes, 0), ''],
    ['Abonnements Pro', users.filter((p) => p.subscribed).length, 'Abonnés'],
    ['Accès offerts actifs', users.filter((p) => p.gifted).length, 'Offerts'],
  ];
  return (
    <>
      <div className="hgp-console-grid">
        {stats.map(([label, n, f]) => (
          <button key={label} onClick={() => visit(1, f)}>
            <span>{label}</span>
            <strong>{n}</strong>
          </button>
        ))}
      </div>
      <div className="hgp-console-split">
        <div className="hgp-console-card">
          <h2>Inscriptions</h2>
          <div className="hgp-console-chart">
            {months.map((m, i) => (
              <div key={i}>
                {counts[i]}
                <i
                  style={{
                    height: Math.max(
                      3,
                      (110 * counts[i]) / Math.max(1, ...counts),
                    ),
                  }}
                />
                {m.toLocaleString('fr-FR', { month: 'short' })}
              </div>
            ))}
          </div>
        </div>
        <div className="hgp-console-card">
          <h2>À suivre</h2>
          <button onClick={() => visit(2)}>
            {data.tickets} message(s) à traiter <ChevronRight size={16} />
          </button>
          <button onClick={() => visit(1, 'Non confirmés')}>
            {users.filter((p) => !p.verified).length} inscription(s) à confirmer{' '}
            <ChevronRight size={16} />
          </button>
          {data.role === 'owner' && (
            <p>
              Revenus ·{' '}
              {SUBSCRIPTIONS_ENABLED
                ? 'Consulter Stripe'
                : 'Facturation désactivée'}
            </p>
          )}
        </div>
      </div>
      <h2>Dernières inscriptions</h2>
    </>
  );
}

function PersonRow({ p, open }: { p: Person; open: () => void }) {
  return (
    <button className="hgp-console-row" onClick={open}>
      <span>
        <b>{nameOf(p)}</b>
        <small>{p.email}</small>
      </span>
      <span>{p.privilege === 'user' ? offer(p) : roles[p.privilege]}</span>
      <span>
        {p.banned ? 'Suspendu' : p.verified ? 'Confirmé' : 'Non confirmé'}
      </span>
      <small>{date(p.joined)}</small>
      <ChevronRight size={16} />
    </button>
  );
}

type Change = (
  op: string,
  target: string,
  params: Record<string, string>,
) => Promise<boolean>;
function Member({
  p,
  owner,
  back,
  change,
}: {
  p: Person;
  owner: boolean;
  back: () => void;
  change: Change;
}) {
  const [detail, setDetail] = useState<Detail>();
  const [op, setOp] = useState(''),
    [duration, setDuration] = useState('1m'),
    [error, setError] = useState(false);
  const normal = p.privilege === 'user',
    allowed = normal || (owner && p.privilege === 'admin');
  useEffect(() => {
    let active = true;
    read('person', p.id)
      .then((d) => {
        if (active) setDetail(d);
      })
      .catch(() => setError(true));
    return () => {
      active = false;
    };
  }, [p]);
  const options = allowed
    ? [
        ...(p.verified ? ['gift', ...(p.gifted ? ['revoke'] : [])] : []),
        ...(normal
          ? ['profile', 'reset', p.banned ? 'restore' : 'suspend']
          : []),
        ...(owner
          ? normal
            ? [...(p.verified && !p.banned ? ['promote'] : []), 'delete']
            : ['demote']
          : []),
      ]
    : [];
  return (
    <>
      <button onClick={back}>← Retour à la liste</button>
      <div className="hgp-console-card">
        <h2>
          {nameOf(p)} · {roles[p.privilege]}
        </h2>
        <p>
          {p.email} · {p.verified ? 'Confirmé' : 'Non confirmé'}{' '}
          {p.banned && '· Suspendu'}
        </p>
        <dl>
          {Object.entries({
            Téléphone: p.phone || 'Non renseigné',
            Inscription: date(p.joined, true),
            'Dernière connexion': date(p.seen, true),
            Parcours: p.routes,
            'Distance connue': detail?.km != null ? detail.km + ' km' : '—',
            'Points clés': detail ? detail.points || 0 : '—',
            Formule: offer(p),
            Abonnement:
              (p.status || 'Aucun') + (p.ends ? ' · ' + date(p.ends) : ''),
            'Accès offert': p.gifted
              ? p.expires
                ? date(p.expires, true)
                : 'À vie'
              : 'Aucun',
          }).map(([label, v]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        {options.length > 0 ? (
          <div className="hgp-console-actions">
            {options.map((a) => (
              <button
                key={a}
                className={
                  a === 'delete' ? 'danger' : a === 'gift' ? 'solid' : ''
                }
                onClick={() => setOp(a)}
              >
                {a === 'gift' && p.gifted ? 'Remplacer le cadeau' : actions[a]}
              </button>
            ))}
          </div>
        ) : (
          <p>Compte protégé</p>
        )}
        {op && (
          <form
            key={op}
            onSubmit={async (e) => {
              e.preventDefault();
              const params = Object.fromEntries(
                new FormData(e.currentTarget),
              ) as Record<string, string>;
              if (params.expires)
                params.expires = new Date(params.expires).toISOString();
              if (await change(op, p.id, { ...params, email: p.email }))
                setOp('');
            }}
          >
            <h3>
              {actions[op]} · {p.email}
            </h3>
            {op === 'gift' && (
              <>
                <p>
                  Sans prélèvement. Remplace le cadeau en cours et conserve tout
                  abonnement existant.
                </p>
                <select
                  aria-label="Durée"
                  name="duration"
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                >
                  {Object.entries({
                    '7d': '7 jours',
                    '1m': '1 mois',
                    '3m': '3 mois',
                    '6m': '6 mois',
                    '1y': '1 an',
                    life: 'À vie',
                    custom: 'Date personnalisée',
                  }).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
                {duration === 'custom' && (
                  <label>
                    Fin de l’accès
                    <input type="datetime-local" required name="expires" />
                  </label>
                )}
                <input
                  name="reason"
                  placeholder="Motif facultatif"
                  maxLength={250}
                />
              </>
            )}
            {op === 'profile' && (
              <>
                <label>
                  Prénom
                  <input
                    name="first"
                    defaultValue={p.first || ''}
                    required
                    maxLength={80}
                  />
                </label>
                <label>
                  Nom
                  <input
                    name="last"
                    defaultValue={p.last || ''}
                    required
                    maxLength={80}
                  />
                </label>
              </>
            )}
            {op === 'promote' && (
              <p>
                Ce membre pourra consulter les coordonnées des inscrits, gérer
                les cadeaux, suspendre des membres et traiter les messages. La
                double authentification sera obligatoire.
              </p>
            )}
            {op === 'suspend' && (
              <p>
                Les sessions seront fermées et les prochaines connexions
                bloquées.
              </p>
            )}
            {op === 'delete' && (
              <label>
                Suppression définitive des données personnelles et parcours.
                Recopie l’adresse e-mail pour confirmer.
                <input
                  required
                  name="confirm"
                  type="email"
                  autoComplete="off"
                />
              </label>
            )}
            <div className="hgp-console-actions">
              <button type="button" onClick={() => setOp('')}>
                Annuler
              </button>
              <button className={op === 'delete' ? 'danger' : 'solid'}>
                Confirmer
              </button>
            </div>
          </form>
        )}
      </div>
      <div className="hgp-console-card">
        <h2>Historique des accès</h2>
        {error
          ? 'Historique indisponible'
          : !detail
            ? 'Chargement…'
            : !detail.gifts && !detail.history
              ? 'Aucun changement enregistré.'
              : null}
        {detail?.gifts?.map((g) => (
          <p key={g.created}>
            {date(g.created)} · Pro offert{' '}
            {g.expires ? 'jusqu’au ' + date(g.expires) : 'à vie'}{' '}
            {g.revoked && g.revoked !== g.expires
              ? '· retiré le ' + date(g.revoked)
              : ''}{' '}
            · {g.reason}
          </p>
        ))}
        {detail?.history?.map((h) => (
          <p key={h.created}>
            {date(h.created)} · {h.plan} · {h.status}{' '}
            {h.ends && '· fin le ' + date(h.ends)}
          </p>
        ))}
      </div>
    </>
  );
}

export default function Admin({
  close,
  catalog,
}: {
  close: () => void;
  catalog: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<Data>(),
    [locked, setLocked] = useState(false),
    [busy, setBusy] = useState(false);
  const [tab, setTab] = useState(0),
    [filter, setFilter] = useState(''),
    [query, setQuery] = useState(''),
    [selected, select] = useState('');
  const [page, setPage] = useState(0),
    [tickets, setTickets] = useState<Ticket[]>([]),
    [logs, setLogs] = useState<Log[]>([]);
  const [notice, setNotice] = useState('');
  function visit(i: number, f = '') {
    setTab(i);
    setFilter(f);
    setQuery('');
    select('');
    setPage(0);
    setNotice('');
    ref.current?.scrollTo(0, 0);
  }
  function fail(e: unknown) {
    if ((e as { code: string })?.code === '42501') {
      setLocked(true);
      setData(undefined);
      setTickets([]);
      setLogs([]);
    } else
      setNotice(
        'Opération impossible. Vérifie la saisie, les droits et la connexion.',
      );
  }
  async function refresh() {
    try {
      const result = await read('people');
      if (!Array.isArray(result?.people) || !['owner', 'admin'].includes(result.role)) {
        throw new Error('Réponse administrative invalide');
      }
      setData(result);
      setLocked(false);
    } catch (e) {
      fail(e);
    }
  }
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    void refresh();
    return () => el.close();
  }, []);
  useEffect(() => {
    if (!data) return;
    const timer = setInterval(() => {
      void supabase.rpc('hgp_role').then(({ data: r }) => {
        if (r !== data.role) close();
      });
    }, 30000);
    return () => clearInterval(timer);
  }, [data, close]);
  useEffect(() => {
    let alive = true;
    if (data && (tab === 2 || tab === 4)) {
      setTickets([]);
      setLogs([]);
      read(tab === 2 ? 'tickets' : 'audit', undefined, page)
        .then((d) => {
          if (alive) (tab === 2 ? setTickets : setLogs)(d || []);
        })
        .catch(fail);
    }
    return () => {
      alive = false;
    };
  }, [data, tab, page]);
  const change: Change = async (op, target, params) => {
    if (busy) return false;
    setBusy(true);
    setNotice('');
    try {
      const { error } =
        op === 'reset'
          ? await supabase.auth.resetPasswordForEmail(params.email, {
              redirectTo: location.href.split('#')[0],
            })
          : await supabase.rpc('hgp_change', { op, target, params });
      if (error) throw error;
      if (op === 'delete') select('');
      setNotice(
        op === 'reset'
          ? 'Demande de réinitialisation envoyée.'
          : 'Modification enregistrée.',
      );
      await refresh();
      return true;
    } catch (e) {
      fail(e);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const people = data?.people || [],
    person = people.find((p) => p.id === selected);
  const predicates: Record<string, (p: Person) => boolean> = {
    Abonnés: (p) => p.subscribed,
    Offerts: (p) => p.gifted,
    'Anciens Pro': (p) => p.previous && !p.subscribed,
    Gratuits: (p) => !p.subscribed && !p.gifted,
    Suspendus: (p) => p.banned,
    'Non confirmés': (p) => !p.verified,
    Récents: (p) => Date.parse(p.seen) > Date.now() - 2592000000,
    Nouveaux: (p) =>
      new Date(p.joined) >=
      new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  };
  const matches = people.filter(
    (p) =>
      (tab !== 3 || p.privilege !== 'user') &&
      (!filter || predicates[filter](p)) &&
      normalize([nameOf(p), p.email, p.phone].join(' ')).includes(
        normalize(query.trim()),
      ),
  );
  const rows =
    tab === 0 ? people.slice(0, 5) : matches.slice(page * 50, page * 50 + 50);
  return (
    <dialog ref={ref} className="hgp-console" onCancel={close}>
      <div className="hgp-console-top">
        <img width="154" src="./brand/logo-horizontal.svg" alt="HorizonsGPX" />
        <button onClick={close}>
          <ArrowLeft size={16} /> Retour au site
        </button>
      </div>
      {locked ? (
        <Verification unlock={refresh} />
      ) : !data ? (
        <div className="hgp-console-card">
          {notice || 'Vérification des accès…'}{' '}
          <button onClick={refresh}>Réessayer</button>
        </div>
      ) : (
        <div className="hgp-console-wrap">
          <div className="hgp-console-menu">
            <b>
              <ShieldCheck size={18} />
              {roles[data.role]}
            </b>
            {tabs.map((t, i) => {
              const Icon = icons[i];
              return (
                <button
                  key={i}
                  aria-pressed={i === tab}
                  onClick={() => visit(i)}
                >
                  <Icon size={17} />
                  {t}
                  {i === 2 && !!data.tickets && <b>{data.tickets}</b>}
                </button>
              );
            })}
          </div>
          <fieldset disabled={busy}>
            <div className="hgp-console-line">
              <h1>{person ? 'Fiche membre' : tabs[tab]}</h1>
              <button
                aria-label="Actualiser"
                onClick={() => {
                  setNotice('');
                  void refresh();
                }}
              >
                <RefreshCw size={17} />
              </button>
            </div>
            {notice && <p role="status">{notice}</p>}
            {person ? (
              <Member
                key={person.id}
                p={person}
                owner={data.role === 'owner'}
                change={change}
                back={() => {
                  select('');
                  setNotice('');
                }}
              />
            ) : (
              <>
                {tab === 0 && <Overview data={data} visit={visit} />}
                {tab === 3 && (
                  <div className="hgp-console-card">
                    <p>
                      Seul le super admin peut gérer les droits. Les
                      administrateurs doivent activer la double
                      authentification.
                    </p>
                    {data.role === 'owner' && (
                      <button className="solid" onClick={() => visit(1)}>
                        Choisir un membre à nommer
                      </button>
                    )}
                  </div>
                )}
                {tab === 1 && (
                  <div className="hgp-console-actions">
                    <Search size={18} />
                    <input
                      aria-label="Recherche"
                      placeholder="Nom, e-mail ou téléphone"
                      value={query}
                      onChange={(e) => {
                        setQuery(e.target.value);
                        setPage(0);
                      }}
                    />
                    <select
                      aria-label="Filtrer"
                      value={filter}
                      onChange={(e) => {
                        setFilter(e.target.value);
                        setPage(0);
                      }}
                    >
                      <option value="">Tous les membres</option>
                      {Object.keys(predicates).map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                    </select>
                    <b>{matches.length} résultat(s)</b>
                  </div>
                )}
                {[0, 1, 3].includes(tab) && (
                  <div className="hgp-console-card hgp-console-list">
                    {rows.map((p) => (
                      <PersonRow
                        key={p.id}
                        p={p}
                        open={() => {
                          select(p.id);
                          ref.current?.scrollTo(0, 0);
                        }}
                      />
                    ))}
                    {!rows.length && 'Aucun membre trouvé.'}
                  </div>
                )}
                {tab === 2 && (
                  <>
                    <p>
                      Les captures facultatives restent dans les e-mails de
                      support.
                    </p>
                    {!tickets.length && 'Aucun message.'}
                    {tickets.map((t) => (
                      <div key={t.id} className="hgp-console-card">
                        <div className="hgp-console-line">
                          <b>
                            {t.kind === 'probleme' ? 'Problème' : 'Suggestion'}{' '}
                            · {date(t.created_at, true)}
                          </b>
                          {t.resolution === 'done' ? (
                            <span className="hgp-console-resolved">
                              <Check size={16} aria-hidden="true" /> Résolu
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="solid"
                              onClick={() => change('ticket', t.id, { status: 'done' })}
                            >
                              <Check size={16} aria-hidden="true" /> Résolu
                            </button>
                          )}
                        </div>
                        <p>
                          {t.sender_name} ·{' '}
                          <a
                            href={
                              'mailto:' + encodeURIComponent(t.sender_email)
                            }
                          >
                            {t.sender_email}
                          </a>
                        </p>
                        <p style={{ whiteSpace: 'pre-wrap' }}>{t.message}</p>
                        <small>
                          {t.page} · {t.browser} ·{' '}
                          {t.emailed
                            ? 'Transmis par e-mail'
                            : 'Envoi non confirmé'}
                        </small>
                      </div>
                    ))}
                  </>
                )}
                {tab === 4 && (
                  <>
                    {!logs.length && 'Aucune action enregistrée.'}
                    {logs.map((l, i) => (
                      <div className="hgp-console-card" key={i}>
                        <b>
                          {actions[l.action]} · {date(l.created, true)}
                        </b>
                        <p>
                          {l.who || l.actor} → {l.recipient || l.target}
                        </p>
                        {statuses[l.detail] || l.detail}
                      </div>
                    ))}
                  </>
                )}
                {tab === 5 && (
                  <>
                    <div className="hgp-console-card">
                      <h2>Accès et abonnements</h2>
                      <p>
                        Double authentification obligatoire pour
                        l’administration.
                      </p>
                      <p>
                        {SUBSCRIPTIONS_ENABLED
                          ? 'Abonnements ouverts'
                          : 'Service gratuit et illimité. Les cadeaux Pro sont enregistrés sans paiement.'}
                      </p>
                      <button onClick={() => visit(3)}>Voir l’équipe</button>
                    </div>
                    <div className="hgp-console-card">
                      <h2>Bibliothèque publique</h2>
                      <p>
                        {data.catalog} parcours · {data.lists} listes de points
                        clés
                      </p>
                      <p>Les droits de publication sont gérés séparément.</p>
                      <button onClick={catalog}>Ouvrir la bibliothèque</button>
                    </div>
                  </>
                )}
                {tab !== 0 &&
                  (page > 0 ||
                    (tab === 2
                      ? tickets.length === 50
                      : tab === 4
                        ? logs.length === 50
                        : matches.length > 50)) && (
                    <div className="hgp-console-actions">
                      <button
                        disabled={!page}
                        onClick={() => setPage(page - 1)}
                      >
                        Précédent
                      </button>
                      {page + 1}
                      <button
                        disabled={
                          tab === 2
                            ? tickets.length < 50
                            : tab === 4
                              ? logs.length < 50
                              : matches.length <= (page + 1) * 50
                        }
                        onClick={() => setPage(page + 1)}
                      >
                        Suivant
                      </button>
                    </div>
                  )}
              </>
            )}
          </fieldset>
        </div>
      )}
    </dialog>
  );
}
