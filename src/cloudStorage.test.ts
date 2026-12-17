import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CloudStorage, type CloudBackend, type SyncStatus } from './cloudStorage';
import { DRAFT_KEY, SAVED_KEY, readDraft, readSaved, type Snapshot } from './storage';
import { routeKey } from './routing';
import { FOLDERS_KEY, readFolders, type FolderRecord } from './folders';
import { LIBRARY_KEY, readLibrary, type Collection } from './library';

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return { get length() { return data.size; }, key: index => [...data.keys()][index] ?? null, getItem: key => data.get(key) ?? null, setItem: (key, value) => { data.set(key, value); }, removeItem: key => { data.delete(key); }, clear: () => data.clear() };
}
type Key = 'draft' | 'saved' | 'library' | 'folders';
class MemoryBackend implements CloudBackend {
  rows = new Map<Key, { payload: unknown; revision: number }>();
  offline = false;
  async read() { if (this.offline) throw new Error('offline'); return [...this.rows].map(([document_key, row]) => ({ document_key, ...row })); }
  async insert(key: Key, payload: unknown) { if (this.offline) throw new Error('offline'); if (this.rows.has(key)) return null; this.rows.set(key, { payload, revision: 1 }); return 1; }
  async update(key: Key, payload: unknown, revision: number) { if (this.offline) throw new Error('offline'); if (this.rows.get(key)?.revision !== revision) return null; this.rows.set(key, { payload, revision: revision + 1 }); return revision + 1; }
}
const sample: Snapshot = { version: 1, name: 'Alpes', activity: 'gravel', points: [{ id: 'a', lat: 45, lng: 6 }, { id: 'b', lat: 46, lng: 7 }], boundaries: [], cached: null };
beforeEach(() => { vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() }); });
afterEach(() => { vi.unstubAllGlobals(); });

describe('synchronisation privée', () => {
  it('charge le compte puis enregistre les changements avec une révision', async () => {
    const local = memoryStorage(), backend = new MemoryBackend(), states: SyncStatus[] = [];
    backend.rows.set('draft', { payload: sample, revision: 2 });
    const store = new CloudStorage(local, backend, 'user-1', status => states.push(status));
    await store.initialize();
    expect(JSON.parse(store.getItem(DRAFT_KEY)!)).toEqual(sample);
    store.setItem(DRAFT_KEY, JSON.stringify({ ...sample, name: 'Nouveau nom' }));
    expect(await store.flush()).toBe(true);
    expect(backend.rows.get('draft')).toEqual({ payload: { ...sample, name: 'Nouveau nom' }, revision: 3 });
    expect(states.at(-1)).toBe('synced');
    store.dispose();
  });
  it('retrouve les parcours après réorganisation des champs JSON par la base', async () => {
    const backend = new MemoryBackend();
    const points = sample.points;
    const route = { coordinates: [[45, 6], [46, 7]] as [number, number][], legs: [[[45, 6], [46, 7]]] as [number, number][][], distance: 500 };
    const cached = { key: JSON.stringify([sample.activity, points]), activity: sample.activity, points, route };
    const original = { ...sample, cached };
    // PostgreSQL jsonb peut renvoyer les champs des objets dans un ordre différent.
    const reordered = JSON.parse(JSON.stringify(original), (_key, value) => value && !Array.isArray(value) && typeof value === 'object' ? Object.fromEntries(Object.entries(value).reverse()) : value);
    backend.rows.set('draft', { payload: reordered, revision: 1 });
    backend.rows.set('saved', { payload: [{ id: '1', updatedAt: '2026-01-01', snapshot: reordered }], revision: 1 });
    const store = new CloudStorage(memoryStorage(), backend, 'user-1', () => {});
    await store.initialize();
    expect(readDraft(store)?.cached?.route).toEqual(route);
    expect(readSaved(store)[0].snapshot.cached?.route).toEqual(route);
    expect(readDraft(store)?.cached?.key).toBe(routeKey(sample.activity, reordered.cached.points));
    store.dispose();
  });
  it('conserve les modifications hors ligne et les envoie après reconnexion', async () => {
    const local = memoryStorage(), backend = new MemoryBackend();
    backend.rows.set('draft', { payload: sample, revision: 1 });
    let store = new CloudStorage(local, backend, 'user-1', () => {});
    await store.initialize(); backend.offline = true;
    store.setItem(DRAFT_KEY, JSON.stringify({ ...sample, name: 'Hors ligne' }));
    expect(await store.flush()).toBe(false);
    store.dispose(); backend.offline = false;
    store = new CloudStorage(local, backend, 'user-1', () => {});
    await store.initialize();
    expect(JSON.parse(store.getItem(DRAFT_KEY)!).name).toBe('Hors ligne');
    expect(await store.flush()).toBe(true);
    expect((backend.rows.get('draft')?.payload as Snapshot).name).toBe('Hors ligne');
    store.dispose();
  });
  it('réunit sans rien demander un brouillon modifié ici et sur un autre appareil', async () => {
    const local = memoryStorage(), backend = new MemoryBackend(), states: SyncStatus[] = [];
    backend.rows.set('draft', { payload: sample, revision: 1 });
    let merges = 0;
    const store = new CloudStorage(local, backend, 'user-1', status => states.push(status), () => { merges++; });
    await store.initialize();
    store.setItem(DRAFT_KEY, JSON.stringify({ ...sample, name: 'Local' }));
    backend.rows.set('draft', { payload: { ...sample, name: 'Autre appareil' }, revision: 2 });
    expect(await store.flush()).toBe(true);
    expect(states.at(-1)).toBe('synced');
    expect(merges).toBe(1);
    expect((backend.rows.get('draft')?.payload as Snapshot).name).toBe('Local');
    expect(readSaved(store).map(route => route.snapshot.name)).toEqual(['Autre appareil (autre version)']);
    expect((backend.rows.get('saved')?.payload as unknown[]).length).toBe(1);
    store.dispose();
  });
  it('réunit à l’ouverture les parcours enregistrés de deux appareils', async () => {
    const local = memoryStorage(), backend = new MemoryBackend(), states: SyncStatus[] = [];
    const route = (id: string, name: string, updatedAt: string) => ({ id, updatedAt, snapshot: { ...sample, name } });
    backend.rows.set('saved', { payload: [route('a', 'A', '2026-12-01'), route('b', 'B', '2026-12-01')], revision: 1 });
    let store = new CloudStorage(local, backend, 'user-1', () => {});
    await store.initialize(); backend.offline = true;
    // Ici, hors ligne : A modifié, B supprimé. Ailleurs : C ajouté.
    store.setItem(SAVED_KEY, JSON.stringify([route('a', 'A modifié', '2026-12-02')]));
    store.dispose(); backend.offline = false;
    backend.rows.set('saved', { payload: [route('c', 'C', '2026-12-03'), route('a', 'A', '2026-12-01'), route('b', 'B', '2026-12-01')], revision: 2 });
    store = new CloudStorage(local, backend, 'user-1', status => states.push(status));
    await store.initialize();
    expect(await store.flush()).toBe(true);
    expect(readSaved(store).map(entry => entry.snapshot.name)).toEqual(['C', 'A modifié']);
    expect(states).toEqual(['saving', 'saving', 'synced']);
    store.dispose();
  });
  it('signale une panne, sans boucler, quand la base refuse l’écriture', async () => {
    const backend = new MemoryBackend(), states: SyncStatus[] = [];
    backend.rows.set('draft', { payload: sample, revision: 1 });
    const store = new CloudStorage(memoryStorage(), backend, 'user-1', status => states.push(status));
    await store.initialize();
    backend.update = async () => null;
    store.setItem(DRAFT_KEY, JSON.stringify({ ...sample, name: 'Refusé' }));
    expect(await store.flush()).toBe(false);
    expect(states.at(-1)).toBe('offline');
    store.dispose();
  });
  /** La base applique l’écriture, mais la page est rechargée avant d’en recevoir la réponse. */
  async function reloadDuringSend(laterEdit?: string) {
    const local = memoryStorage(), backend = new MemoryBackend();
    backend.rows.set('draft', { payload: sample, revision: 1 });
    const update = backend.update.bind(backend);
    backend.update = async (...args) => { await update(...args); return new Promise<number>(() => {}); };
    const store = new CloudStorage(local, backend, 'user-1', () => {});
    await store.initialize();
    store.setItem(DRAFT_KEY, JSON.stringify({ ...sample, name: 'Envoyé' }));
    void store.flush();
    if (laterEdit) store.setItem(DRAFT_KEY, JSON.stringify({ ...sample, name: laterEdit }));
    store.dispose();
    backend.update = update;
    return { local, backend };
  }
  it('ne signale pas de conflit après un rechargement pendant un envoi', async () => {
    const { local, backend } = await reloadDuringSend(), states: SyncStatus[] = [];
    const store = new CloudStorage(local, backend, 'user-1', status => states.push(status));
    await store.initialize();
    expect(states).toEqual(['synced']);
    expect(backend.rows.get('draft')?.revision).toBe(2);
    store.setItem(DRAFT_KEY, JSON.stringify({ ...sample, name: 'Suite' }));
    expect(await store.flush()).toBe(true);
    expect(backend.rows.get('draft')?.revision).toBe(3);
    store.dispose();
  });
  it('envoie la modification faite pendant un envoi interrompu', async () => {
    const { local, backend } = await reloadDuringSend('Dernier'), states: SyncStatus[] = [];
    const store = new CloudStorage(local, backend, 'user-1', status => states.push(status));
    await store.initialize();
    expect(await store.flush()).toBe(true);
    expect(states).not.toContain('conflict');
    expect((backend.rows.get('draft')?.payload as Snapshot).name).toBe('Dernier');
    expect(backend.rows.get('draft')?.revision).toBe(3);
    store.dispose();
  });
  it('reprend après une réponse perdue sans recharger la page', async () => {
    const backend = new MemoryBackend(), states: SyncStatus[] = [];
    backend.rows.set('draft', { payload: sample, revision: 1 });
    const update = backend.update.bind(backend);
    let first = true;
    backend.update = async (...args) => { const revision = await update(...args); if (first) { first = false; throw new Error('réseau coupé'); } return revision; };
    const store = new CloudStorage(memoryStorage(), backend, 'user-1', status => states.push(status));
    await store.initialize();
    store.setItem(DRAFT_KEY, JSON.stringify({ ...sample, name: 'Envoyé' }));
    expect(await store.flush()).toBe(false);
    store.setItem(DRAFT_KEY, JSON.stringify({ ...sample, name: 'Dernier' }));
    expect(await store.flush()).toBe(true);
    expect(states).not.toContain('conflict');
    expect((backend.rows.get('draft')?.payload as Snapshot).name).toBe('Dernier');
    store.dispose();
  });
  it('considère comme à jour une copie locale identique à celle du compte', async () => {
    const local = memoryStorage(), backend = new MemoryBackend(), states: SyncStatus[] = [];
    // État laissé par l’ancienne version : modification en attente, déjà présente en ligne, champs réordonnés par la base.
    local.setItem(`openworld.account.user-1.${DRAFT_KEY}`, JSON.stringify(sample));
    local.setItem('openworld.account.user-1.sync.draft', JSON.stringify({ revision: 429, dirty: true }));
    backend.rows.set('draft', { payload: Object.fromEntries(Object.entries(sample).reverse()), revision: 430 });
    const store = new CloudStorage(local, backend, 'user-1', status => states.push(status));
    await store.initialize();
    expect(states).toEqual(['synced']);
    expect(JSON.parse(local.getItem('openworld.account.user-1.sync.draft')!)).toEqual({ revision: 430, dirty: false });
    store.dispose();
  });
  it('ne perd rien si un autre appareil a modifié le compte après un envoi interrompu', async () => {
    const { local, backend } = await reloadDuringSend('Dernier'), states: SyncStatus[] = [];
    backend.rows.set('draft', { payload: { ...sample, name: 'Autre appareil' }, revision: 3 });
    const store = new CloudStorage(local, backend, 'user-1', status => states.push(status));
    await store.initialize();
    expect(await store.flush()).toBe(true);
    expect((backend.rows.get('draft')?.payload as Snapshot).name).toBe('Dernier');
    expect(readSaved(store).map(route => route.snapshot.name)).toEqual(['Autre appareil (autre version)']);
    store.dispose();
  });
  it('n’efface pas une modification effectuée pendant un envoi', async () => {
    const local = memoryStorage(), backend = new MemoryBackend();
    backend.rows.set('draft', { payload: sample, revision: 1 });
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const update = backend.update.bind(backend);
    let first = true;
    backend.update = async (...args) => { if (first) { first = false; await gate; } return update(...args); };
    const store = new CloudStorage(local, backend, 'user-1', () => {});
    await store.initialize();
    store.setItem(DRAFT_KEY, JSON.stringify({ ...sample, name: 'Premier' }));
    const flushing = store.flush();
    store.setItem(DRAFT_KEY, JSON.stringify({ ...sample, name: 'Dernier' }));
    release();
    expect(await flushing).toBe(true);
    expect((backend.rows.get('draft')?.payload as Snapshot).name).toBe('Dernier');
    expect(backend.rows.get('draft')?.revision).toBe(3);
    store.dispose();
  });
  it('envoie aussi un brouillon modifié pendant l’envoi des parcours', async () => {
    const backend = new MemoryBackend();
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const insert = backend.insert.bind(backend);
    backend.insert = async (...args) => { if (args[0] === 'saved') await gate; return insert(...args); };
    const store = new CloudStorage(memoryStorage(), backend, 'user-1', () => {});
    await store.initialize();
    store.setItem(SAVED_KEY, JSON.stringify([{ id: '1', updatedAt: '2026-01-01', snapshot: sample }]));
    const flushing = store.flush();
    store.setItem(DRAFT_KEY, JSON.stringify(sample));
    release();
    expect(await flushing).toBe(true);
    expect(backend.rows.get('draft')?.payload).toEqual(sample);
    store.dispose();
  });
  it('isole les caches locaux entre comptes', async () => {
    const local = memoryStorage(), backend1 = new MemoryBackend(), backend2 = new MemoryBackend();
    const one = new CloudStorage(local, backend1, 'user-1', () => {}), two = new CloudStorage(local, backend2, 'user-2', () => {});
    await one.initialize(); await two.initialize();
    one.setItem(SAVED_KEY, JSON.stringify([{ id: '1', updatedAt: '2026-01-01', snapshot: sample }]));
    expect(two.getItem(SAVED_KEY)).toBeNull();
    one.dispose(); two.dispose();
  });
  it('synchronise la bibliothèque de points avec le compte', async () => {
    const local = memoryStorage(), backend = new MemoryBackend();
    const collection: Collection = { id: 'c1', name: 'Cols', updatedAt: '2026-11-22T10:00:00Z', points: [{ id: 'p1', name: 'Galibier', lat: 45, lng: 6.4, icon: '🏔️' }] };
    const store = new CloudStorage(local, backend, 'user-1', () => undefined);
    await store.initialize();
    store.setItem(LIBRARY_KEY, JSON.stringify([collection]));
    expect(await store.flush()).toBe(true);
    expect(backend.rows.get('library')).toEqual({ payload: [collection], revision: 1 });
    const other = new CloudStorage(memoryStorage(), backend, 'user-1', () => undefined);
    await other.initialize();
    expect(readLibrary(other)).toEqual([collection]);
    expect(() => store.setItem(LIBRARY_KEY, JSON.stringify([{ ...collection, points: [{ ...collection.points[0], icon: '' }] }]))).toThrow();
    store.dispose(); other.dispose();
  });
});

it('synchronise les dossiers et réunit les ajouts faits sur deux appareils', async () => {
  const backend = new MemoryBackend(), localA = memoryStorage(), localB = memoryStorage();
  const a = new CloudStorage(localA, backend, 'user-1', () => {}), b = new CloudStorage(localB, backend, 'user-1', () => {});
  await a.initialize(); await b.initialize();
  const first: FolderRecord = { id: 'f1', type: 'folder', area: 'routes', parentId: null, name: 'Alpes', updatedAt: '2026-01-01T10:00:00Z' };
  const second: FolderRecord = { id: 'f2', type: 'folder', area: 'kmz', parentId: null, name: 'Cols', updatedAt: '2026-01-01T10:01:00Z' };
  a.setItem(FOLDERS_KEY, JSON.stringify([first])); b.setItem(FOLDERS_KEY, JSON.stringify([second]));
  expect(await a.flush()).toBe(true); expect(await b.flush()).toBe(true);
  const third = new CloudStorage(memoryStorage(), backend, 'user-1', () => {}); await third.initialize();
  expect(readFolders(third).map(f => f.name).sort()).toEqual(['Alpes', 'Cols']);
  a.dispose(); b.dispose(); third.dispose();
});
