import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, ChevronRight, Folder, FolderInput, FolderPlus, Library, LoaderCircle, Pencil, Plus, Trash2, Upload, X } from 'lucide-react';
import { MAX_NAME, catalogEntry, childFolders, destinations, entryFromGpx, folderPath, folderRoutes, isEmptyFolder, routeCount, type CatalogFolder, type CatalogRoute } from './catalog';
import * as backend from './catalogBackend';
import CatalogRouteView, { activityLabel, kilometres } from './CatalogRouteView';
import ConfirmDialog from './ConfirmDialog';
import { ActivityIcon } from './NewRouteModal';
import type { Activity } from './routing';
import type { SavedRoute, Snapshot } from './storage';

type Data = { folders: CatalogFolder[]; routes: CatalogRoute[] };
type Target = { kind: 'folder' | 'route'; id: string; name: string; parentId: string | null };
type Dialog = { type: 'new' } | { type: 'rename' | 'move' | 'delete'; target: Target } | { type: 'import'; files: File[] } | { type: 'mine' };

const MAX_FILES = 100, MAX_FILE_SIZE = 10 * 1024 * 1024;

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

function ImportForm({ files, folderName, onDone }: { files: File[]; folderName: string; onDone: (activity: Activity, report: (done: number) => void) => Promise<string[]> }) {
  const [activity, setActivity] = useState<Activity>('road');
  const [done, setDone] = useState<number | null>(null);
  const [failures, setFailures] = useState<string[] | null>(null);
  const running = done !== null && failures === null;
  const start = async () => { setDone(0); setFailures(await onDone(activity, setDone)); };
  if (failures) return <><p>{files.length - failures.length} parcours ajouté{files.length - failures.length > 1 ? 's' : ''}. {failures.length} fichier{failures.length > 1 ? 's' : ''} n’{failures.length > 1 ? 'ont' : 'a'} pas pu être importé{failures.length > 1 ? 's' : ''} :</p><ul className="catalog-files">{failures.map(f => <li key={f}>{f}</li>)}</ul></>;
  return <><p>{files.length} fichier{files.length > 1 ? 's' : ''} à ajouter dans « {folderName} ». Le tracé de chaque GPX est conservé tel quel.</p>
    <ul className="catalog-files">{files.map(file => <li key={`${file.name}-${file.size}`}>{file.name}</li>)}</ul>
    <label className="catalog-label" htmlFor="catalog-activity">Type de vélo</label><select id="catalog-activity" value={activity} disabled={running} onChange={e => setActivity(e.target.value as Activity)}><option value="road">Route</option><option value="gravel">Gravel</option><option value="mtb">VTT</option></select>
    <button type="button" className="catalog-primary" disabled={running} onClick={() => void start()}>{running ? <><LoaderCircle className="spin" size={16}/> Import {Math.min(done! + 1, files.length)}/{files.length}…</> : 'Importer'}</button></>;
}

function MineForm({ saved, busy, onSubmit }: { saved: SavedRoute[]; busy: boolean; onSubmit: (chosen: SavedRoute[]) => void }) {
  const [chosen, setChosen] = useState<string[]>([]);
  const ready = saved.filter(entry => catalogEntry(entry.snapshot, entry.snapshot.name));
  if (!ready.length) return <p>Aucun de vos parcours enregistrés n’a de tracé calculé à publier.</p>;
  return <><p>Une copie du tracé est publiée. Vos listes de points ne sont pas partagées.</p>
    <ul className="catalog-files catalog-choices">{ready.map(entry => <li key={entry.id}><label><input type="checkbox" checked={chosen.includes(entry.id)} onChange={e => setChosen(current => e.target.checked ? [...current, entry.id] : current.filter(id => id !== entry.id))}/> {entry.snapshot.name || 'Sans nom'}</label></li>)}</ul>
    <button type="button" className="catalog-primary" disabled={busy || !chosen.length} onClick={() => onSubmit(ready.filter(entry => chosen.includes(entry.id)))}>{chosen.length ? `Publier ${chosen.length} parcours` : 'Publier'}</button></>;
}

export default function CatalogScreen({ userId, saved, onHome, onCopy, onOpenCopy }: { userId: string; saved: SavedRoute[]; onHome: () => void; onCopy: (snapshot: Snapshot) => SavedRoute; onOpenCopy: (entry: SavedRoute) => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [admin, setAdmin] = useState(false);
  const [failed, setFailed] = useState(false);
  const [folderId, setFolderId] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  const load = async () => {
    try { setData(await backend.listCatalog()); setFailed(false); }
    catch { setFailed(true); }
  };
  useEffect(() => { void load(); void backend.isCatalogAdmin(userId).then(setAdmin).catch(() => undefined); }, [userId]);

  const folders = data?.folders ?? [], routes = data?.routes ?? [];
  const path = folderPath(folders, folderId);
  const current = path[path.length - 1] ?? null;
  const here = current?.id ?? null;
  const subfolders = childFolders(folders, here), items = folderRoutes(routes, here);
  const opened = routes.find(r => r.id === openId) ?? null;

  const show = (next: Dialog | null) => { setDialog(next); setError(''); setNotice(''); };
  const enter = (id: string | null) => { setFolderId(id); setOpenId(null); setNotice(''); setError(''); };
  /** Applique une modification, relit la bibliothèque et ferme la fenêtre ; en cas d’échec, la fenêtre reste ouverte. */
  const apply = async (action: () => Promise<void>, success: string) => {
    setBusy(true); setError('');
    try { await action(); await load(); setDialog(null); setNotice(success); }
    catch (e) { await load(); setError(sentence(e)); }
    finally { setBusy(false); }
  };
  const askDelete = (target: Target) => {
    if (target.kind === 'folder' && !isEmptyFolder(folders, routes, target.id)) { setNotice(''); setError(`Videz d’abord le dossier « ${target.name} » : déplacez ou supprimez ce qu’il contient.`); return; }
    show({ type: 'delete', target });
  };
  const chooseFiles = (list: FileList | null) => {
    const files = Array.from(list ?? []);
    if (!files.length) return;
    if (files.length > MAX_FILES) { setError(`Choisissez au plus ${MAX_FILES} fichiers à la fois.`); return; }
    show({ type: 'import', files: files.sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true })) });
  };
  const importFiles = async (files: File[], activity: Activity, report: (done: number) => void) => {
    const failures: string[] = [];
    setBusy(true);
    for (let i = 0; i < files.length; i++) {
      report(i);
      const file = files[i];
      try {
        if (file.size > MAX_FILE_SIZE) throw new Error('fichier de plus de 10 Mo');
        const entry = entryFromGpx(await file.text(), file.name, activity);
        await backend.publishRoute(here, entry);
      } catch (e) { failures.push(`${file.name} : ${e instanceof Error ? e.message : sentence(e)}`); }
    }
    await load();
    setBusy(false);
    if (!failures.length) { setDialog(null); setNotice(`${files.length} parcours ajouté${files.length > 1 ? 's' : ''}.`); }
    return failures;
  };
  const publishMine = (chosen: SavedRoute[]) => void apply(async () => {
    for (const entry of chosen) await backend.publishRoute(here, catalogEntry(entry.snapshot, entry.snapshot.name)!);
  }, `${chosen.length} parcours publié${chosen.length > 1 ? 's' : ''}.`);

  const tools = (target: Target) => admin && <span className="catalog-tools">
    <button type="button" className="icon-button" title="Renommer" aria-label={`Renommer ${target.name}`} onClick={() => show({ type: 'rename', target })}><Pencil size={15}/></button>
    <button type="button" className="icon-button" title="Déplacer" aria-label={`Déplacer ${target.name}`} onClick={() => show({ type: 'move', target })}><FolderInput size={16}/></button>
    <button type="button" className="icon-button catalog-trash" title="Supprimer" aria-label={`Supprimer ${target.name}`} onClick={() => askDelete(target)}><Trash2 size={15}/></button>
  </span>;

  if (opened) return <main className="home catalog" aria-label="Bibliothèque"><CatalogRouteView key={opened.id} item={opened} onBack={() => setOpenId(null)} onCopy={onCopy} onOpenCopy={onOpenCopy}/></main>;

  return <main className="home catalog" aria-label="Bibliothèque">
    <div className="home-inner">
      {current ? <button type="button" className="catalog-back" onClick={() => enter(current.parentId)}><ArrowLeft size={15}/> Dossier précédent</button>
        : <button type="button" className="catalog-back" onClick={onHome}><ArrowLeft size={15}/> Mes parcours</button>}
      <nav className="catalog-path" aria-label="Chemin du dossier"><button type="button" onClick={() => enter(null)}><Library size={14}/> Bibliothèque</button>{path.map(folder => <span key={folder.id}><ChevronRight size={13}/><button type="button" onClick={() => enter(folder.id)}>{folder.name}</button></span>)}</nav>
      <h1 className="catalog-title">{current ? current.name : 'Bibliothèque de parcours'}</h1>
      {!current && <p className="catalog-intro">Des parcours connus, classés par dossiers. Consultez-les, téléchargez le GPX ou copiez-les dans vos parcours.</p>}
      {admin && data && <div className="catalog-admin" role="group" aria-label="Gérer la bibliothèque">
        <button type="button" className="catalog-button" onClick={() => show({ type: 'new' })}><FolderPlus size={16}/> Nouveau dossier</button>
        <button type="button" className="catalog-button" onClick={() => fileInput.current?.click()}><Upload size={16}/> Importer des GPX</button>
        <button type="button" className="catalog-button" onClick={() => show({ type: 'mine' })}><Plus size={16}/> Ajouter un de mes parcours</button>
        <input ref={fileInput} type="file" multiple accept=".gpx,application/gpx+xml,application/xml,text/xml" hidden onChange={e => { chooseFiles(e.currentTarget.files); e.currentTarget.value = ''; }}/>
      </div>}
      {notice && <p className="catalog-notice" role="status">{notice}</p>}
      {error && !dialog && <p className="catalog-error" role="alert">{error}</p>}
      {failed ? <p className="home-empty" role="alert">La bibliothèque est indisponible pour le moment. <button type="button" className="catalog-button" onClick={() => void load()}>Réessayer</button></p>
        : !data ? <p className="home-empty" role="status"><LoaderCircle className="spin" size={17}/> Ouverture de la bibliothèque…</p>
        : !subfolders.length && !items.length ? <p className="home-empty">{current ? 'Ce dossier est vide pour le moment.' : 'La bibliothèque est vide pour le moment. Les premiers parcours arrivent bientôt.'}</p>
        : <>
          {subfolders.length > 0 && <ul className="home-grid catalog-grid" aria-label="Dossiers">{subfolders.map(folder => { const count = routeCount(folders, routes, folder.id), inside = childFolders(folders, folder.id).length; return <li key={folder.id} className={admin ? 'with-tools' : ''}>
            <button type="button" className="home-card catalog-folder" onClick={() => enter(folder.id)}><span className="home-card-top"><span className="catalog-folder-icon"><Folder size={20}/></span><ArrowRight size={16}/></span><strong>{folder.name}</strong><span className="home-card-meta">{inside > 0 && <span>{inside} dossier{inside > 1 ? 's' : ''}</span>}<span>{count} parcours</span></span></button>
            {tools({ kind: 'folder', id: folder.id, name: folder.name, parentId: folder.parentId })}
          </li>; })}</ul>}
          {items.length > 0 && <ul className="home-grid catalog-grid" aria-label="Parcours">{items.map(item => <li key={item.id} className={admin ? 'with-tools' : ''}>
            <button type="button" className="home-card" onClick={() => { setOpenId(item.id); setNotice(''); setError(''); window.scrollTo(0, 0); }}><span className="home-card-top"><span className="home-activity"><ActivityIcon activity={item.activity} size={15}/> {activityLabel(item.activity)}</span></span><strong>{item.name}</strong><span className="home-card-meta"><b>{kilometres(item.distance)} km</b>{item.ascent !== null && <span>▲ {item.ascent.toLocaleString('fr-FR')} m</span>}<span>{item.stages} étape{item.stages > 1 ? 's' : ''}</span></span></button>
            {tools({ kind: 'route', id: item.id, name: item.name, parentId: item.folderId })}
          </li>)}</ul>}
        </>}
    </div>
    {dialog?.type === 'new' && <Modal title="Nouveau dossier" onClose={() => show(null)}><NameForm initial="" action="Créer le dossier" busy={busy} onSubmit={name => void apply(() => backend.createFolder(name, here), `Dossier « ${name} » créé.`)}/>{error && <p className="catalog-error" role="alert">{error}</p>}</Modal>}
    {dialog?.type === 'rename' && <Modal title="Renommer" onClose={() => show(null)}><NameForm initial={dialog.target.name} action="Renommer" busy={busy} onSubmit={name => void apply(() => (dialog.target.kind === 'folder' ? backend.renameFolder : backend.renameRoute)(dialog.target.id, name), 'Nom modifié.')}/>{error && <p className="catalog-error" role="alert">{error}</p>}</Modal>}
    {dialog?.type === 'move' && <Modal title={`Déplacer « ${dialog.target.name} »`} onClose={() => show(null)}><MoveForm folders={folders} target={dialog.target} busy={busy} onSubmit={destination => void apply(() => (dialog.target.kind === 'folder' ? backend.moveFolder : backend.moveRoute)(dialog.target.id, destination), 'Déplacement effectué.')}/>{error && <p className="catalog-error" role="alert">{error}</p>}</Modal>}
    {dialog?.type === 'delete' && <ConfirmDialog title={`Supprimer « ${dialog.target.name} » ?`} message={dialog.target.kind === 'folder' ? 'Ce dossier vide sera retiré de la bibliothèque.' : 'Ce parcours sera retiré de la bibliothèque pour tout le monde. Les copies déjà faites par les utilisateurs sont conservées.'} onCancel={() => show(null)} onConfirm={() => { const { target } = dialog; setDialog(null); void apply(() => (target.kind === 'folder' ? backend.deleteFolder : backend.deleteRoute)(target.id), 'Suppression effectuée.'); }}/>}
    {dialog?.type === 'import' && <Modal title="Importer des GPX" onClose={() => { if (!busy) show(null); }}><ImportForm files={dialog.files} folderName={current?.name ?? 'Bibliothèque'} onDone={(activity, report) => importFiles(dialog.files, activity, report)}/></Modal>}
    {dialog?.type === 'mine' && <Modal title="Ajouter un de mes parcours" onClose={() => show(null)}><MineForm saved={saved} busy={busy} onSubmit={publishMine}/>{error && <p className="catalog-error" role="alert">{error}</p>}</Modal>}
  </main>;
}
