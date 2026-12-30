import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { Folder, FolderInput, FolderOpen, FolderPlus, MapPin, Plus, Trash2, ArrowRight, Pencil, Star, ChevronRight, X } from 'lucide-react';
import type { Collection } from './library';
import { ActivityIcon } from './NewRouteModal';
import type { SavedRoute } from './storage';
import type { Activity } from './routing';
import { FREE_SAVED_LIMIT, SUBSCRIPTIONS_ENABLED, type Plan } from './plan';
import { useBrowserState } from './browserHistory';
import { folderPath, itemFolder, type FolderArea, type FolderRecord } from './folders';

export type DraftInfo = { name: string; activity: Activity; points: number };
const label = (activity: Activity) => activity === 'road' ? 'Route' : activity === 'gravel' ? 'Gravel' : 'VTT';
function stats(entry: SavedRoute) {
  const route = entry.snapshot.cached?.route;
  const km = route && route.distance > 0 ? (route.distance / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) : null;
  const ascents = route?.legAscents;
  const up = ascents && ascents.length && ascents.every(value => value !== null) ? Math.round((ascents as number[]).reduce((sum, value) => sum + value, 0)) : null;
  return { km, up };
}
const TOUCH_HOLD_MS = 350;
type Drag = { pointerId: number; area: FolderArea; id: string; name: string; x: number; y: number; active: boolean; startX: number; startY: number; offsetX: number; offsetY: number; width: number; height: number; returning?: boolean };
type Props = { firstName: string; routes: SavedRoute[]; draft: DraftInfo | null; plan: Plan; onNew: () => void; onOpen: (entry: SavedRoute) => void; onResume: () => void; onDelete: (entry: SavedRoute) => void; onFavorite: (entry: SavedRoute) => void; library: Collection[]; onOpenList: (id: string | null) => void; folders: FolderRecord[]; onCreateFolder: (area: FolderArea, parentId: string | null, name: string) => void; onDeleteFolder: (id: string) => void; onMove: (area: FolderArea, id: string, parentId: string | null) => boolean };
export default function HomeScreen({ firstName, routes, draft, plan, onNew, onOpen, onResume, onDelete, onFavorite, library, onOpenList, folders, onCreateFolder, onDeleteFolder, onMove }: Props) {
  const [routeFolder, setRouteFolder] = useBrowserState<string | null>('home.routeFolder', null), [kmzFolder, setKmzFolder] = useBrowserState<string | null>('home.kmzFolder', null);
  const [moving, setMoving] = useBrowserState<{ area: FolderArea; id: string; name: string } | null>('home.moving', null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragging = useRef<Drag | null>(null);
  const returnTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const home = useRef<HTMLElement>(null);
  const cancelHold = () => {
    if (holdTimer.current !== null) clearTimeout(holdTimer.current);
    holdTimer.current = null;
  };
  useEffect(() => {
    const element = home.current;
    // Le navigateur choisit touch-action dès le premier contact. Ne bloquer
    // le défilement qu’une fois la fiche soulevée par un appui long.
    const preventDragScroll = (event: TouchEvent) => {
      if (dragging.current?.active && event.cancelable) event.preventDefault();
    };
    element?.addEventListener('touchmove', preventDragScroll, { passive: false });
    return () => {
      element?.removeEventListener('touchmove', preventDragScroll);
      cancelHold();
      if (returnTimer.current) clearTimeout(returnTimer.current);
    };
  }, []);
  const suppressClick = useRef(false);
  const [target, setTarget] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [folderDialog, setFolderDialog] = useBrowserState<FolderArea | null>('home.folderDialog', null), [folderName, setFolderName] = useState('');
  const current = (area: FolderArea) => { const id = area === 'routes' ? routeFolder : kmzFolder; return id && folders.some(f => f.type === 'folder' && f.area === area && f.id === id) ? id : null; };
  const enter = (area: FolderArea, id: string | null) => area === 'routes' ? setRouteFolder(id) : setKmzFolder(id);
  const keyFor = (area: FolderArea, id: string | null) => `${area}:${id ?? 'root'}`;
  const finishMove = (area: FolderArea, id: string, name: string, parentId: string | null) => { if (!onMove(area, id, parentId)) return; setMoving(null); setAnnouncement(`« ${name} » a été déplacé.`); };
  const start = (event: PointerEvent<HTMLButtonElement>, area: FolderArea, id: string, name: string) => {
    if (event.button !== 0 || !event.isPrimary || dragging.current) return;
    if (returnTimer.current) { clearTimeout(returnTimer.current); returnTimer.current = null; setDrag(null); }
    const rect = event.currentTarget.getBoundingClientRect();
    event.currentTarget.setPointerCapture(event.pointerId);
    suppressClick.current = false;
    dragging.current = { pointerId: event.pointerId, area, id, name, x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, offsetX: event.clientX - rect.left, offsetY: event.clientY - rect.top, width: rect.width, height: rect.height, active: false };
    if (event.pointerType === 'touch') {
      holdTimer.current = setTimeout(() => {
        holdTimer.current = null;
        const d = dragging.current;
        if (!d) return;
        dragging.current = { ...d, active: true };
        setDrag(dragging.current);
      }, TOUCH_HOLD_MS);
    }
  };
  const move = (event: PointerEvent<HTMLButtonElement>) => {
    const d = dragging.current;
    if (!d || d.pointerId !== event.pointerId) return;
    const distance = Math.hypot(event.clientX - d.startX, event.clientY - d.startY);
    if (holdTimer.current !== null) {
      if (distance > 8) {
        cancelHold();
        dragging.current = null;
        suppressClick.current = true;
      }
      return;
    }
    const active = d.active || distance > 7;
    const next = { ...d, active, x: event.clientX, y: event.clientY }; dragging.current = next;
    if (active) { setDrag(next); const el = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-drop-folder]'); setTarget(el?.dataset.dropArea === d.area ? el.dataset.dropFolder ?? null : null); }
  };
  const end = (event: PointerEvent<HTMLButtonElement>, cancelled = false) => {
    const d = dragging.current;
    if (!d || d.pointerId !== event.pointerId) return;
    cancelHold();
    dragging.current = null;
    setTarget(null);
    if (!d.active) { setDrag(null); return; }
    suppressClick.current = true;
    const el = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-drop-folder]');
    if (!cancelled && el?.dataset.dropArea === d.area && el.dataset.dropFolder !== undefined) { setDrag(null); finishMove(d.area, d.id, d.name, el.dataset.dropFolder === 'root' ? null : el.dataset.dropFolder); }
    else { setDrag({ ...d, x: d.startX, y: d.startY, returning: true }); returnTimer.current = setTimeout(() => { setDrag(null); returnTimer.current = null; }, 250); }
  };
  const moveButton = (area: FolderArea, id: string, name: string) => <button type="button" className="personal-keyboard-move" onClick={() => setMoving({ area, id, name })}>Déplacer {name}</button>;
  const routeCard = (entry: SavedRoute) => { const { km, up } = stats(entry); const name = entry.snapshot.name || 'Sans nom'; return <li key={entry.id} className={drag?.id === entry.id && drag.area === 'routes' ? 'personal-source-dragging' : ''}>
    <button className="home-card personal-draggable-card" onPointerDown={e => start(e, 'routes', entry.id, name)} onContextMenu={e => { if (dragging.current?.active) e.preventDefault(); }} onPointerMove={move} onPointerUp={e => end(e)} onPointerCancel={e => end(e, true)} onClick={() => { if (suppressClick.current) { suppressClick.current = false; return; } onOpen(entry); }}><span className="home-card-top"><span className="home-activity"><ActivityIcon activity={entry.snapshot.activity} size={15}/> {label(entry.snapshot.activity)}</span></span><strong>{name}</strong><span className="home-card-meta">{km && <b>{km} km</b>}{up !== null && <span>▲ {up.toLocaleString('fr-FR')} m</span>}<span>{entry.snapshot.boundaries.length + 1} étape{entry.snapshot.boundaries.length ? 's' : ''}</span></span><small>Modifié le {new Date(entry.updatedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}</small></button>
    <button className="home-delete icon-button" aria-label={`Supprimer ${name}`} onClick={() => onDelete(entry)}><Trash2 size={16}/></button><button className="home-star icon-button" aria-pressed={!!entry.favorite} aria-label={entry.favorite ? `Retirer ${name} des favoris` : `Ajouter ${name} aux favoris`} onClick={() => onFavorite(entry)}><Star size={18} fill={entry.favorite ? 'currentColor' : 'none'}/></button>{moveButton('routes', entry.id, name)}
  </li>; };
  const dropProps = (area: FolderArea, id: string | null) => ({ 'data-drop-folder': id ?? 'root', 'data-drop-area': area, className: target === keyFor(area, id) || (target === (id ?? 'root') && drag?.area === area) ? 'personal-drop-target' : '' });
  const section = (area: FolderArea) => {
    const id = current(area), path = folderPath(folders, area, id), children = folders.filter(f => f.area === area && f.type === 'folder' && f.parentId === id);
    const items = area === 'routes' ? routes.filter(r => itemFolder(folders, area, r.id) === id).map(routeCard) : library.filter(c => itemFolder(folders, area, c.id) === id).map(c => <li key={c.id} className={drag?.id === c.id && drag.area === area ? 'personal-source-dragging' : ''}><button className="home-card personal-draggable-card" onPointerDown={e => start(e, area, c.id, c.name || 'Sans nom')} onContextMenu={e => { if (dragging.current?.active) e.preventDefault(); }} onPointerMove={move} onPointerUp={e => end(e)} onPointerCancel={e => end(e, true)} onClick={() => { if (suppressClick.current) { suppressClick.current = false; return; } onOpenList(c.id); }}><span className="home-card-top"><span className="home-emojis">{[...new Set(c.points.map(p => p.icon))].slice(0, 5).join(' ') || '📂'}</span><ArrowRight size={16}/></span><strong>{c.name || 'Sans nom'}</strong><span className="home-card-meta"><span>{c.points.length} point{c.points.length > 1 ? 's' : ''}</span></span></button>{moveButton(area, c.id, c.name || 'Sans nom')}</li>);
    return <section className={area === 'routes' ? 'home-routes' : 'home-kmz'} aria-label={area === 'routes' ? 'Mes parcours' : 'Mes points clés'}>
      <div className="home-routes-head"><h2>{area === 'routes' ? <FolderOpen size={18}/> : <MapPin size={18}/>} {area === 'routes' ? 'Mes parcours' : 'Mes points clés'}</h2><span>{area === 'routes' ? (!SUBSCRIPTIONS_ENABLED || plan === 'pro' ? `${routes.length} enregistré${routes.length > 1 ? 's' : ''}` : `${routes.length}/${FREE_SAVED_LIMIT} enregistrés`) : `${library.length} liste${library.length > 1 ? 's' : ''}`}</span></div>
      <div className="personal-toolbar"><nav className="personal-breadcrumb" aria-label={`Dossiers ${area === 'routes' ? 'parcours' : 'Points clés'}`}><button {...dropProps(area, null)} onClick={() => enter(area, null)}>Accueil</button>{path.map(f => <span key={f.id}><ChevronRight size={14}/><button {...dropProps(area, f.id)} onClick={() => enter(area, f.id)}>{f.name}</button></span>)}</nav><button className="personal-new-folder" onClick={() => { setFolderName(''); setFolderDialog(area); }}><FolderPlus size={16}/> Nouveau dossier</button></div>
      <ul className="home-grid personal-grid">{children.map(folder => <li key={folder.id}><button {...dropProps(area, folder.id)} className={`home-card personal-folder ${target === folder.id && drag?.area === area ? 'personal-drop-target' : ''}`} onClick={() => enter(area, folder.id)}><span className="personal-folder-icon"><Folder size={24}/></span><strong>{folder.name}</strong><small>Ouvrir le dossier</small></button><button className="home-delete icon-button" aria-label={`Supprimer le dossier ${folder.name}`} title="Supprimer le dossier vide" onClick={() => onDeleteFolder(folder.id)}><Trash2 size={16}/></button></li>)}{items}{area === 'kmz' && <li><button className="home-card home-new-card" onClick={() => onOpenList(null)}><Plus size={20}/><strong>Importer ou créer</strong><small>Importer un fichier KMZ ou créer une liste</small></button></li>}</ul>
      {!children.length && !items.length && area === 'routes' && <p className="home-empty">{id ? 'Ce dossier est vide.' : 'Aucun parcours dans ce dossier pour le moment.'}</p>}
    </section>;
  };
  const favorites = routes.filter(entry => entry.favorite);
  return <main ref={home} className="home" aria-label="Accueil"><div className="home-inner"><section className="home-hero"><span className="eyebrow">{routes.length || draft ? 'CONTENT DE VOUS REVOIR' : 'BIENVENUE'}</span><h1>{firstName ? `Bonjour ${firstName}.` : 'Bonjour.'}</h1><p>{routes.length || draft ? 'Reprenez un de vos tracés ou partez sur une nouvelle aventure.' : 'Créez votre premier parcours : choisissez un point de départ, tracez, puis exportez en GPX.'}</p><button className="home-new" onClick={onNew}><Plus size={18}/> {routes.length || draft ? 'Nouveau tracé' : 'Créer mon premier parcours'}</button></section>
    {draft && <section className="home-draft"><div><span className="home-chip">Brouillon en cours</span><strong>{draft.name || 'Sans nom'}</strong><small><ActivityIcon activity={draft.activity} size={14}/> {label(draft.activity)} · {draft.points} point{draft.points > 1 ? 's' : ''}</small></div><button className="home-resume" onClick={onResume}><Pencil size={15}/> Reprendre <ArrowRight size={15}/></button></section>}
    {favorites.length > 0 && <section className="home-favorites" aria-label="Favoris"><div className="home-routes-head"><h2><Star size={18}/> Favoris</h2><span>{favorites.length} parcours</span></div><ul className="home-grid">{favorites.map(routeCard)}</ul></section>}
    {section('routes')}{section('kmz')}<span className="personal-sr" role="status" aria-live="polite">{announcement}</span></div>
    {drag?.active && createPortal(<div className="personal-drag-ghost" style={{ left: drag.x - drag.offsetX, top: drag.y - drag.offsetY, width: drag.width, minHeight: drag.height, transformOrigin: `${drag.offsetX}px ${drag.offsetY}px`, transition: drag.returning ? 'left 220ms ease, top 220ms ease, opacity 220ms ease' : undefined, opacity: drag.returning ? 0.6 : 1 }}><div className="personal-ghost-card"><span>{drag.area === 'routes' ? `PARCOURS · ${label(routes.find(route => route.id === drag.id)?.snapshot.activity ?? 'road').toUpperCase()}` : 'POINTS CLÉS'}</span><strong>{drag.name}</strong>{drag.area === 'routes' && routes.find(route => route.id === drag.id) && <small>{stats(routes.find(route => route.id === drag.id)!).km ? `${stats(routes.find(route => route.id === drag.id)!).km} km · ` : ''}{routes.find(route => route.id === drag.id)!.snapshot.boundaries.length + 1} étape(s)</small>}<small>Déposez sur un dossier</small></div></div>, document.body)}
    {folderDialog && <div className="modal-backdrop"><div className="help-modal personal-dialog" role="dialog" aria-modal="true" aria-label="Nouveau dossier"><button className="modal-close icon-button" aria-label="Fermer" onClick={() => setFolderDialog(null)}><X/></button><h2>Nouveau dossier</h2><p>Dans {current(folderDialog) ? `« ${folderPath(folders, folderDialog, current(folderDialog)).at(-1)?.name} »` : (folderDialog === 'routes' ? 'Mes parcours' : 'Mes points clés')}.</p><form onSubmit={e => { e.preventDefault(); const name = folderName.trim(); if (!name) return; onCreateFolder(folderDialog, current(folderDialog), name); setFolderDialog(null); }}><label htmlFor="folder-name">Nom du dossier</label><input id="folder-name" autoFocus required maxLength={100} value={folderName} onChange={e => setFolderName(e.target.value)}/><button className="personal-submit" type="submit">Créer le dossier</button></form></div></div>}
    {moving && <div className="modal-backdrop"><div className="help-modal personal-dialog" role="dialog" aria-modal="true" aria-label="Déplacer"><button className="modal-close icon-button" aria-label="Fermer" onClick={() => setMoving(null)}><X/></button><h2>Déplacer « {moving.name} »</h2><p>Choisissez un dossier de destination.</p><div className="personal-destinations"><button onClick={() => finishMove(moving.area, moving.id, moving.name, null)}><FolderInput size={17}/> {moving.area === 'routes' ? 'Mes parcours' : 'Mes points clés'}</button>{folders.filter(f => f.area === moving.area && f.type === 'folder').map(f => <button key={f.id} onClick={() => finishMove(moving.area, moving.id, moving.name, f.id)}><Folder size={17}/> {folderPath(folders, moving.area, f.id).map(x => x.name).join(' / ')}</button>)}</div></div></div>}
  </main>;
}
