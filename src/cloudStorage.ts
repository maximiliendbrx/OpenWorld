import { DRAFT_KEY, SAVED_KEY, isSnapshot, type SavedRoute, type Snapshot } from './storage';
import { LIBRARY_KEY, isLibrary, type Collection } from './library';
import { FOLDERS_KEY, isFolderRecords, mergeFolderRecords, type FolderRecord } from './folders';
import { draftToKeep, fingerprint, mergeLibrary, mergeSaved, stamps, type Stamps } from './merge';

type DocumentKey = 'draft' | 'saved' | 'library' | 'folders';
type RemoteRow = { document_key: DocumentKey; payload: unknown; revision: number };
/** `sent` : empreintes des envois partis depuis la révision connue et restés sans réponse. `base` : état lors de la dernière synchronisation. */
type SyncMeta = { revision: number | null; dirty: boolean; sent?: string[]; base?: Stamps };
const SENT_LIMIT = 10;
export type SyncStatus = 'synced' | 'saving' | 'offline';
export interface CloudBackend {
  read(): Promise<RemoteRow[]>;
  insert(key: DocumentKey, payload: unknown): Promise<number | null>;
  update(key: DocumentKey, payload: unknown, revision: number): Promise<number | null>;
}
const keys: Record<DocumentKey, string> = { draft: DRAFT_KEY, saved: SAVED_KEY, library: LIBRARY_KEY, folders: FOLDERS_KEY };
const documents: DocumentKey[] = ['draft', 'saved', 'library', 'folders'];
/** Les listes d’abord : réunir deux brouillons peut y ajouter un parcours. */
const loadOrder: DocumentKey[] = ['saved', 'library', 'folders', 'draft'];
const stampsFor = (key: DocumentKey, payload: unknown): Stamps | undefined => key === 'draft' ? undefined : stamps((payload ?? []) as SavedRoute[]);
function documentFor(key: string): DocumentKey | undefined { return documents.find(name => keys[name] === key); }
function validPayload(key: DocumentKey, value: unknown): boolean {
  if (key === 'draft') return value === null || isSnapshot(value);
  if (key === 'library') return isLibrary(value);
  if (key === 'folders') return isFolderRecords(value);
  return Array.isArray(value) && value.length <= 1000 && value.every((entry: SavedRoute) => entry && typeof entry.id === 'string' && typeof entry.updatedAt === 'string' && isSnapshot(entry.snapshot));
}

/** Local durable cache and revision-checked cloud writes for one authenticated user. */
export class CloudStorage implements Storage {
  private prefix: string;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running: Promise<boolean> | null = null;
  private disposed = false;
  private readonly online = () => { void this.flush(); };
  /** `onMerge` : des données venues d’ailleurs ont été réunies avec celles de cet appareil, l’affichage doit les relire. */
  constructor(private local: Storage, private backend: CloudBackend, userId: string, private onStatus: (status: SyncStatus) => void, private onMerge: () => void = () => {}) {
    this.prefix = `openworld.account.${userId}.`;
    window.addEventListener('online', this.online);
  }
  get length() { return documents.filter(key => this.getItem(keys[key]) !== null).length; }
  key(index: number) { return documents.map(key => keys[key]).filter(key => this.getItem(key) !== null)[index] ?? null; }
  getItem(key: string) { return this.local.getItem(this.prefix + key); }
  private metaKey(key: DocumentKey) { return `${this.prefix}sync.${key}`; }
  private readMeta(key: DocumentKey): SyncMeta {
    const raw = this.local.getItem(this.metaKey(key));
    if (!raw) return { revision: null, dirty: false };
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object') throw new Error('État de synchronisation illisible.');
    const meta = value as SyncMeta;
    if ((meta.revision !== null && (!Number.isSafeInteger(meta.revision) || meta.revision < 1)) || typeof meta.dirty !== 'boolean' || (meta.sent !== undefined && !Array.isArray(meta.sent)) || (meta.base !== undefined && typeof meta.base !== 'object')) throw new Error('État de synchronisation invalide.');
    return meta;
  }
  private writeMeta(key: DocumentKey, meta: SyncMeta) { this.local.setItem(this.metaKey(key), JSON.stringify(meta)); }
  private payloadFrom(key: DocumentKey, raw: string | null): unknown { return raw === null ? (key === 'saved' || key === 'library' || key === 'folders' ? [] : null) : JSON.parse(raw); }
  /**
   * Une version en ligne plus récente n’est pas un conflit si elle vient de cet appareil (la réponse de l’envoi
   * s’est perdue : page rechargée ou réseau coupé) ou si elle est identique à la copie locale.
   */
  private adoptRemote(key: DocumentKey, meta: SyncMeta, row: RemoteRow | undefined): boolean {
    if (!row || row.revision === meta.revision) return false;
    const remote = fingerprint(row.payload);
    const same = remote === fingerprint(this.payloadFrom(key, this.getItem(keys[key])));
    if (!same && !meta.sent?.includes(remote)) return false;
    this.writeMeta(key, { revision: row.revision, dirty: !same, base: stampsFor(key, row.payload) });
    return true;
  }
  /** La version en ligne a changé pendant que des modifications attendaient ici : on réunit les deux, sans rien demander. */
  private combine(key: DocumentKey, meta: SyncMeta, row: RemoteRow) {
    const mine = this.payloadFrom(key, this.getItem(keys[key]));
    let merged = mine;
    if (key === 'saved') merged = mergeSaved(meta.base, mine as SavedRoute[], (row.payload ?? []) as SavedRoute[]);
    else if (key === 'folders') merged = mergeFolderRecords(meta.base, mine as FolderRecord[], (row.payload ?? []) as FolderRecord[]);
    else if (key === 'library') merged = mergeLibrary(meta.base, mine as Collection[], (row.payload ?? []) as Collection[]);
    else {
      const saved = this.payloadFrom('saved', this.getItem(SAVED_KEY)) as SavedRoute[];
      const extra = draftToKeep(mine as Snapshot | null, row.payload as Snapshot | null, saved, new Date().toISOString());
      if (extra) this.setItem(SAVED_KEY, JSON.stringify([extra, ...saved].slice(0, 1000)));
    }
    if (merged === null) this.local.removeItem(this.prefix + keys[key]);
    else this.local.setItem(this.prefix + keys[key], JSON.stringify(merged));
    this.writeMeta(key, { revision: row.revision, dirty: fingerprint(merged) !== fingerprint(row.payload), base: stampsFor(key, row.payload) });
  }
  setItem(key: string, value: string) {
    const document = documentFor(key);
    if (!document) { this.local.setItem(this.prefix + key, value); return; }
    if (this.getItem(key) === value) return;
    const parsed: unknown = JSON.parse(value);
    if (!validPayload(document, parsed)) throw new Error('Sauvegarde invalide.');
    const meta = this.readMeta(document);
    // Mark pending first so a failed quota write cannot silently look synchronized.
    this.writeMeta(document, { ...meta, dirty: true });
    this.local.setItem(this.prefix + key, value);
    this.schedule();
  }
  removeItem(key: string) {
    const document = documentFor(key);
    if (!document) { this.local.removeItem(this.prefix + key); return; }
    if (this.getItem(key) === null) return;
    const meta = this.readMeta(document);
    this.writeMeta(document, { ...meta, dirty: true });
    this.local.removeItem(this.prefix + key);
    this.schedule();
  }
  clear() { for (const key of documents) this.removeItem(keys[key]); }
  private schedule() {
    if (this.disposed) return;
    this.onStatus('saving');
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), 700);
  }
  async initialize(): Promise<void> {
    const rows = await this.backend.read();
    if (this.disposed) return;
    this.validateRows(rows);
    for (const key of loadOrder) {
      const row = rows.find(item => item.document_key === key);
      const meta = this.readMeta(key);
      if (meta.dirty && meta.revision !== (row?.revision ?? null)) {
        if (!row) this.writeMeta(key, { revision: null, dirty: true });
        else if (!this.adoptRemote(key, meta, row)) this.combine(key, meta, row);
        continue;
      }
      if (!meta.dirty) {
        if (row?.payload == null) this.local.removeItem(this.prefix + keys[key]);
        else this.local.setItem(this.prefix + keys[key], JSON.stringify(row.payload));
        this.writeMeta(key, { revision: row?.revision ?? null, dirty: false, base: row ? stampsFor(key, row.payload) : undefined });
      }
    }
    if (documents.some(key => this.readMeta(key).dirty)) this.schedule();
    else this.onStatus('synced');
  }
  private validateRows(rows: RemoteRow[]) {
    if (!Array.isArray(rows) || new Set(rows.map(row => row.document_key)).size !== rows.length) throw new Error('Données distantes invalides.');
    for (const row of rows) if (!documents.includes(row.document_key) || !Number.isSafeInteger(row.revision) || row.revision < 1 || !validPayload(row.document_key, row.payload)) throw new Error('Les données distantes sont invalides ; aucune modification locale n’a été remplacée.');
  }
  hasRemoteOrPending() { return documents.some(key => { const meta = this.readMeta(key); return meta.revision !== null || meta.dirty; }); }
  async flush(): Promise<boolean> {
    clearTimeout(this.timer);
    if (this.disposed) return false;
    if (this.running) return this.running;
    this.running = this.flushDocuments().finally(() => { this.running = null; });
    return this.running;
  }
  private async flushDocuments(): Promise<boolean> {
    try {
      do {
      for (const key of documents) {
        while (!this.disposed && this.readMeta(key).dirty) {
          this.onStatus('saving');
          const meta = this.readMeta(key), raw = this.getItem(keys[key]);
          const payload = this.payloadFrom(key, raw);
          if (!validPayload(key, payload)) throw new Error('Sauvegarde locale invalide.');
          // Notée avant l’envoi : elle permet de reconnaître notre écriture si la réponse n’arrive jamais.
          const mark = fingerprint(payload);
          this.writeMeta(key, { ...meta, sent: [...(meta.sent ?? []).filter(item => item !== mark), mark].slice(-SENT_LIMIT) });
          const revision = meta.revision === null ? await this.backend.insert(key, payload) : await this.backend.update(key, payload, meta.revision);
          if (this.disposed) return false;
          if (revision === null) {
            const rows = await this.backend.read();
            if (this.disposed) return false;
            this.validateRows(rows);
            const row = rows.find(item => item.document_key === key), current = this.readMeta(key);
            // Rien n’a bougé en ligne et l’écriture est pourtant refusée : panne, nouvel essai plus tard.
            if ((row?.revision ?? null) === meta.revision) throw new Error('Écriture refusée.');
            if (!row) this.writeMeta(key, { revision: null, dirty: true });
            else if (row.revision !== current.revision && !this.adoptRemote(key, current, row)) { this.combine(key, current, row); this.onMerge(); }
            continue;
          }
          // A later local edit must remain pending while taking the new remote revision.
          this.writeMeta(key, { revision, dirty: this.getItem(keys[key]) !== raw, base: stampsFor(key, payload) });
        }
      }
      } while (!this.disposed && documents.some(key => this.readMeta(key).dirty));
      if (!this.disposed) this.onStatus('synced');
      return !this.disposed;
    } catch {
      if (!this.disposed) { this.onStatus('offline'); this.timer = setTimeout(() => void this.flush(), 10000); }
      return false;
    }
  }
  dispose() { this.disposed = true; clearTimeout(this.timer); window.removeEventListener('online', this.online); }
}
