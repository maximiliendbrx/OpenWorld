import { useBrowserState } from './browserHistory';
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, ChevronRight, Folder, FolderInput, FolderPlus, Library, LoaderCircle, MapPin, Pencil, Plus, Route, Trash2, Upload, Users, X } from 'lucide-react';
import { MAX_NAME, catalogBranches, type CatalogSection, addableFolders, catalogEntry, childFolders, destinations, entriesFromFile, folderItems, folderPath, isEmptyFolder, itemCount, listEntry, type CatalogFolder, type CatalogList, type CatalogRoute } from './catalog';
import * as backend from './catalogBackend';
import CatalogListView from './CatalogListView';
import CatalogRouteView, { activityLabel, kilometres } from './CatalogRouteView';
import ConfirmDialog from './ConfirmDialog';
import type { Collection, LibraryPoint } from './library';
import { ActivityIcon } from './NewRouteModal';
import type { Activity } from './routing';
import type { SavedRoute, Snapshot } from './storage';

type Data = { folders: CatalogFolder[]; routes: CatalogRoute[]; lists: CatalogList[] };
type Kind = 'folder' | 'route' | 'list';
type Target = { kind: Kind; id: string; name: string; parentId: string | null };
type Dialog = { type: 'new' } | { type: 'rename' | 'move' | 'delete'; target: Target } | { type: 'import'; files: File[] } | { type: 'mine' } | { type: 'my-lists' } | { type: 'access' };
type Imported = { routes: number; lists: number; failures: string[] };

const MAX_FILES = 100;
const isKmz = (name: string) => /\.(kmz|kml)$/i.test(name);
const MAX_FILE_BYTES = 30 * 1024 * 1024;
const RENAME = { folder: backend.renameFolder, route: backend.renameRoute, list: backend.renameList };
const MOVE = { folder: backend.moveFolder, route: backend.moveRoute, list: backend.moveList };
const DELETE = { folder: backend.deleteFolder, route: backend.deleteRoute, list: backend.deleteList };
const DELETE_TEXT: Record<Kind, string> = {
  folder: 'Ce dossier vide sera retiré de la bibliothèque.',
  route: 'Ce parcours sera retiré de la bibliothèque pour tout le monde. Les copies déjà faites par les utilisateurs sont conservées.',
  list: 'Cette liste sera retirée de la bibliothèque pour tout le monde. Les copies déjà faites par les utilisateurs sont conservées.',
};

const listCount = (count: number) => `${count} liste${count > 1 ? 's' : ''} de points clés`;
/** « 2 parcours et 1 liste de points ajoutés. » */
function added(routes: number, lists: number): string {
  const parts = [routes ? `${routes} parcours` : '', lists ? listCount(lists) : ''].filter(Boolean);
  if (!parts.length) return 'Aucun élément ajouté.';
  const feminine = !routes;
  return `${parts.join(' et ')} ajouté${feminine ? 'e' : ''}${routes + lists > 1 ? 's' : ''}.`;
}

/** Traduit une erreur de la base en phrase lisible. */
function sentence(error: unknown): string {
  const info = error as { code?: string; message?: string } | null;
  if (info?.code === '23503') return 'Videz d’abord ce dossier, puis supprimez-le.';
  if (info?.message?.includes('catalog_cycle')) return 'Un dossier ne peut pas être rangé dans lui-même.';
  return 'Action impossible. Vérifiez votre connexion et réessayez.';
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return <div className="modal-backdrop" onClick={onClose}><div className="help-modal catalog-dialog" role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === 'Escape') onClose(); }}>
    <button type="button" className="modal-close icon-button" aria-label="Fermer" onClick={onClose}><X size={18}/></button>
    <h2>{title}</h2>{children}
  </div></div>;
}

function NameForm({ initial, action, busy, onSubmit }: { initial: string; action: string; busy: boolean; onSubmit: (name: string) => void }) {
  const [name, setName] = useState(initial);
  const submit = (event: FormEvent) => { event.preventDefault(); if (name.trim()) onSubmit(name.trim()); };
  return <form onSubmit={submit}><label className="catalog-label" htmlFor="catalog-name">Nom</label><input id="catalog-name" autoFocus maxLength={MAX_NAME} value={name} onChange={e => setName(e.target.value)}/><button type="submit" className="catalog-primary" disabled={busy || !name.trim()}>{action}</button></form>;
}

function MoveForm({ folders, target, busy, onSubmit }: { folders: CatalogFolder[]; target: Target; busy: boolean; onSubmit: (parentId: string | null) => void }) {
  const [choice, setChoice] = useState(target.parentId ?? '');
  const list = destinations(folders, target.kind === 'folder' ? target.id : undefined);
  return <form onSubmit={e => { e.preventDefault(); onSubmit(choice || null); }}><label className="catalog-label" htmlFor="catalog-destination">Ranger dans</label><select id="catalog-destination" autoFocus value={choice} onChange={e => setChoice(e.target.value)}>{list.map(d => <option key={d.id ?? ''} value={d.id ?? ''}>{'   '.repeat(d.depth)}{d.label}</option>)}</select><button type="submit" className="catalog-primary" disabled={busy || choice === (target.parentId ?? '')}>Déplacer</button></form>;
}

function ImportForm({ files, folderName, section, onDone }: { section: CatalogSection; files: File[]; folderName: string; onDone: (activity: Activity, report: (done: number) => void) => Promise<Imported> }) {
  const [activity, setActivity] = useState<Activity>('road');
  const [done, setDone] = useState<number | null>(null);
  const [result, setResult] = useState<Imported | null>(null);
  const running = done !== null && result === null;
  const start = async () => { setDone(0); setResult(await onDone(activity, setDone)); };
  if (result) { const failed = result.failures.length; return <><p>{added(result.routes, result.lists)} {failed} fichier{failed > 1 ? 's' : ''} n’{failed > 1 ? 'ont' : 'a'} pas pu être importé{failed > 1 ? 's' : ''} en entier :</p><ul className="catalog-files">{result.failures.map(f => <li key={f}>{f}</li>)}</ul></>; }
  return <><p>{files.length} fichier{files.length > 1 ? 's' : ''} à ajouter dans « {folderName} ». {section === 'kmz' ? 'Seuls les repères, leurs noms et leurs notes seront publiés. Les tracés sont ignorés.' : section === 'routes' ? 'Seuls les tracés seront publiés.' : 'Les tracés sont conservés tels quels.'}{section === 'all' && files.some(file => isKmz(file.name)) && ' Dans un KMZ, les repères deviennent une liste de points clés et les lignes un parcours.'}</p>
    <ul className="catalog-files">{files.map(file => <li key={`${file.name}-${file.size}`}>{file.name}</li>)}</ul>
    {section !== 'kmz' && <><label className="catalog-label" htmlFor="catalog-activity">Type de vélo (pour les tracés)</label><select id="catalog-activity" value={activity} disabled={running} onChange={e => setActivity(e.target.value as Activity)}><option value="road">Route</option><option value="gravel">Gravel</option><option value="mtb">VTT</option></select></>}
    <button type="button" className="catalog-primary" disabled={running} onClick={() => void start()}>{running ? <><LoaderCircle className="spin" size={16}/> Import {Math.min(done! + 1, files.length)}/{files.length}…</> : 'Importer'}</button></>;
}

/** Qui peut ajouter dans ce dossier : les personnes autorisées ici et, en lecture seule, celles qui le sont par un dossier parent. */
function AccessForm({ path }: { path: CatalogFolder[] }) {
  const folder = path[path.length - 1];
  const [people, setPeople] = useState<Record<string, backend.Contributor[]> | null>(null);
  const [failed, setFailed] = useState(false);
  const [address, setAddress] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const load = async () => {
    try { const lists = await Promise.all(path.map(item => backend.listContributors(item.id))); setPeople(Object.fromEntries(path.map((item, i) => [item.id, lists[i]]))); setFailed(false); }
    catch { setFailed(true); }
  };
  useEffect(() => { void load(); }, [folder.id]);
  const run = async (action: () => Promise<string>) => {
    setBusy(true); setMessage(''); setError('');
    try { setMessage(await action()); await load(); }
    catch { setError('Action impossible. Vérifiez votre connexion et réessayez.'); }
    finally { setBusy(false); }
  };
  const add = (event: FormEvent) => {
    event.preventDefault();
    const value = address.trim();
    if (!value) return;
    void run(async () => {
      if (await backend.addContributor(folder.id, value) === 'not_found') { setError('Aucun compte confirmé n’utilise cette adresse. La personne doit d’abord créer son compte HorizonsGPX avec cette adresse.'); return ''; }
      setAddress('');
      return `${value} peut maintenant ajouter dans ce dossier.`;
    });
  };
  const own = people?.[folder.id] ?? [];
  const inherited = path.slice(0, -1).filter(item => people?.[item.id]?.length);
  return <>
    <p>Ces personnes peuvent ajouter des parcours et des listes de points clés dans ce dossier et ses sous-dossiers, et retirer ce qu’elles ont ajouté. Elles ne peuvent ni créer de dossier ni modifier le reste.</p>
    {failed ? <p className="catalog-error" role="alert">Impossible de lire la liste. Le script des contributeurs a-t-il été exécuté dans Supabase ? <button type="button" className="catalog-button" onClick={() => void load()}>Réessayer</button></p>
      : !people ? <p role="status"><LoaderCircle className="spin" size={16}/> Chargement…</p>
      : <>
        {own.length ? <ul className="catalog-people" aria-label="Personnes autorisées dans ce dossier">{own.map(person => <li key={person.userId}><span>{person.email}</span><button type="button" className="catalog-button" disabled={busy} aria-label={`Retirer ${person.email}`} onClick={() => void run(async () => { await backend.removeContributor(folder.id, person.userId); return `${person.email} ne peut plus ajouter ici.`; })}>Retirer</button></li>)}</ul>
          : <p className="catalog-hint">Personne n’est autorisé dans ce dossier pour le moment.</p>}
        {inherited.map(item => <p key={item.id} className="catalog-hint">Aussi autorisés par « {item.name} » : {people[item.id].map(person => person.email).join(', ')}. Pour les retirer, ouvrez ce dossier.</p>)}
      </>}
    <form onSubmit={add}><label className="catalog-label" htmlFor="catalog-contributor">Adresse e-mail de la personne</label><input id="catalog-contributor" type="email" autoComplete="off" value={address} onChange={e => setAddress(e.target.value)}/><button type="submit" className="catalog-primary" disabled={busy || failed || !address.trim()}>Autoriser à ajouter</button></form>
    {message && <p className="catalog-notice" role="status">{message}</p>}
    {error && <p className="catalog-error" role="alert">{error}</p>}
  </>;
}

function MineForm({ choices, empty, intro, unit, busy, onSubmit }: { choices: { id: string; name: string }[]; empty: string; intro: string; unit: (count: number) => string; busy: boolean; onSubmit: (ids: string[]) => void }) {
  const [chosen, setChosen] = useState<string[]>([]);
  if (!choices.length) return <p>{empty}</p>;
  return <><p>{intro}</p>
    <ul className="catalog-files catalog-choices">{choices.map(choice => <li key={choice.id}><label><input type="checkbox" checked={chosen.includes(choice.id)} onChange={e => setChosen(current => e.target.checked ? [...current, choice.id] : current.filter(id => id !== choice.id))}/> {choice.name || 'Sans nom'}</label></li>)}</ul>
    <button type="button" className="catalog-primary" disabled={busy || !chosen.length} onClick={() => onSubmit(chosen)}>{chosen.length ? `Publier ${unit(chosen.length)}` : 'Publier'}</button></>;
}

export default function CatalogScreen({ userId, saved, library, onHome, onEditRoute, onEditList }: { userId: string; saved: SavedRoute[]; library: Collection[]; onHome: () => void; onEditRoute: (snapshot: Snapshot) => void; onEditList: (name: string, points: LibraryPoint[]) => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [admin, setAdmin] = useState(false);
  const [granted, setGranted] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);
  const [section, setSection] = useBrowserState<CatalogSection>('catalog.section', 'all');
  const importTitle = section === 'kmz' ? 'Importer des points clés (KMZ)' : 'Importer un parcours (GPX) ou des points clés (KMZ)';
  const [catalogLocation, setCatalogLocation] = useBrowserState<{ folderId: string | null; openId: string | null }>('catalog.location', { folderId: null, openId: null });
  const { folderId, openId } = catalogLocation;
  const setOpenId = (id: string | null) => setCatalogLocation(previous => ({ ...previous, openId: id }));
  type HistoryDialog = Exclude<Dialog, { type: 'import' }> | { type: 'import' } | null;
  const filesInMemory = useRef<File[]>([]);
  const [dialogState, setDialogState] = useBrowserState<HistoryDialog>('catalog.dialog', null);
  const dialog: Dialog | null = dialogState?.type === 'import' ? (filesInMemory.current.length ? { type: 'import', files: filesInMemory.current } : null) : dialogState;
  const setDialog = (next: Dialog | null) => {
    if (next?.type === 'import') filesInMemory.current = next.files;
    setDialogState(next?.type === 'import' ? { type: 'import' } : next);
  };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  const load = async () => {
    try { setData(await backend.listCatalog()); setFailed(false); }
    catch { setFailed(true); }
  };
  useEffect(() => { void load(); void backend.isCatalogAdmin(userId).then(setAdmin).catch(() => undefined); void backend.contributorFolders(userId).then(setGranted).catch(() => undefined); }, [userId]);

  const folders = data?.folders ?? [], routes = data?.routes ?? [], lists = data?.lists ?? [];
  const addable = useMemo(() => addableFolders(folders, granted), [folders, granted]);
  const path = folderPath(folders, folderId);
  const current = path[path.length - 1] ?? null;
  const here = current?.id ?? null;
  const canAdd = admin || (here !== null && addable.has(here));
  const visibleRoutes = section === 'kmz' ? [] : routes;
  const visibleLists = section === 'routes' ? [] : lists;
  // Les dossiers sont partagés. Les responsables doivent pouvoir remplir un dossier vide.
  const branches = section === 'all' || admin ? folders
    : catalogBranches(folders, [...visibleRoutes, ...visibleLists], addable);
  const subfolders = childFolders(branches, here);
  const items = folderItems(visibleRoutes, here);
  const listItems = folderItems(visibleLists, here);
  const opened = routes.find(r => r.id === openId) ?? null, openedList = lists.find(l => l.id === openId) ?? null;

  const show = (next: Dialog | null) => { setDialog(next); setError(''); setNotice(''); };
  const enter = (id: string | null) => { setCatalogLocation({ folderId: id, openId: null }); setNotice(''); setError(''); };
  /** Applique une modification, relit la bibliothèque et ferme la fenêtre ; en cas d’échec, la fenêtre reste ouverte. */
  const apply = async (action: () => Promise<void>, success: string) => {
    setBusy(true); setError('');
    try { await action(); await load(); setDialog(null); setNotice(success); }
    catch (e) { await load(); setError(sentence(e)); }
    finally { setBusy(false); }
  };
  const askDelete = (target: Target) => {
    if (target.kind === 'folder' && !isEmptyFolder(folders, [...routes, ...lists], target.id)) { setNotice(''); setError(`Videz d’abord le dossier « ${target.name} » : déplacez ou supprimez ce qu’il contient.`); return; }
    show({ type: 'delete', target });
  };
  const chooseFiles = (list: FileList | null) => {
    const files = Array.from(list ?? []);
    if (!files.length) return;
    if (files.length > MAX_FILES) { setError(`Choisissez au plus ${MAX_FILES} fichiers à la fois.`); return; }
    show({ type: 'import', files: files.sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true })) });
  };
  const importFiles = async (files: File[], activity: Activity, report: (done: number) => void): Promise<Imported> => {
    const result: Imported = { routes: 0, lists: 0, failures: [] };
    setBusy(true);
    for (let i = 0; i < files.length; i++) {
      report(i);
      const file = files[i];
      try {
        if (file.size > MAX_FILE_BYTES) throw new Error(`fichier de plus de ${MAX_FILE_BYTES / 1024 / 1024} Mo`);
        const { route, list } = entriesFromFile(new Uint8Array(await file.arrayBuffer()), file.name, activity, undefined, section);
        if (route) { await backend.publishRoute(here, route); result.routes++; }
        if (list) { await backend.publishList(here, list); result.lists++; }
      } catch (e) { result.failures.push(`${file.name} : ${e instanceof Error ? e.message : sentence(e)}`); }
    }
    await load();
    setBusy(false);
    if (!result.failures.length) { setDialog(null); setNotice(added(result.routes, result.lists)); }
    return result;
  };
  const myRoutes = saved.filter(entry => catalogEntry(entry.snapshot, entry.snapshot.name));
  const myLists = library.filter(c => listEntry(c.points, c.name));
  const publishRoutes = (ids: string[]) => void apply(async () => {
    for (const entry of myRoutes.filter(e => ids.includes(e.id))) await backend.publishRoute(here, catalogEntry(entry.snapshot, entry.snapshot.name)!);
  }, `${ids.length} parcours publié${ids.length > 1 ? 's' : ''}.`);
  const publishLists = (ids: string[]) => void apply(async () => {
    for (const list of myLists.filter(c => ids.includes(c.id))) await backend.publishList(here, listEntry(list.points, list.name)!);
  }, `${listCount(ids.length)} publiée${ids.length > 1 ? 's' : ''}.`);
  const open = (id: string) => { setOpenId(id); setNotice(''); setError(''); window.scrollTo(0, 0); };

  /** Les administrateurs gèrent tout ; une personne autorisée renomme ou retire ce qu’elle a elle-même ajouté, là où elle y est autorisée. */
  const editable = (target: Target, author: string | null | undefined) => admin || (target.kind !== 'folder' && author === userId && target.parentId !== null && addable.has(target.parentId));
  const tools = (target: Target, author?: string | null) => editable(target, author) && <span className="catalog-tools">
    <button type="button" className="icon-button" title="Renommer" aria-label={`Renommer ${target.name}`} onClick={() => show({ type: 'rename', target })}><Pencil size={15}/></button>
    {admin && <button type="button" className="icon-button" title="Déplacer" aria-label={`Déplacer ${target.name}`} onClick={() => show({ type: 'move', target })}><FolderInput size={16}/></button>}
    <button type="button" className="icon-button catalog-trash" title="Supprimer" aria-label={`Supprimer ${target.name}`} onClick={() => askDelete(target)}><Trash2 size={15}/></button>
  </span>;

  if (opened) return <main className="home catalog" aria-label="Bibliothèque publique"><CatalogRouteView key={opened.id} item={opened} onBack={() => setOpenId(null)} onEdit={onEditRoute}/></main>;
  if (openedList) return <main className="home catalog" aria-label="Bibliothèque publique"><CatalogListView key={openedList.id} item={openedList} onBack={() => setOpenId(null)} onEdit={onEditList}/></main>;

  return <main className="home catalog" aria-label="Bibliothèque publique">
    <div className="home-inner">
      {current ? <button type="button" className="catalog-back" onClick={() => enter(current.parentId)}><ArrowLeft size={15}/> Dossier précédent</button>
        : <button type="button" className="catalog-back" onClick={onHome}><ArrowLeft size={15}/> Mes parcours</button>}
      <nav className="catalog-path" aria-label="Chemin du dossier"><button type="button" onClick={() => enter(null)}><Library size={14}/> Bibliothèque publique</button>{path.map(folder => <span key={folder.id}><ChevronRight size={13}/><button type="button" onClick={() => enter(folder.id)}>{folder.name}</button></span>)}</nav>
      <h1 className="catalog-title">{current ? current.name : 'Bibliothèque publique'}</h1>
      {!current && <p className="catalog-intro">Des parcours et des points clés classés par dossiers. Téléchargez-les, ou modifiez-en une copie : l’original reste intact.</p>}
      <div className="catalog-sections" role="group" aria-label="Contenu de la bibliothèque">
        {([['all', 'Tout', Library], ['routes', 'Parcours', Route], ['kmz', 'Points clés', MapPin]] as const).map(([key, title, Icon]) =>
          <button type="button" key={key} aria-pressed={section === key} onClick={() => {
            setSection(key);
            setNotice('');
            setError('');
          }}><Icon size={16} aria-hidden="true"/>{title}</button>
        )}
      </div>
      {section === 'kmz' && <p className="catalog-hint">Explorez les points clés sur la carte ou enregistrez une copie dans « Mes points clés ». Pour importer des points clés, utilisez un fichier au format KMZ.</p>}
      {canAdd && data && <div className="catalog-admin" role="group" aria-label={admin ? 'Gérer la bibliothèque' : 'Ajouter dans ce dossier'}>
        {!admin && <p className="catalog-hint">Vous pouvez ajouter ici des parcours et des listes de points clés, et retirer ce que vous avez ajouté.</p>}
        {admin && <button type="button" className="catalog-button" onClick={() => show({ type: 'new' })}><FolderPlus size={16}/> Nouveau dossier</button>}
        {admin && current && <button type="button" className="catalog-button" onClick={() => show({ type: 'access' })}><Users size={16}/> Qui peut ajouter</button>}
        <button type="button" className="catalog-button" onClick={() => fileInput.current?.click()}><Upload size={16}/> {importTitle}</button>
        {section !== 'kmz' && <button type="button" className="catalog-button" onClick={() => show({ type: 'mine' })}><Plus size={16}/> Ajouter un de mes parcours</button>}
        {section !== 'routes' && <button type="button" className="catalog-button" onClick={() => show({ type: 'my-lists' })}><MapPin size={16}/> Ajouter depuis « Mes points clés »</button>}
        <input ref={fileInput} type="file" multiple accept={section === 'kmz' ? ".kmz,.kml" : ".gpx,.kmz,.kml,application/gpx+xml,application/vnd.google-earth.kmz,application/vnd.google-earth.kml+xml,application/xml,text/xml"} hidden onChange={e => { chooseFiles(e.currentTarget.files); e.currentTarget.value = ''; }}/>
      </div>}
      {admin && section !== 'all' && <p className="catalog-hint">Les dossiers et leurs autorisations sont communs aux parcours et aux points clés.</p>}
      {notice && <p className="catalog-notice" role="status">{notice}</p>}
      {error && !dialog && <p className="catalog-error" role="alert">{error}</p>}
      {failed ? <p className="home-empty" role="alert">La bibliothèque est indisponible pour le moment. <button type="button" className="catalog-button" onClick={() => void load()}>Réessayer</button></p>
        : !data ? <p className="home-empty" role="status"><LoaderCircle className="spin" size={17}/> Ouverture de la bibliothèque…</p>
        : !subfolders.length && !items.length && !listItems.length ? <p className="home-empty">{section === 'kmz' ? 'Aucune liste de points clés publiée ici pour le moment.' : section === 'routes' ? 'Aucun parcours publié ici pour le moment.' : current ? 'Ce dossier est vide pour le moment.' : 'La bibliothèque est vide pour le moment. Les premiers parcours arrivent bientôt.'}</p>
        : <>
          {subfolders.length > 0 && <ul className="home-grid catalog-grid" aria-label="Dossiers">{subfolders.map(folder => { const count = itemCount(branches, visibleRoutes, folder.id), listed = itemCount(branches, visibleLists, folder.id), inside = childFolders(branches, folder.id).length; return <li key={folder.id} className={admin ? 'with-tools' : ''}>
            <button type="button" className="home-card catalog-folder" onClick={() => enter(folder.id)}><span className="home-card-top"><span className="catalog-folder-icon"><Folder size={20}/></span><ArrowRight size={16}/></span><strong>{folder.name}</strong><span className="home-card-meta">{inside > 0 && <span>{inside} dossier{inside > 1 ? 's' : ''}</span>}{section !== 'kmz' && (count > 0 || !listed) && <span>{count} parcours</span>}{(section === 'kmz' || listed > 0) && <span>{listCount(listed)}</span>}</span></button>
            {tools({ kind: 'folder', id: folder.id, name: folder.name, parentId: folder.parentId })}
          </li>; })}</ul>}
          {items.length > 0 && <ul className="home-grid catalog-grid" aria-label="Parcours">{items.map(item => <li key={item.id} className={editable({ kind: 'route', id: item.id, name: item.name, parentId: item.folderId }, item.createdBy) ? 'with-tools' : ''}>
            <button type="button" className="home-card" onClick={() => open(item.id)}><span className="home-card-top"><span className="home-activity"><ActivityIcon activity={item.activity} size={15}/> {activityLabel(item.activity)}</span></span><strong>{item.name}</strong><span className="home-card-meta"><b>{kilometres(item.distance)} km</b>{item.ascent !== null && <span>▲ {item.ascent.toLocaleString('fr-FR')} m</span>}<span>{item.stages} étape{item.stages > 1 ? 's' : ''}</span></span></button>
            {tools({ kind: 'route', id: item.id, name: item.name, parentId: item.folderId }, item.createdBy)}
          </li>)}</ul>}
          {listItems.length > 0 && <ul className="home-grid catalog-grid" aria-label="Listes de points">{listItems.map(item => <li key={item.id} className={editable({ kind: 'list', id: item.id, name: item.name, parentId: item.folderId }, item.createdBy) ? 'with-tools' : ''}>
            <button type="button" className="home-card catalog-folder" onClick={() => open(item.id)}><span className="home-card-top"><span className="home-activity"><MapPin size={15}/> Points clés</span></span><strong>{item.name}</strong><span className="home-card-meta"><span className="home-emojis">{item.icons}</span><span>{item.count} point{item.count > 1 ? 's' : ''}</span></span></button>
            {tools({ kind: 'list', id: item.id, name: item.name, parentId: item.folderId }, item.createdBy)}
          </li>)}</ul>}
        </>}
    </div>
    {dialog?.type === 'new' && <Modal title="Nouveau dossier" onClose={() => show(null)}><NameForm initial="" action="Créer le dossier" busy={busy} onSubmit={name => void apply(() => backend.createFolder(name, here), `Dossier « ${name} » créé.`)}/>{error && <p className="catalog-error" role="alert">{error}</p>}</Modal>}
    {dialog?.type === 'rename' && <Modal title="Renommer" onClose={() => show(null)}><NameForm initial={dialog.target.name} action="Renommer" busy={busy} onSubmit={name => void apply(() => RENAME[dialog.target.kind](dialog.target.id, name), 'Nom modifié.')}/>{error && <p className="catalog-error" role="alert">{error}</p>}</Modal>}
    {dialog?.type === 'move' && <Modal title={`Déplacer « ${dialog.target.name} »`} onClose={() => show(null)}><MoveForm folders={folders} target={dialog.target} busy={busy} onSubmit={destination => void apply(() => MOVE[dialog.target.kind](dialog.target.id, destination), 'Déplacement effectué.')}/>{error && <p className="catalog-error" role="alert">{error}</p>}</Modal>}
    {dialog?.type === 'delete' && <ConfirmDialog title={`Supprimer « ${dialog.target.name} » ?`} message={DELETE_TEXT[dialog.target.kind]} onCancel={() => show(null)} onConfirm={() => { const { target } = dialog; setDialog(null); void apply(() => DELETE[target.kind](target.id), 'Suppression effectuée.'); }}/>}
    {dialog?.type === 'import' && <Modal title={importTitle} onClose={() => { if (!busy) show(null); }}><ImportForm section={section} files={dialog.files} folderName={current?.name ?? 'Bibliothèque publique'} onDone={(activity, report) => importFiles(dialog.files, activity, report)}/></Modal>}
    {dialog?.type === 'access' && current && <Modal title={`Qui peut ajouter dans « ${current.name} »`} onClose={() => show(null)}><AccessForm path={path}/></Modal>}
    {dialog?.type === 'mine' && <Modal title="Ajouter un de mes parcours" onClose={() => show(null)}><MineForm choices={myRoutes.map(e => ({ id: e.id, name: e.snapshot.name }))} empty="Aucun de vos parcours enregistrés n’a de tracé calculé à publier." intro="Une copie du tracé est publiée. Vos listes de points clés ne sont pas partagées." unit={count => `${count} parcours`} busy={busy} onSubmit={publishRoutes}/>{error && <p className="catalog-error" role="alert">{error}</p>}</Modal>}
    {dialog?.type === 'my-lists' && <Modal title="Ajouter depuis « Mes points clés »" onClose={() => show(null)}><MineForm choices={myLists} empty="Vous n’avez aucune liste contenant des points dans « Mes points clés »." intro="Une copie de la liste, avec les noms et les notes de ses points, devient visible par tous les comptes." unit={listCount} busy={busy} onSubmit={publishLists}/>{error && <p className="catalog-error" role="alert">{error}</p>}</Modal>}
  </main>;
}
