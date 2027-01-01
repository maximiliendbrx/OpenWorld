import { useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, TileLayer, Marker, Polyline, CircleMarker, Popup, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import { Bug, Lightbulb, Flag, Mountain, ArrowUpRight, Download, Upload, Plus, X, Undo2, Redo2, RotateCcw, Trash2, LocateFixed, Expand, MapPin, ChevronDown, ArrowDown, LoaderCircle, Check, Info, PersonStanding, Save, FolderOpen, Pencil, CornerUpLeft } from 'lucide-react';
import { adjacentLegs, recalculateAroundPoint, calculateRoute, continuousSegments, editableLegs, routeSections, createGpx, routeKey, MAX_POINTS, type Activity, type Point, type Route } from './routing';
import { calculateAscent } from './elevation';
import { importGpxFiles, type Trace } from './combine';
import { downloadGpx } from './download';
import RouteSheet from './RouteSheet';
import { stageRange, stageRanges, stageAfterHistory, replaceStagePoints, pointLabel } from './stages';
import AccountPanel, { type AccountUser } from './AccountPanel';
import { FREE_SAVED_LIMIT, SUBSCRIPTIONS_ENABLED, canSaveMore, startCheckout, type Plan } from './plan';
import { SAVED_KEY, readDraft, readSaved, toggleFavorite, writeDraft, writeSaved, type CachedRoute, type SavedRoute, type Snapshot } from './storage';
import { createBackup, parseBackup, restoreBackup } from './backup';
import type { SyncStatus } from './cloudStorage';
import ElevationProfile from './ElevationProfile';
import LatinBaseLayer from './LatinBaseLayer';
import { visitedPoints, MAX_MANDATORY, type MandatoryPoint } from './kmz';
import PointLibrary from './PointLibrary';
import { poiIcon } from './poiIcon';
import { DEFAULT_ICON, readLibrary, writeLibrary, MAX_COLLECTIONS, MAX_LIBRARY_POINTS, MAX_COLLECTION_POINTS, type Collection, type LibraryPoint, LIBRARY_KEY } from './library';
import NewRouteModal, { ActivityIcon } from './NewRouteModal';
import HomeScreen from './HomeScreen';
import { clearBrowserStatePrefix, useBrowserState } from './browserHistory';
import { FOLDERS_KEY, readFolders, writeFolders, putItem, type FolderArea, type FolderRecord } from './folders';
import CatalogScreen from './CatalogScreen';
import { personalCopy, personalList } from './catalog';
import RouteLines from './RouteLines';
import ConfirmDialog from './ConfirmDialog';
import MessageDialog from './MessageDialog';
import BetaNotice from './BetaNotice';
import { BETA_NOTICE_DELAY_MS, betaNoticeSeen, rememberBetaNotice, shouldShowBetaNotice, shouldWelcome } from './feedback';
import type { MessageKind } from './messages';
import { locationSentence } from './geolocation';
import { routeSignature, AUTOSAVE_DELAY_MS, AUTOSAVE_MIN_POINTS, savedWithCurrent } from './autosave';
const iconCache = new Map<string, L.DivIcon>();
/** Taille des repères selon le zoom : plus petits en vue éloignée pour ne pas masquer le tracé. */
const waypointSize = (zoom: number) => zoom >= 13 ? 30 : zoom >= 11 ? 24 : zoom >= 9 ? 18 : 13;
const waypointIcon = (n: number, zoom: number) => {
  const size = waypointSize(zoom), key = `${n}:${size}`;
  let icon = iconCache.get(key);
  if (!icon) { icon = L.divIcon({ className: 'waypoint', html: `<span style="width:${size}px;height:${size}px;font-size:${size >= 30 ? 12 : size >= 24 ? 10 : size >= 18 ? 8 : 0}px;border-width:${size >= 18 ? 3 : 2}px">${size >= 18 ? n : ''}</span>`, iconSize: [size, size], iconAnchor: [size / 2, size / 2] }); iconCache.set(key, icon); }
  return icon;
};
const mandatoryIcons = new Map<string, L.DivIcon>();
const mandatoryIcon = (zoom: number, visited: boolean) => {
  const size = zoom >= 13 ? 28 : zoom >= 10 ? 22 : 16, key = `${size}:${visited}`;
  let icon = mandatoryIcons.get(key);
  if (!icon) {
    const glyph = visited ? '<path d="M5 13l4 4L19 7"/>' : '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>';
    icon = L.divIcon({ className: `mandatory${visited ? ' visited' : ''}`, html: `<span style="width:${size}px;height:${size}px"><svg viewBox="0 0 24 24" width="${Math.round(size * 0.62)}" height="${Math.round(size * 0.62)}" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${glyph}</svg></span>`, iconSize: [size, size], iconAnchor: [size / 2, size / 2] });
    mandatoryIcons.set(key, icon);
  }
  return icon;
};
function ZoomWatcher({ onZoom }: { onZoom: (zoom: number) => void }) {
  const map = useMapEvents({ zoomend: () => onZoom(map.getZoom()) });
  useEffect(() => { onZoom(map.getZoom()); }, [map]);
  return null;
}
function LibraryMarkers({ collections, zoom, onAdd, onEdit, onMove }: { collections: Collection[]; zoom: number; onAdd: (lat: number, lng: number) => void; onEdit: (collectionId: string, pointId: string) => void; onMove: (collectionId: string, pointId: string, lat: number, lng: number) => void }) {
  const map = useMap();
  const [bounds, setBounds] = useState(() => map.getBounds());
  useMapEvents({ moveend: () => setBounds(map.getBounds()) });
  const visible = useMemo(() => {
    const area = bounds.pad(0.25), out: { collection: Collection; point: LibraryPoint }[] = [];
    for (const collection of collections) for (const point of collection.points) if (area.contains([point.lat, point.lng])) { out.push({ collection, point }); if (out.length >= 600) return out; }
    return out;
  }, [collections, bounds]);
  return <>{visible.map(({ collection, point }) => <Marker key={`${collection.id}:${point.id}`} position={[point.lat, point.lng]} icon={poiIcon(point.icon, zoom)} draggable zIndexOffset={-100} eventHandlers={{ dragend: e => { const position = e.target.getLatLng(); onMove(collection.id, point.id, position.lat, position.lng); } }}><Tooltip direction="top" offset={[0, -14]}>{point.icon} {point.name}</Tooltip><Popup><strong>{point.icon} {point.name || 'Sans nom'}</strong>{point.description ? <p>{point.description}</p> : null}<p><small>{collection.name}</small></p><button onClick={() => onAdd(point.lat, point.lng)}>Ajouter au parcours</button> <button onClick={() => onEdit(collection.id, point.id)}>Modifier</button></Popup></Marker>)}</>;
}
const makePoint = (lat: number, lng: number, isReturn?: boolean): Point => ({ id: crypto.randomUUID(), lat, lng, ...(isReturn ? { isReturn } : {}) });
const PHONE_QUERY = '(max-width: 700px), (pointer: coarse) and (max-height: 500px)';
function useIsPhone(): boolean {
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && window.matchMedia(PHONE_QUERY).matches);
  useEffect(() => {
    const query = window.matchMedia(PHONE_QUERY);
    const update = () => setPhone(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return phone;
}
/** Indice de la portion du tracé la plus proche du clic (à moins de `tolerance` pixels), sinon -1. */
function nearestLeg(map: L.Map, legs: [number, number][][], at: L.LatLng, tolerance = 12): number {
  const target = map.latLngToLayerPoint(at);
  let best = -1, bestDistance = tolerance;
  legs.forEach((leg, index) => {
    let previous: L.Point | null = null;
    for (const [lat, lng] of leg) {
      const current = map.latLngToLayerPoint([lat, lng]);
      if (previous) { const d = L.LineUtil.pointToSegmentDistance(target, previous, current); if (d < bestDistance) { bestDistance = d; best = index; } }
      previous = current;
    }
  });
  return best;
}
function MapActions({ points, whole, add, legs, onLegClick, focus, onFocusDone, fit, locate, onLocateDone, onError, initialPosition, onPositionDone, streetView, onStreetView }: { points: Point[]; whole: [number, number][] | null; onFocusDone: () => void; onLocateDone: () => void; onPositionDone: () => void; add: (lat: number, lng: number) => void; legs: [number, number][][]; onLegClick: (legIndex: number, lat: number, lng: number) => void; focus: { bounds: [number, number][]; n: number } | null; fit: number; locate: number; onError: (message: string) => void; initialPosition: [number, number] | null; streetView: boolean; onStreetView: (lat: number, lng: number) => void }) {
  const map = useMapEvents({ click: e => { if (streetView) { onStreetView(e.latlng.lat, e.latlng.lng); return; } const leg = nearestLeg(map, legs, e.latlng); if (leg >= 0) onLegClick(leg, e.latlng.lat, e.latlng.lng); else add(e.latlng.lat, e.latlng.lng); } });
  // Cadrage sur tout le tracé (la route peut s’écarter largement des points de passage).
  useEffect(() => { if (fit && points.length) map.fitBounds(L.latLngBounds([...points.map(p => [p.lat, p.lng] as [number, number]), ...(whole ?? [])]), { padding: [65, 65], maxZoom: 15 }); }, [fit]);
  // Les trois déplacements ci-dessous sont des demandes ponctuelles : une fois faites, elles sont oubliées, pour ne pas être rejouées quand la carte réapparaît.
  useEffect(() => {
    if (!focus) return;
    if (focus.bounds.length === 1) map.setView(focus.bounds[0], Math.max(map.getZoom(), 13));
    else map.fitBounds(L.latLngBounds(focus.bounds), { padding: [50, 50], maxZoom: 14 });
    onFocusDone();
  }, [focus?.n]);
  useEffect(() => { if (initialPosition) { map.setView(initialPosition, 14); onPositionDone(); } }, [map, initialPosition]);
  useEffect(() => {
    if (!locate) return;
    const found = () => onLocateDone();
    const failed = (e: L.ErrorEvent) => { onError(locationSentence(e.code)); onLocateDone(); };
    map.on('locationfound', found); map.on('locationerror', failed);
    map.locate({ setView: true, maxZoom: 14 });
    return () => { map.off('locationfound', found); map.off('locationerror', failed); map.stopLocate(); };
  }, [locate]);
  useEffect(() => { const observer = new ResizeObserver(() => map.invalidateSize()); observer.observe(map.getContainer()); return () => observer.disconnect(); }, [map]);
  return null;
}
function ZoomButtons() {
  const map = useMap();
  const controls = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (controls.current) {
      L.DomEvent.disableClickPropagation(controls.current);
      L.DomEvent.disableScrollPropagation(controls.current);
    }
  }, []);
  return <div className="zoom-buttons" ref={controls}><button aria-label="Zoom avant" onClick={() => map.zoomIn()}>+</button><button aria-label="Zoom arrière" onClick={() => map.zoomOut()}>−</button></div>;
}
const MAX_GPX_BYTES = 30 * 1024 * 1024;
export default function App({ userId, storage, syncStatus, plan, user, onSignOut, onDeleteAccount, externalChange = 0 }: { userId: string; externalChange?: number; storage: Storage; syncStatus: SyncStatus; plan: Plan; user: AccountUser; onSignOut: () => void; onDeleteAccount: () => void }) {
  const [initialDraft] = useState(() => { try { return readDraft(storage); } catch { return null; } });
  const [allPoints, setPoints] = useState<Point[]>(initialDraft?.points ?? []);
  const [boundaries, setBoundaries] = useState<string[]>(initialDraft?.boundaries ?? []);
  const [mandatory, setMandatory] = useState<MandatoryPoint[]>(initialDraft?.mandatory ?? []);
  const [mandatoryOpen, setMandatoryOpen] = useState(false);
  const [focusTarget, setFocusTarget] = useState<{ bounds: [number, number][]; n: number } | null>(null);
  const [library, setLibrary] = useState<Collection[]>(() => readLibrary(storage));
  const [folders, setFolders] = useState<FolderRecord[]>(() => readFolders(storage));
  const [libraryLocation, setLibraryLocation, replaceLibraryLocation] = useBrowserState<{ open: boolean; target: string | null }>('modal.library', { open: false, target: null });
  const { open: libraryOpen, target: libraryTarget } = libraryLocation;
  const setLibraryOpen = (open: boolean) => { if (open && !libraryOpen) clearBrowserStatePrefix('points.'); setLibraryLocation(previous => ({ ...previous, open })); };
  const setLibraryTarget = (target: string | null) => replaceLibraryLocation(previous => ({ ...previous, target }));
  const [activeIds, setActiveIds] = useState<string[]>(initialDraft?.collections ?? []);
  const [placing, setPlacing] = useState<string | null>(null);
  const [editPoint, setEditPoint] = useState<{ collectionId: string; pointId: string } | null>(null);
  const [selectedStage, setSelectedStage] = useState<number | null>(null);
  const [activity, setActivity] = useState<Activity>(initialDraft?.activity ?? 'road');
  const [avoidFastRoads, setAvoidFastRoads] = useState(initialDraft?.avoidFastRoads ?? false);
  const [name, setName] = useState(initialDraft?.name ?? 'Mon prochain grand air');
  const [savedId, setSavedId] = useState<string | null>(initialDraft?.savedId ?? null);
  const [savedRoutes, setSavedRoutes] = useState<SavedRoute[]>(() => { try { return readSaved(storage); } catch { return []; } });
  type View = 'home' | 'catalog' | 'sheet' | 'editor';
  const [navigation, setScreen, replaceScreen] = useBrowserState<{ view: View; sheetId: string | null; editorId: string | null }>(`screen.${userId}`, { view: 'home', sheetId: null, editorId: null });
  const { view, sheetId } = navigation;
  const setView = (next: View) => setScreen(previous => ({ ...previous, view: next, editorId: next === 'editor' ? savedId : previous.editorId }));
  /** Vrai hors de l’éditeur (accueil, fiche d’un parcours ou bibliothèque). */
  const home = view !== 'editor';
  const setHome = (value: boolean) => setView(value ? 'home' : 'editor');
  const [showBeta, setShowBeta] = useState(false);
  const [welcomeDue, setWelcomeDue] = useState(() => shouldWelcome({ createdAt: user.createdAt, savedCount: savedRoutes.length, seen: betaNoticeSeen(storage), now: Date.now() }));
  const [settled, setSettled] = useState(false);
  useEffect(() => { const timer = window.setTimeout(() => setSettled(true), BETA_NOTICE_DELAY_MS); return () => window.clearTimeout(timer); }, []);
  const [messageKind, setMessageKind] = useBrowserState<MessageKind | null>('modal.message', null);
  const [confirmDeleteId, setConfirmDeleteId] = useBrowserState<string | null>('modal.deleteRoute', null);
  const confirmDelete = savedRoutes.find(route => route.id === confirmDeleteId) ?? null;
  const setConfirmDelete = (route: SavedRoute | null) => setConfirmDeleteId(route?.id ?? null);
  const [autoState, setAutoState] = useState<'idle' | 'saved' | 'limit' | 'error'>('idle');
  const [savedOpen, setSavedOpen] = useBrowserState('modal.saved', false);
  const [newRouteOpen, setNewRouteOpen] = useBrowserState('modal.newRoute', false);
  const [storageMessage, setStorageMessage] = useState('');
  const [savedMessage, setSavedMessage] = useState('');
  const [result, setResult] = useState<{ key: string; route: Route } | null>(null);
  const [elevation, setElevation] = useState<{ route: Route; ascent: number | null; failed: boolean } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const refreshLegs = useRef<{ source: CachedRoute; index: number; start: number; end: number } | null>(null);
  const failedRefresh = useRef<typeof refreshLegs.current>(null);
  const [retry, setRetry] = useState(0);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [fit, setFit] = useState(initialDraft?.points.length ? 1 : 0);
  const [locate, setLocate] = useState(0);
  const [insertAfter, setInsertAfter] = useState<string | null>(null);
  // Mode retour : un clic sur le retour (orange) y insère un point ; ailleurs, même sur l'aller, il prolonge le parcours.
  const [returnMode, setReturnMode] = useState(false);
  const [help, setHelp] = useBrowserState('modal.help', false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [pointsOpen, setPointsOpen] = useState(false);
  const [zoom, setZoom] = useState(13);
  const [latinFailed, setLatinFailed] = useState(false);
  // Fond par défaut : noms de villes en alphabet latin (ex. « Tokyo » et non « 東京 ») ; l'autre fond affiche les noms locaux.
  const [baseLayer, setBaseLayer] = useState<'latin' | 'osm'>(() => { try { return window.localStorage.getItem('openworld.baselayer') === 'osm' ? 'osm' : 'latin'; } catch { return 'latin'; } });
  useEffect(() => { try { window.localStorage.setItem('openworld.baselayer', baseLayer); } catch { /* ignoré */ } }, [baseLayer]);
  const [selectedPath, setSelectedPath] = useState<[number, number][] | null>(null);
  const [hoverPoint, setHoverPoint] = useState<[number, number] | null>(null);
  const [mapFull, setMapFull] = useState(false);
  const phone = useIsPhone();
  const openMapFull = () => {
    window.history.pushState({ ...window.history.state, owMap: true }, '');
    setMapFull(true);
    // Doit partir du clic : plein écran puis verrouillage en paysage (Android/Chrome ; non pris en charge sur iPhone).
    const orientation = screen.orientation as (ScreenOrientation & { lock?: (mode: string) => Promise<void> }) | undefined;
    const request = document.documentElement.requestFullscreen?.();
    Promise.resolve(request).then(() => orientation?.lock?.('landscape')).catch(() => undefined);
  };
  const closeMapFull = () => { if ((window.history.state as { owMap?: boolean } | null)?.owMap) window.history.back(); else setMapFull(false); };
  useEffect(() => {
    const onPop = () => setMapFull(Boolean((window.history.state as { owMap?: boolean } | null)?.owMap));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  useEffect(() => {
    document.body.classList.toggle('map-fullscreen-open', mapFull);
    const refresh = () => window.dispatchEvent(new Event('resize'));
    refresh(); const timer = setTimeout(refresh, 300);
    if (!mapFull) { try { (screen.orientation as ScreenOrientation | undefined)?.unlock?.(); if (document.fullscreenElement) void document.exitFullscreen(); } catch { /* ignoré */ } }
    return () => { clearTimeout(timer); document.body.classList.remove('map-fullscreen-open'); };
  }, [mapFull]);
  const [accountOpen, setAccountOpen] = useBrowserState('modal.account', false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: MouseEvent | KeyboardEvent) => { if (event instanceof KeyboardEvent ? event.key === 'Escape' : !menuRef.current?.contains(event.target as Node)) setMenuOpen(false); };
    document.addEventListener('mousedown', close); document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [menuOpen]);
  const [streetView, setStreetView] = useState(false);
  const [exported, setExported] = useState(false);
  const [initialPosition, setInitialPosition] = useState<[number, number] | null>(null);
  const userStarted = useRef(Boolean(initialDraft?.points.length));
  const history = useRef<{ points: Point[]; boundaries: string[]; cached: CachedRoute | null }[]>([]);
  const redoHistory = useRef<{ points: Point[]; boundaries: string[]; cached: CachedRoute | null }[]>([]);
  const cachedRoute = useRef<CachedRoute | null>(initialDraft?.cached ?? null);
  const fileInput = useRef<HTMLInputElement>(null);
  const stageInput = useRef<HTMLInputElement>(null);
  const backupInput = useRef<HTMLInputElement>(null);
  const { start, end } = stageRange(allPoints, boundaries, selectedStage);
  const points = selectedStage === null ? allPoints : allPoints.slice(start, end + 1);
  const key = useMemo(() => routeKey(activity, allPoints), [activity, allPoints]);
  const snapshot: Snapshot = { version: 1, name, activity, avoidFastRoads, points: allPoints, boundaries, cached: cachedRoute.current?.activity === activity ? cachedRoute.current : null, savedId, ...(mandatory.length ? { mandatory } : {}), ...(activeIds.length ? { collections: activeIds } : {}) };
  const latestSnapshot = useRef(snapshot);
  latestSnapshot.current = snapshot;
  useEffect(() => {
    if (shouldShowBetaNotice({ editing: !home, points: allPoints.length, savedCount: savedRoutes.length, seen: betaNoticeSeen(storage) })) setShowBeta(true);
  }, [home, allPoints.length]);
  const closeNotice = () => { rememberBetaNotice(storage); setWelcomeDue(false); setShowBeta(false); };
  const savedRoutesRef = useRef(savedRoutes);
  savedRoutesRef.current = savedRoutes;
  const baselineSignature = useRef(routeSignature(snapshot));
  /** Enregistre le parcours ouvert dans « Mes parcours ». Renvoie `false` s’il aurait dû l’être et n’a pas pu. */
  const saveCurrent = (): boolean => {
    const snap = latestSnapshot.current;
    const list = savedRoutesRef.current;
    const saved = savedWithCurrent(list, snap, routeSignature(snap) !== baselineSignature.current, () => crypto.randomUUID(), new Date().toISOString());
    if (!saved) return true;
    if (saved.isNew && !canSaveMore(plan, list.length, true)) { setAutoState('limit'); setSavedMessage(`Le plan gratuit permet ${FREE_SAVED_LIMIT} parcours enregistrés : ce tracé reste en brouillon. Passez Pro pour l’enregistrer automatiquement.`); return false; }
    try {
      writeSaved(storage, saved.list);
      savedRoutesRef.current = saved.list; setSavedRoutes(saved.list);
      baselineSignature.current = routeSignature(snap);
      latestSnapshot.current = { ...snap, savedId: saved.id }; writeDraft(storage, latestSnapshot.current);
      if (saved.isNew) setSavedId(saved.id);
      setAutoState('saved'); setSavedMessage('');
      return true;
    } catch { setAutoState('error'); return false; }
  };
  const saveRef = useRef(saveCurrent);
  saveRef.current = saveCurrent;
  /** Avant de passer à un autre parcours : on enregistre, et on ne demande confirmation que si c’est impossible. */
  const leaveCurrent = () => {
    const snap = latestSnapshot.current;
    const unsavable = !snap.savedId && snap.points.length < AUTOSAVE_MIN_POINTS && Boolean(snap.mandatory?.length);
    return (saveCurrent() && !unsavable) || window.confirm('Le parcours actuel ne peut pas être enregistré et sera remplacé. Continuer ?');
  };
  const goHome = () => { saveCurrent(); setHome(true); };
  const openCatalog = () => { saveCurrent(); setView('catalog'); window.scrollTo(0, 0); };
  /** Un parcours enregistré s’ouvre d’abord sur sa fiche (tracé, étapes, dénivelé) ; l’éditeur vient avec « Modifier ». */
  const openSheet = (entry: SavedRoute) => { saveCurrent(); setSavedOpen(false); setSavedMessage(''); setScreen(previous => ({ ...previous, view: 'sheet', sheetId: entry.id })); window.scrollTo(0, 0); };
  /** Ajoute à « Mes parcours » une copie modifiable d’un parcours de la bibliothèque. */
  const copyFromCatalog = (source: Snapshot): SavedRoute => {
    const list = savedRoutesRef.current;
    if (!canSaveMore(plan, list.length, true)) throw new Error(`Le plan gratuit permet ${FREE_SAVED_LIMIT} parcours enregistrés. Passez Pro pour en ajouter.`);
    const entry = personalCopy(source, crypto.randomUUID(), new Date().toISOString());
    const next = [entry, ...list];
    try { writeSaved(storage, next); } catch { throw new Error('Copie impossible : le stockage de ce navigateur est plein ou indisponible.'); }
    savedRoutesRef.current = next; setSavedRoutes(next);
    return entry;
  };
  /** Ajoute à « Mes points clés » une copie modifiable d’une liste de la bibliothèque, puis l’ouvre. */
  const copyListFromCatalog = (listName: string, points: LibraryPoint[]) => {
    const current = readLibrary(storage);
    if (current.length >= MAX_COLLECTIONS) throw new Error(`Vous avez atteint la limite de ${MAX_COLLECTIONS} listes dans « Mes points clés ».`);
    if (current.reduce((sum, c) => sum + c.points.length, points.length) > MAX_LIBRARY_POINTS) throw new Error(`La rubrique « Mes points clés » est limitée à ${MAX_LIBRARY_POINTS} points au total.`);
    const copy = personalList(listName, points, new Date().toISOString());
    const next = [copy, ...current];
    try { writeLibrary(storage, next); } catch { throw new Error('Copie impossible : le stockage de ce navigateur est plein ou indisponible.'); }
    setLibrary(next); setView('home'); window.scrollTo(0, 0);
    setEditPoint(null); setLibraryTarget(copy.id); setLibraryOpen(true);
  };
  const refreshLists = () => { const saved = readSaved(storage); savedRoutesRef.current = saved; setSavedRoutes(saved); setLibrary(readLibrary(storage)); setFolders(readFolders(storage)); };
  useEffect(() => { if (externalChange) refreshLists(); }, [externalChange]);
  useEffect(() => {
    // Un autre onglet du site a modifié les listes : on les relit pour ne pas les écraser.
    const other = (event: StorageEvent) => { if (event.key?.endsWith(SAVED_KEY) || event.key?.endsWith(LIBRARY_KEY) || event.key?.endsWith(FOLDERS_KEY)) refreshLists(); };
    window.addEventListener('storage', other);
    return () => window.removeEventListener('storage', other);
  }, [storage]);
  useEffect(() => {
    if (!allPoints.length) return;
    if (routeSignature(latestSnapshot.current) === baselineSignature.current) return;
    const timer = window.setTimeout(() => saveRef.current(), AUTOSAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [name, activity, avoidFastRoads, allPoints, boundaries, mandatory, activeIds, result, savedId, plan]);
  useEffect(() => {
    if (!allPoints.length && !userStarted.current) return;
    try { writeDraft(storage, latestSnapshot.current); setStorageMessage(''); }
    catch { setStorageMessage('Brouillon non enregistré : stockage du navigateur indisponible ou plein.'); }
  }, [name, activity, avoidFastRoads, allPoints, boundaries, savedId, result, mandatory, activeIds]);
  useEffect(() => {
    const flush = () => { if (!latestSnapshot.current.points.length && !userStarted.current) return; saveRef.current(); try { writeDraft(storage, latestSnapshot.current); } catch { /* The visible warning is set during editing. */ } };
    const hidden = () => { if (document.visibilityState === 'hidden') flush(); };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', hidden);
    return () => { window.removeEventListener('pagehide', flush); document.removeEventListener('visibilitychange', hidden); };
  }, [storage]);
  /** Avant d’afficher un autre parcours : aucune localisation ou position en attente ne doit déplacer la carte à sa place. */
  const forgetMapRequests = () => { setInitialPosition(null); setLocate(0); setFocusTarget(null); };
  const createRoute = (newName: string, newActivity: Activity, place: { lat: number; lng: number }) => {
    if (!leaveCurrent()) return;
    const point = makePoint(place.lat, place.lng);
    const newSnapshot: Snapshot = { version: 1, name: newName, activity: newActivity, points: [point], boundaries: [], cached: null, savedId: null, avoidFastRoads: false };
    try { writeDraft(storage, newSnapshot); }
    catch { setStorageMessage('Impossible de créer le brouillon. Vérifie le stockage de ton navigateur.'); setNewRouteOpen(false); return; }
    latestSnapshot.current = newSnapshot;
    cachedRoute.current = null; history.current = []; redoHistory.current = []; userStarted.current = true;
    setPoints([point]); setBoundaries([]); setMandatory([]); setActiveIds([]); setSelectedStage(null); setInsertAfter(null); setReturnMode(false); setSavedId(null); forgetMapRequests();
    setName(newName); setActivity(newActivity); setAvoidFastRoads(false); setInitialPosition([place.lat, place.lng]);
    setResult(null); setElevation(null); setBusy(false); setError(''); setExported(false); setStreetView(false);
    setSavedMessage(''); setStorageMessage(''); setNewRouteOpen(false); setScreen(previous => ({ ...previous, view: 'editor', editorId: null })); setAutoState('idle');
  };
  const updateFolders = (next: FolderRecord[]) => {
    try { writeFolders(storage, next); setFolders(next); return true; }
    catch { window.alert('Impossible d’enregistrer le rangement. Vérifiez le stockage du navigateur.'); return false; }
  };
  const createFolder = (area: FolderArea, parentId: string | null, folderName: string) => {
    updateFolders([...readFolders(storage), { id: crypto.randomUUID(), type: 'folder', area, parentId, name: folderName, updatedAt: new Date().toISOString() }]);
  };
  const deleteFolder = (id: string) => {
    const records = readFolders(storage), folder = records.find(r => r.id === id && r.type === 'folder');
    if (!folder) return;
    const nonempty = records.some(r => r.parentId === id && (r.type === 'folder' || (r.area === 'routes' ? savedRoutesRef.current.some(e => e.id === r.itemId) : readLibrary(storage).some(e => e.id === r.itemId))));
    if (nonempty) { window.alert('Ce dossier contient des éléments. Déplacez-les avant de le supprimer.'); return; }
    if (window.confirm(`Supprimer le dossier vide « ${folder.name} » ?`)) updateFolders(records.filter(r => r.id !== id && r.parentId !== id));
  };
  const movePersonalItem = (area: FolderArea, id: string, parentId: string | null) => {
    const records = readFolders(storage);
    if (parentId && !records.some(r => r.id === parentId && r.area === area && r.type === 'folder')) { window.alert('Ce dossier n’existe plus.'); return false; }
    return updateFolders(putItem(records, area, id, parentId, new Date().toISOString()));
  };
  const saveRoute = (copy = false) => {
    if (!allPoints.length) return;
    const id = copy || !savedId ? crypto.randomUUID() : savedId;
    if (!canSaveMore(plan, savedRoutes.length, !savedRoutes.some(route => route.id === id))) { setSavedMessage(`Le plan gratuit permet ${FREE_SAVED_LIMIT} parcours enregistrés. Passez Pro pour en enregistrer davantage.`); setSavedOpen(true); return; }
    const entry: SavedRoute = { ...savedRoutes.find(route => route.id === id), id, updatedAt: new Date().toISOString(), snapshot: { ...snapshot, savedId: id } };
    const next = [entry, ...savedRoutes.filter(route => route.id !== id)];
    try { writeSaved(storage, next); setSavedRoutes(next); setSavedId(id); setSavedMessage('Parcours enregistré ; synchronisation en cours.'); }
    catch { setSavedMessage('Enregistrement impossible : stockage du navigateur indisponible ou plein.'); }
  };
  const openSaved = (chosen: SavedRoute) => {
    if (!leaveCurrent()) return;
    // Si c’est le parcours qu’on vient d’enregistrer, on ouvre sa version à jour.
    const entry = savedRoutesRef.current.find(route => route.id === chosen.id) ?? chosen;
    const s = entry.snapshot;
    baselineSignature.current = routeSignature(s);
    cachedRoute.current = s.cached; history.current = []; redoHistory.current = []; userStarted.current = true;
    setReturnMode(false); setPoints(s.points); setBoundaries(s.boundaries); setMandatory(s.mandatory ?? []); setActiveIds(s.collections ?? []); setActivity(s.activity); setAvoidFastRoads(s.avoidFastRoads ?? false); setName(s.name); setSavedId(entry.id); setSelectedStage(null); setInsertAfter(null); setSavedOpen(false); setError(''); forgetMapRequests(); setFit(x => x + 1); setSavedMessage(''); setScreen(previous => ({ ...previous, view: 'editor', editorId: entry.id })); setAutoState('idle');
  };
  const lastSavedId = useRef(savedId);
  useEffect(() => {
    if (view === 'editor' && savedId && !lastSavedId.current && !navigation.editorId) replaceScreen(previous => ({ ...previous, editorId: savedId }));
    lastSavedId.current = savedId;
  }, [savedId, view, navigation.editorId, replaceScreen]);
  const lastView = useRef(view);
  useEffect(() => {
    if (lastView.current === 'editor' && view !== 'editor') saveRef.current();
    lastView.current = view;
    if (view !== 'editor' || !navigation.editorId || navigation.editorId === savedId) return;
    const entry = savedRoutesRef.current.find(route => route.id === navigation.editorId);
    if (!entry) { setScreen(previous => ({ ...previous, view: 'home' })); return; }
    const s = entry.snapshot; baselineSignature.current = routeSignature(s);
    cachedRoute.current = s.cached; history.current = []; redoHistory.current = []; userStarted.current = true;
    setReturnMode(false); setPoints(s.points); setBoundaries(s.boundaries); setMandatory(s.mandatory ?? []); setActiveIds(s.collections ?? []); setActivity(s.activity); setAvoidFastRoads(s.avoidFastRoads ?? false); setName(s.name); setSavedId(entry.id); setSelectedStage(null); setInsertAfter(null); setError(''); forgetMapRequests(); setFit(x => x + 1);
  }, [navigation]);
  const switchFavorite = (entry: SavedRoute) => {
    const next = toggleFavorite(savedRoutes, entry.id);
    try { writeSaved(storage, next); savedRoutesRef.current = next; setSavedRoutes(next); setSavedMessage(''); }
    catch { window.alert('Favori non enregistré : stockage du navigateur indisponible ou plein.'); }
  };
  const deleteSaved = (entry: SavedRoute) => setConfirmDelete(entry);
  const performDeleteSaved = (entry: SavedRoute) => {
    setConfirmDelete(null);
    const next = savedRoutes.filter(route => route.id !== entry.id);
    try {
      writeSaved(storage, next); savedRoutesRef.current = next; setSavedRoutes(next); setSavedMessage('');
      // Supprimer le parcours ouvert vide aussi l’éditeur : sinon il serait réenregistré en le quittant.
      if (savedId === entry.id) {
        history.current = []; redoHistory.current = []; cachedRoute.current = null; userStarted.current = true;
        latestSnapshot.current = { ...latestSnapshot.current, points: [], boundaries: [], mandatory: undefined, collections: undefined, cached: null, savedId: null };
        setPoints([]); setBoundaries([]); setMandatory([]); setActiveIds([]); setSavedId(null); setSelectedStage(null); setInsertAfter(null); setReturnMode(false);
      }
    }
    catch { setSavedMessage('Suppression impossible : stockage du navigateur indisponible.'); }
  };
  const downloadBackup = () => {
    const blob = new Blob([createBackup(allPoints.length ? snapshot : null, savedRoutes, library, folders)], { type: 'application/json' });
    const url = URL.createObjectURL(blob), link = document.createElement('a');
    link.href = url; link.download = 'horizonsgpx-sauvegarde.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const uploadBackup = async (file: File) => {
    if (file.size > 50 * 1024 * 1024) { setSavedMessage('Le fichier de sauvegarde dépasse 50 Mo.'); return; }
    try {
      const backup = parseBackup(await file.text());
      if (!window.confirm(`Importer ${backup.savedRoutes.length} parcours enregistrés${backup.draft ? ' et remplacer le brouillon actuel' : ''} ? Les sauvegardes du même parcours seront remplacées.`)) return;
      saveCurrent();
      const restored = restoreBackup(storage, backup);
      setFolders(readFolders(storage));
      if (backup.library?.length) { const merged = [...backup.library, ...library.filter(c => !backup.library!.some(item => item.id === c.id))]; try { writeLibrary(storage, merged); setLibrary(merged); } catch { /* la bibliothèque reste inchangée */ } }
      setSavedRoutes(restored);
      if (backup.draft) {
        const s = backup.draft;
        cachedRoute.current = s.cached; history.current = []; redoHistory.current = []; userStarted.current = Boolean(s.points.length);
        setReturnMode(false); setPoints(s.points); setBoundaries(s.boundaries); setMandatory(s.mandatory ?? []); setActiveIds(s.collections ?? []); setActivity(s.activity); setAvoidFastRoads(s.avoidFastRoads ?? false); setName(s.name); setSavedId(s.savedId ?? null); setSelectedStage(null); setInsertAfter(null); setError(''); forgetMapRequests(); setFit(x => x + 1);
      }
      setSavedMessage('Sauvegarde restaurée ; synchronisation en cours.');
    } catch (e) { setSavedMessage(e instanceof Error ? e.message : 'Impossible de lire la sauvegarde.'); }
  };
  const fullRoute = result?.key === key ? result.route : null;
  const route = useMemo(() => {
    if (!fullRoute || selectedStage === null) return fullRoute;
    const legs = fullRoute.legs.slice(start, end);
    if (!legs.length) return null;
    const legElevations = fullRoute.legElevations?.slice(start, end);
    return { legs, coordinates: legs.flatMap((leg, index) => index ? leg.slice(1) : leg), distance: fullRoute.legDistances?.slice(start, end).reduce((a, b) => a + b, 0) ?? 0, legAscents: fullRoute.legAscents?.slice(start, end), legMajorRoadMetres: fullRoute.legMajorRoadMetres?.slice(start, end), elevations: legElevations?.flatMap((leg, index) => index ? leg.slice(1) : leg) };
  }, [fullRoute, selectedStage, start, end]);
  const sections = useMemo(() => route ? routeSections(points, route) : [], [route]);
  useEffect(() => {
    if (!route) return;
    if (route.legAscents?.length === route.legs.length && route.legAscents.every((value): value is number => value !== null && Number.isFinite(value) && value >= 0)) {
      setElevation({ route, ascent: Math.round(route.legAscents.reduce((sum, value) => sum + value, 0)), failed: false });
      return;
    }
    const controller = new AbortController();
    setElevation({ route, ascent: null, failed: false });
    const segments = continuousSegments(route);
    const segmentDistances: number[] = [0];
    route.legs.forEach((leg, i) => {
      if (!leg.length) { if (segmentDistances[segmentDistances.length - 1] > 0) segmentDistances.push(0); }
      else segmentDistances[segmentDistances.length - 1] += route.legDistances?.[i] ?? 0;
    });
    Promise.all(segments.map((segment, i) => calculateAscent(segment, segmentDistances[i] || route.distance / Math.max(1, segments.length), controller.signal)))
      .then(values => { if (!controller.signal.aborted) setElevation({ route, ascent: values.reduce((sum, value) => sum + value, 0), failed: false }); })
      .catch(() => { if (!controller.signal.aborted) setElevation({ route, ascent: null, failed: true }); });
    return () => controller.abort();
  }, [route]);
  const historyEntry = () => ({ points: allPoints, boundaries, cached: cachedRoute.current && routeKey(cachedRoute.current.activity, cachedRoute.current.points) === key ? cachedRoute.current : null });
  const recordChange = () => { history.current.push(historyEntry()); redoHistory.current = []; };
  const restoreHistory = (source: typeof history.current, destination: typeof history.current) => {
    const entry = source.pop();
    if (!entry) return;
    destination.push(historyEntry());
    cachedRoute.current = entry.cached;
    userStarted.current = true;
    if (entry.points === allPoints) setRetry(x => x + 1);
    setPoints(entry.points); setBoundaries(entry.boundaries); setSelectedStage(stage => stageAfterHistory(stage, entry.boundaries.length)); setInsertAfter(null); setError('');
  };
  const undo = () => restoreHistory(history.current, redoHistory.current);
  const redo = () => restoreHistory(redoHistory.current, history.current);
  const change = (next: Point[]) => {
    let updated: Point[] | null;
    try { updated = replaceStagePoints(allPoints, boundaries, selectedStage, next); }
    catch (e) { setError(e instanceof Error ? e.message : 'Impossible de déplacer ce point.'); return; }
    if (!updated) { setError('Les départs et arrivées des étapes peuvent être déplacés, mais pas supprimés.'); return; }
    const last = updated[updated.length - 1];
    const oldLast = allPoints[allPoints.length - 1];
    if (updated.length === 1 && last?.closesLoop) updated = [{ id: last.id, lat: last.lat, lng: last.lng }];
    if (updated.length > 1 && last?.closesLoop && oldLast?.id === last.id) {
      const first = updated[0];
      const oldFirst = allPoints[0];
      const firstChanged = first.id !== oldFirst.id || first.lat !== oldFirst.lat || first.lng !== oldFirst.lng;
      const lastChanged = last.lat !== oldLast.lat || last.lng !== oldLast.lng;
      updated = [...updated];
      if (firstChanged) updated[updated.length - 1] = { ...last, lat: first.lat, lng: first.lng };
      else if (lastChanged) updated[0] = { ...first, lat: last.lat, lng: last.lng };
    }
    userStarted.current = true; recordChange(); setPoints(updated); setError(''); setExported(false);
  };
  const recalculateAround = (index: number) => {
    const source = cachedRoute.current;
    if (!source || busy || !fullRoute?.legDistances) return;
    const indices = adjacentLegs(allPoints, index, start, end);
    if (!indices.length) return;
    recordChange();
    userStarted.current = true;
    refreshLegs.current = { source, index, start, end };
    setRetry(x => x + 1);
  };
  const finishLoop = () => {
    if (allPoints.length < 2) return;
    const first = allPoints[0], last = allPoints[allPoints.length - 1];
    if (first.lat === last.lat && first.lng === last.lng) return;
    if (allPoints.length >= MAX_POINTS) { setError(`Limite de ${MAX_POINTS} points atteinte pour ce parcours.`); return; }
    recordChange(); userStarted.current = true;
    setPoints([...allPoints, { ...makePoint(first.lat, first.lng, returnMode), closesLoop: true }]);
    setSelectedStage(null); setInsertAfter(null); setError(''); setExported(false);
  };
  const addStage = () => {
    const lastStart = stageRange(allPoints, boundaries, boundaries.length).start;
    if (allPoints.length - lastStart < 2) { setError('Ajoutez au moins deux points à la dernière étape avant de créer la suivante.'); return; }
    recordChange();
    setBoundaries([...boundaries, allPoints[allPoints.length - 1].id]);
    setSelectedStage(boundaries.length + 1);
    setInsertAfter(null);
  };
  useEffect(() => {
    let active = true;
    if (!navigator.geolocation) { setError(locationSentence(0)); return; }
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (!active || userStarted.current) return;
      const position: [number, number] = [coords.latitude, coords.longitude];
      setInitialPosition(position);
    }, failure => {
      if (active && !userStarted.current) setError(locationSentence(failure?.code));
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
    return () => { active = false; };
  }, []);
  // Un point inséré au milieu garde la couleur de la portion qu'il coupe ; en mode retour, un ajout est un retour.
  const returnsAt = (following: Point | undefined) => (returnMode && !insertAfter) || following?.isReturn;
  const add = (lat: number, lng: number) => {
    if (placing) { placeLibraryPoint(placing, lat, lng); return; }
    if (allPoints.length >= MAX_POINTS) { setError(`Limite de ${MAX_POINTS} points atteinte pour ce parcours.`); return; }
    const next = [...points]; const index = insertAfter ? next.findIndex(p => p.id === insertAfter) + 1 : selectedStage !== null && selectedStage < boundaries.length ? next.length - 1 : next.length;
    next.splice(index, 0, makePoint(lat, lng, returnsAt(next[index]))); change(next); setInsertAfter(null);
  };
  const addCheckpoint = (afterIndex: number, lat: number, lng: number) => {
    if (streetView) { openStreetView(lat, lng); return; }
    if (allPoints.length >= MAX_POINTS) { setError(`Limite de ${MAX_POINTS} points atteinte pour ce parcours.`); return; }
    const next = [...points];
    next.splice(afterIndex + 1, 0, makePoint(lat, lng, next[afterIndex + 1]?.isReturn));
    change(next);
    setInsertAfter(null);
  };
  const visited = useMemo(() => visitedPoints(fullRoute?.coordinates ?? [], mandatory), [fullRoute, mandatory]);
  const visitedCount = visited.filter(Boolean).length;
  const focusMandatory = (targets: MandatoryPoint[]) => {
    if (!targets.length) return;
    setFocusTarget(current => ({ bounds: targets.map(t => [t.lat, t.lng] as [number, number]), n: (current?.n ?? 0) + 1 }));
    if (phone) openMapFull();
  };
  const changeLibrary = (next: Collection[]) => {
    try { writeLibrary(storage, next); setLibrary(next); }
    catch { setError('Liste de points non enregistrée : stockage du navigateur indisponible ou plein.'); }
  };
  const toggleCollection = (id: string) => setActiveIds(current => current.includes(id) ? current.filter(x => x !== id) : [...current, id].slice(-50));
  const activeCollections = useMemo(() => library.filter(c => activeIds.includes(c.id)), [library, activeIds]);
  const libraryVisited = useMemo(() => activeCollections.map(c => visitedPoints(fullRoute?.coordinates ?? [], c.points)), [fullRoute, activeCollections]);
  const placeLibraryPoint = (collectionId: string, lat: number, lng: number) => {
    const target = library.find(c => c.id === collectionId);
    if (!target) { setPlacing(null); return; }
    if (target.points.length >= MAX_COLLECTION_POINTS) { setError(`Limite de ${MAX_COLLECTION_POINTS} points atteinte pour cette collection.`); setPlacing(null); return; }
    const created: LibraryPoint = { id: crypto.randomUUID(), name: 'Nouveau point', lat, lng, icon: DEFAULT_ICON };
    changeLibrary(library.map(c => c.id === collectionId ? { ...c, points: [...c.points, created], updatedAt: new Date().toISOString() } : c));
    setActiveIds(current => current.includes(collectionId) ? current : [...current, collectionId]);
    setPlacing(null); setEditPoint({ collectionId, pointId: created.id }); setLibraryOpen(true);
  };
  const moveLibraryPoint = (collectionId: string, pointId: string, lat: number, lng: number) => changeLibrary(library.map(c => c.id === collectionId ? { ...c, updatedAt: new Date().toISOString(), points: c.points.map(p => p.id === pointId ? { ...p, lat, lng } : p) } : c));
  const focusLibrary = (targets: LibraryPoint[]) => focusMandatory(targets as unknown as MandatoryPoint[]);
  const addRemainingLibrary = (collection: Collection, seen: boolean[]) => {
    const remaining = collection.points.filter((_, i) => !seen[i]);
    const room = MAX_POINTS - allPoints.length;
    if (!remaining.length) { setError('Tous les points de cette collection sont déjà sur le parcours.'); return; }
    if (room <= 0) { setError(`Limite de ${MAX_POINTS} points atteinte pour ce parcours.`); return; }
    const next = [...points];
    const index = insertAfter ? next.findIndex(p => p.id === insertAfter) + 1 : selectedStage !== null && selectedStage < boundaries.length ? next.length - 1 : next.length;
    const isReturn = returnsAt(next[index]);
    next.splice(index, 0, ...remaining.slice(0, room).map(m => makePoint(m.lat, m.lng, isReturn))); change(next); setInsertAfter(null);
    if (remaining.length > room) setError(`Limite de ${MAX_POINTS} points atteinte : seuls les ${room} premiers points ont été ajoutés.`);
  };
  const addRemainingMandatory = () => {
    const remaining = mandatory.filter((_, i) => !visited[i]);
    const room = MAX_POINTS - allPoints.length;
    if (!remaining.length) { setError('Tous les points obligatoires sont déjà sur le parcours.'); return; }
    if (room <= 0) { setError(`Limite de ${MAX_POINTS} points atteinte pour ce parcours.`); return; }
    const next = [...points];
    const index = insertAfter ? next.findIndex(p => p.id === insertAfter) + 1 : selectedStage !== null && selectedStage < boundaries.length ? next.length - 1 : next.length;
    const isReturn = returnsAt(next[index]);
    const toAdd = remaining.slice(0, room).map(m => makePoint(m.lat, m.lng, isReturn));
    next.splice(index, 0, ...toAdd); change(next); setInsertAfter(null);
    if (remaining.length > room) setError(`Limite de ${MAX_POINTS} points atteinte : seuls les ${room} premiers points ont été ajoutés.`);
  };
  const removeMandatory = () => {
    if (!window.confirm(`Retirer les ${mandatory.length} points obligatoires de ce parcours ? Le tracé n’est pas modifié.`)) return;
    userStarted.current = true; setMandatory([]); setMandatoryOpen(false);
  };
  const openStreetView = (lat: number, lng: number) => {
    window.open(`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat},${lng}`, '_blank', 'noopener,noreferrer');
    setStreetView(false);
  };
  useEffect(() => {
    setError(''); setExported(false);
    if (allPoints.length < 2) { setResult(null); setBusy(false); return; }
    failedRefresh.current = null;
    const refresh = refreshLegs.current;
    refreshLegs.current = null;
    if (refresh && (refresh.source !== cachedRoute.current || routeKey(refresh.source.activity, refresh.source.points) !== key)) {
      setError('Le parcours a changé. Sélectionnez à nouveau le point.'); setBusy(false); return;
    }
    const recalculate = refresh !== null;
    if (!recalculate) setResult(null);
    if (!recalculate && cachedRoute.current && routeKey(cachedRoute.current.activity, cachedRoute.current.points) === key) { setResult({ key, route: cachedRoute.current.route }); setBusy(false); return; }
    setBusy(true);
    const controller = new AbortController(); let active = true; let stall: ReturnType<typeof setTimeout> | undefined;
    // Le calcul n'est abandonné que s'il ne progresse plus du tout pendant 4 minutes (un très long parcours peut durer bien plus).
    const armStall = () => { clearTimeout(stall); stall = setTimeout(() => { if (active) { failedRefresh.current = refresh; setError('Le service de calcul ne répond plus. Cliquez sur « Réessayer » : les portions déjà calculées sont conservées.'); setBusy(false); controller.abort(); } }, 240_000); };
    const timer = setTimeout(() => {
      armStall(); setProgress(null);
      const report = (done: number, total: number) => {
        if (!active) return;
        armStall();
        setProgress(current => current?.done === done && current.total === total ? current : { done, total });
      };
      const previous = cachedRoute.current?.activity === activity ? cachedRoute.current : undefined;
      const task = refresh
        ? recalculateAroundPoint(allPoints, activity, controller.signal, refresh.source.route, refresh, avoidFastRoads, report)
        : calculateRoute(allPoints, activity, controller.signal, previous, avoidFastRoads, report);
      task.then(route => {
        if (!active || controller.signal.aborted) return;
        cachedRoute.current = { key: routeKey(activity, allPoints, avoidFastRoads), activity, avoidFastRoads, points: allPoints, route };
        setResult({ key, route });
      }).catch(e => {
        if (active && !controller.signal.aborted) {
          failedRefresh.current = refresh;
          setError(e instanceof Error ? e.message : 'Impossible de calculer le parcours.');
        }
      }).finally(() => { clearTimeout(stall); if (active) { setBusy(false); setProgress(null); } });
    }, 400);
    return () => { active = false; clearTimeout(timer); clearTimeout(stall); controller.abort(); };
  }, [key, retry]);
  useEffect(() => { setExported(false); }, [selectedStage]);
  const readGpxFiles = async (files: File[]) => {
    if (files.some(file => file.size > MAX_GPX_BYTES) || files.reduce((sum, file) => sum + file.size, 0) > 2 * MAX_GPX_BYTES) throw new Error('Fichiers trop lourds : 30 Mo par GPX et 60 Mo au total au maximum.');
    return Promise.all(files.map(async file => ({ name: file.name, xml: await file.text() })));
  };
  /** Affiche un tracé importé tel quel : rien n’est recalculé. */
  const showImported = (trace: Trace) => {
    userStarted.current = true; forgetMapRequests();
    cachedRoute.current = { key: routeKey(activity, trace.points, avoidFastRoads), activity, avoidFastRoads, points: trace.points, route: trace.route };
    setPoints(trace.points); setBoundaries(trace.boundaries); setSelectedStage(null); setInsertAfter(null); setReturnMode(false); setResult({ key: routeKey(activity, trace.points), route: trace.route }); setError(''); setExported(false); setBusy(false); setFit(x => x + 1);
  };
  /** Ouvre un nouveau parcours ; plusieurs fichiers deviennent ses étapes. */
  const loadGpx = async (files: File[]) => {
    try {
      const imported = importGpxFiles(await readGpxFiles(files), null);
      if (!leaveCurrent()) return;
      history.current = []; redoHistory.current = [];
      showImported(imported);
      setName(imported.name); setSavedId(null); setSavedMessage(files.length > 1 ? `${imported.added} étapes réunies dans un seul parcours.` : '');
    } catch (e) { setError(e instanceof Error ? e.message : 'Impossible de lire ce fichier GPX.'); }
  };
  /** Ajoute des fichiers GPX comme étapes à la suite du parcours ouvert. */
  const addGpxStages = async (files: File[]) => {
    if (!fullRoute) { setError('Attendez la fin du calcul du parcours avant d’ajouter des étapes.'); return; }
    try {
      const imported = importGpxFiles(await readGpxFiles(files), { points: allPoints, boundaries, route: fullRoute });
      recordChange(); showImported(imported);
      setSavedMessage(imported.added > 1 ? `${imported.added} étapes ajoutées au parcours.` : 'Étape ajoutée au parcours.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Impossible de lire ce fichier GPX.'); }
  };
  const exportRoute = () => {
    if (!route) return;
    const title = name || 'Mon itinéraire';
    const single = selectedStage !== null && boundaries.length > 0;
    const gpx = single ? createGpx(route, `${title} – Étape ${selectedStage + 1}`) : createGpx(route, title, stageRanges(allPoints, boundaries));
    downloadGpx(gpx, name, single ? selectedStage : null); setExported(true);
  };
  // Un parcours supprimé entre-temps (autre onglet) renvoie simplement à l’accueil.
  const sheetEntry = view === 'sheet' ? savedRoutes.find(entry => entry.id === sheetId) ?? null : null;
  return <div className="app">
    <header><a className="brand" href="./" onClick={e => { e.preventDefault(); goHome(); }}><img className="brand-logo" src="./brand/logo-horizontal.svg" alt="HorizonsGPX"/></a><nav><button className={view === 'home' || view === 'sheet' ? 'nav-link nav-current' : 'nav-link'} onClick={() => goHome()}>Mes parcours</button><button className={!home ? 'nav-link nav-current' : 'nav-link'} onClick={() => { if (allPoints.length) { setHome(false); setFit(x => x + 1); } else setNewRouteOpen(true); }}>Créer un itinéraire</button><button className={view === 'catalog' ? 'nav-link nav-current' : 'nav-link'} onClick={openCatalog}>Bibliothèque publique</button><button onClick={() => setHelp(true)}>Comment ça marche <ArrowUpRight size={15}/></button></nav><div className="header-actions"><button type="button" className="report-button" aria-label="Signaler un problème technique" title="Signaler un problème technique" onClick={() => setMessageKind('probleme')}><Bug size={16}/><span>Signaler un problème</span></button>{SUBSCRIPTIONS_ENABLED && plan === 'free' && <button className="upgrade-button" onClick={() => { startCheckout().then(url => { window.location.href = url; }).catch(error => window.alert(error instanceof Error ? error.message : 'Paiement indisponible.')); }}>Passer Pro</button>}<div className="user-menu" ref={menuRef}><button className="user-trigger" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(open => !open)}><span className="avatar">{(user.name || user.email).charAt(0).toUpperCase()}</span><ChevronDown size={15}/></button>{menuOpen && <div className="user-dropdown" role="menu"><div className="user-head"><span className="avatar large">{(user.name || user.email).charAt(0).toUpperCase()}</span><div><b>{user.name || user.email.split('@')[0]}</b><small>{user.email}</small></div></div><button role="menuitem" className="menu-phone" onClick={() => { setMenuOpen(false); openCatalog(); }}>Bibliothèque publique</button><button role="menuitem" onClick={() => { setMenuOpen(false); setAccountOpen(true); }}>Mon espace</button><button role="menuitem" onClick={() => { setMenuOpen(false); setSavedOpen(true); setSavedMessage(''); }}>Mes parcours créés</button><button role="menuitem" onClick={() => { setMenuOpen(false); setMessageKind('suggestion'); }}>Suggérer une amélioration</button><button role="menuitem" onClick={() => { setMenuOpen(false); saveCurrent(); onSignOut(); }}>Déconnexion</button></div>}</div></div></header>
    {view === 'catalog' ? <CatalogScreen userId={userId} saved={savedRoutes} library={library} onHome={goHome} onEditRoute={source => openSaved(copyFromCatalog(source))} onEditList={copyListFromCatalog}/> : sheetEntry ? <RouteSheet key={sheetEntry.id} entry={sheetEntry} onBack={goHome} onEdit={() => openSaved(sheetEntry)}/> : home ? <HomeScreen folders={folders} onCreateFolder={createFolder} onDeleteFolder={deleteFolder} onMove={movePersonalItem} firstName={(user.name || user.email.split('@')[0]).split(' ')[0]} routes={savedRoutes} draft={allPoints.length ? { name, activity, points: allPoints.length } : null} plan={plan} onNew={() => setNewRouteOpen(true)} onOpen={openSheet} onResume={() => { setHome(false); setFit(x => x + 1); }} onDelete={deleteSaved} onFavorite={switchFavorite} library={library} onOpenList={id => { setLibraryTarget(id); setLibraryOpen(true); }}/> : <main>
      <aside className="sidebar">
        <div className="intro"><label className="name-label" htmlFor="route-name">Nom du parcours</label><input id="route-name" className="route-name" value={name} maxLength={100} onChange={e => setName(e.target.value)}/>
          <div className="route-stats" aria-live="polite"><div className="stat-card"><span>{selectedStage === null ? 'Distance totale' : `Distance étape ${selectedStage + 1}`}</span><strong>{route ? (route.distance / 1000).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—'} <small>km</small></strong></div><div className="stat-card"><span>Dénivelé positif</span><strong>{route && elevation?.route === route && elevation.ascent !== null ? `+${elevation.ascent.toLocaleString('fr-FR')}` : '—'} <small>m</small></strong><small>{route && elevation?.route === route && elevation.failed ? 'Altitude indisponible' : route && (elevation?.route !== route || elevation.ascent === null) ? 'Calcul…' : route ? 'Estimation' : 'En attente'}</small></div></div>
        </div>
        <section className="planner">
          <div className="activity-label">Type de vélo</div><div className="current-activity"><ActivityIcon activity={activity}/><span>{activity === 'road' ? 'Route' : activity === 'gravel' ? 'Gravel' : 'VTT'}</span></div>
          <label className="road-filter"><input type="checkbox" checked={avoidFastRoads} onChange={e => { redoHistory.current = []; setAvoidFastRoads(e.target.checked); }}/><span><strong>Éviter les routes rapides</strong><small>S’applique aux prochaines portions créées ou modifiées. Certaines routes rapides peuvent rester nécessaires.</small></span></label>
          {avoidFastRoads && route && <p className="road-filter-result" role="status">{route.legMajorRoadMetres?.length === route.legs.length && route.legMajorRoadMetres.every((value): value is number => value !== null) ? `${Math.round(route.legMajorRoadMetres.reduce((sum, value) => sum + value, 0)).toLocaleString('fr-FR')} m de routes rapides ou grands axes détectés.` : 'Certaines portions n’ont pas été analysées : le total des routes rapides est inconnu.'}</p>}
          <div className="points-heading"><h2><button type="button" className="points-toggle" aria-expanded={pointsOpen} aria-controls="points-body" onClick={() => setPointsOpen(open => !open)}>Points de passage <span>{points.length.toString().padStart(2, '0')}</span><ChevronDown className="points-chevron" size={16}/></button></h2></div>
          <div id="points-body" className={`points-body${pointsOpen ? ' open' : ''}`}>{points.length === 0 ? <div className="empty-points"><div className="point-line"><span className="point-circle start"/><div><strong>Votre point de départ</strong><small>{phone ? 'Touchez « Éditer mon tracé » pour commencer' : 'Cliquez sur la carte pour commencer'}</small></div></div><div className="point-line muted"><span className="point-circle"/><div><strong>Et ensuite, où allez-vous ?</strong><small>Ajoutez votre prochaine étape</small></div></div></div> : <ol className="point-list">{points.map((p, i) => <li key={p.id}><span className={`number ${i === 0 ? 'start' : ''}`}>{i + 1}</span><div><strong>{pointLabel(p, i, points.length, boundaries, allPoints)}</strong><small>{p.lat.toFixed(5)}, {p.lng.toFixed(5)}</small></div><button className="icon-button" title="Insérer un point après" disabled={boundaries.includes(p.id)} aria-label={`Insérer après le point ${i + 1}`} onClick={() => { setInsertAfter(p.id); if (phone) openMapFull(); }}><Plus size={16}/></button><button className="icon-button" disabled={boundaries.includes(p.id) || p.startsNewStage} title={boundaries.includes(p.id) || p.startsNewStage ? "Déplacez ce point pour ajuster l’étape" : "Supprimer ce point"} aria-label={`Supprimer le point ${i + 1}`} onClick={() => { change(points.filter(x => x.id !== p.id)); setInsertAfter(null); }}><X size={16}/></button></li>)}</ol>}</div>
          <div className="point-tip"><MapPin size={15}/><span>{phone && !insertAfter ? 'Touchez « Éditer mon tracé » pour ajouter ou déplacer des points.' : insertAfter ? 'Cliquez sur la carte pour insérer un checkpoint.' : returnMode ? 'Mode retour : cliquez sur le trait orange pour le modifier ; ailleurs, même sur l’aller, le parcours se prolonge.' : route ? 'Cliquez directement sur le tracé pour ajouter un checkpoint.' : 'Cliquez sur la carte pour ajouter un point.'}</span>{insertAfter && <button className="icon-button" aria-label="Annuler l’insertion" onClick={() => setInsertAfter(null)}><X size={14}/></button>}</div>
          {allPoints.length > 0 && <button className="clear-button" onClick={() => { recordChange(); userStarted.current = true; setPoints([]); setBoundaries([]); setSavedId(null); setSavedMessage(''); setSelectedStage(null); setInsertAfter(null); setReturnMode(false); }}><Trash2 size={13}/> Effacer le parcours</button>}
        </section>
        <section className="library-section" aria-label="Mes points clés"><div className="library-head"><span>📍 Mes points clés</span><button onClick={() => setLibraryOpen(true)}>{library.length ? 'Ouvrir' : 'Ajouter'}</button></div>{activeCollections.length > 0 ? <ul className="library-active">{activeCollections.map((c, i) => { const seen = libraryVisited[i] ?? []; const done = seen.filter(Boolean).length; return <li key={c.id}><span>{[...new Set(c.points.map(p => p.icon))][0] ?? '📂'}</span><div><strong>{c.name}</strong><small>{c.points.length} point{c.points.length > 1 ? 's' : ''} sur la carte</small></div>{done < c.points.length && <button className="la-add" title="Ajouter ces points à votre tracé" onClick={() => addRemainingLibrary(c, seen)}>Ajouter au tracé</button>}<button className="la-x" aria-label={`Retirer ${c.name} de la carte`} title="Retirer de la carte" onClick={() => toggleCollection(c.id)}><X size={14}/></button></li>; })}</ul> : <p className="library-hint">{library.length ? 'Rien n’est affiché sur la carte. Ouvrez « Mes points clés » pour choisir une liste.' : 'Cols, points de vue, ravitaillements… Importez un fichier KMZ ou créez votre liste.'}</p>}</section>
        {mandatory.length > 0 && <section className="mandatory-section" aria-label="Points obligatoires"><button type="button" className="mandatory-toggle" aria-expanded={mandatoryOpen} onClick={() => setMandatoryOpen(open => !open)}><Flag size={15}/> Points obligatoires <span>{visitedCount}/{mandatory.length}</span><ChevronDown size={16} className="points-chevron"/></button>{mandatoryOpen && <><div className="mandatory-actions"><button onClick={addRemainingMandatory}>Ajouter les points restants au tracé</button><button onClick={() => focusMandatory(mandatory)}>Voir tous</button><button onClick={removeMandatory}>Retirer</button></div><ol className="mandatory-list">{mandatory.map((m, i) => <li key={m.id} className={visited[i] ? 'done' : ''}><button className="mandatory-name" onClick={() => focusMandatory([m])}><span className="mstate">{visited[i] ? <Check size={14}/> : <Flag size={14}/>}</span><span><strong>{m.name}</strong>{m.description && <small>{m.description}</small>}</span></button><button className="icon-button" disabled={visited[i] || allPoints.length >= MAX_POINTS} title="Ajouter au parcours" aria-label={`Ajouter ${m.name} au parcours`} onClick={() => add(m.lat, m.lng)}><Plus size={16}/></button></li>)}</ol></>}</section>}
        <button className="edit-map-button" onClick={openMapFull}><Pencil size={16}/> Éditer mon tracé</button>
        <div className="summary"><div className="save-actions"><button disabled={!allPoints.length} onClick={() => saveRoute()}><Save size={16}/> Enregistrer</button><button onClick={() => { setSavedOpen(true); setSavedMessage(''); }}><FolderOpen size={16}/> Mes parcours ({savedRoutes.length})</button></div><button className="import-button" onClick={() => setNewRouteOpen(true)}><Plus size={16}/> Nouveau tracé</button><p className={syncStatus === 'synced' ? 'storage-notice' : 'storage-warning'} role="status">{syncStatus === 'synced' ? 'Synchronisé avec votre compte.' : syncStatus === 'saving' ? 'Synchronisation en cours…' : 'Hors connexion : modifications conservées sur cet appareil, en attente de synchronisation.'}</p>{storageMessage && <p className="storage-warning" role="alert">{storageMessage}</p>}{autoState === 'error' && !storageMessage && <p className="storage-warning" role="alert">Parcours non enregistré : le stockage de ce navigateur est indisponible ou plein.</p>}{savedMessage && <p className="storage-notice" role="status">{savedMessage}</p>}<input ref={fileInput} type="file" multiple accept=".gpx,application/gpx+xml,application/xml,text/xml" hidden onChange={e => { const files = Array.from(e.currentTarget.files ?? []); e.currentTarget.value = ''; if (files.length) void loadGpx(files); }}/><button className="import-button" onClick={() => fileInput.current?.click()}><Upload size={16}/> Importer un ou plusieurs GPX</button>{allPoints.length >= 2 && <><input ref={stageInput} type="file" multiple accept=".gpx,application/gpx+xml,application/xml,text/xml" hidden onChange={e => { const files = Array.from(e.currentTarget.files ?? []); e.currentTarget.value = ''; if (files.length) void addGpxStages(files); }}/><button className="import-button" disabled={!fullRoute || busy} onClick={() => stageInput.current?.click()}><Plus size={16}/> Ajouter des GPX en étapes</button></>}<button className="export-button" disabled={!route || busy} onClick={exportRoute}>{busy ? <LoaderCircle size={18} className="spin"/> : exported ? <Check size={18}/> : <Download size={18}/>} {exported ? 'GPX téléchargé' : selectedStage === null ? 'Exporter tout le parcours' : `Exporter l’étape ${selectedStage + 1}`}<span>.gpx</span></button><p className="export-note">{selectedStage === null && boundaries.length > 0 ? `Un seul fichier GPX contenant vos ${boundaries.length + 1} étapes.` : 'Emportez votre trace sur votre GPS ou votre app.'}</p></div>
        <button type="button" className="feedback-link" onClick={() => setMessageKind('suggestion')}>Une idée ou un problème ? Écrivez-nous</button>
        <footer><img className="footer-logo" src="./brand/logo-icone.svg" alt=""/> Moins d’écran. Plus de grand air.</footer>
      </aside>
      {(!phone || mapFull) && <section className={`map-panel${mapFull ? ' fullscreen' : ''}`} aria-label="Carte de création d’itinéraire">
        {mapFull && <><button className="map-close" onClick={closeMapFull}><X size={16}/> Terminer</button><div className="map-fs-distance" aria-live="polite">{route ? `${(route.distance / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} km` : '— km'}</div><div className="rotate-hint"><span>Tournez votre téléphone en mode paysage pour une vue plus large.</span></div></>}
        <div className="stage-tabs" aria-label="Étapes du parcours"><button className={selectedStage === null ? 'active' : ''} aria-pressed={selectedStage === null} onClick={() => { setSelectedStage(null); setInsertAfter(null); }}>Toutes les étapes</button>{Array.from({ length: boundaries.length + 1 }, (_, i) => <button key={i} className={selectedStage === i ? 'active' : ''} aria-pressed={selectedStage === i} onClick={() => { setSelectedStage(i); setInsertAfter(null); }}>Étape {i + 1}</button>)}<button onClick={addStage} aria-label="Ajouter une étape">+ Étape</button></div>
        <div className="map-edit-controls" role="group" aria-label="Modifier le parcours"><button onClick={undo} disabled={!history.current.length} aria-label="Annuler la dernière modification" title="Annuler"><Undo2 size={19}/></button><button onClick={redo} disabled={!redoHistory.current.length} aria-label="Rétablir la modification annulée" title="Rétablir"><Redo2 size={19}/></button><button className="finish-loop" onClick={finishLoop} disabled={allPoints.length < 2 || (allPoints[0].lat === allPoints[allPoints.length - 1].lat && allPoints[0].lng === allPoints[allPoints.length - 1].lng)} title="Revenir au départ"><RotateCcw size={16}/> Fermer la boucle</button><button className="return-mode" aria-pressed={returnMode} onClick={() => { setReturnMode(value => !value); setInsertAfter(null); }} disabled={!returnMode && allPoints.length < 2} title={returnMode ? 'Quitter le mode retour' : 'Tracer et modifier le retour sans ajouter de point sur l’aller'}><CornerUpLeft size={16}/> Mode retour</button></div>
        <div className="map-stage">
        {placing && <div className="placing-banner" role="status"><span>Cliquez sur la carte pour placer le point</span><button onClick={() => setPlacing(null)}>Annuler</button></div>}
        <MapContainer center={[45.899, 6.129]} zoom={13} zoomControl={false} doubleClickZoom={false} className="map" preferCanvas>{baseLayer === 'latin' && !latinFailed ? <LatinBaseLayer key="latin" onFail={() => setLatinFailed(true)}/> : <TileLayer key="osm" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"/>}<MapActions points={points} whole={route?.coordinates ?? (selectedStage === null && cachedRoute.current && routeKey(cachedRoute.current.activity, cachedRoute.current.points) === key ? cachedRoute.current.route.coordinates : null)} onFocusDone={() => setFocusTarget(null)} onLocateDone={() => setLocate(0)} onPositionDone={() => setInitialPosition(null)} add={add} legs={editableLegs(points, route?.legs ?? [], returnMode)} onLegClick={(i, lat, lng) => { if (placing) placeLibraryPoint(placing, lat, lng); else addCheckpoint(i, lat, lng); }} focus={focusTarget && { bounds: focusTarget.bounds, n: focusTarget.n }} fit={fit} locate={locate} onError={setError} initialPosition={initialPosition} streetView={streetView} onStreetView={openStreetView}/><ZoomButtons/><ZoomWatcher onZoom={setZoom}/><LibraryMarkers collections={activeCollections} zoom={zoom} onAdd={add} onEdit={(collectionId, pointId) => { setEditPoint({ collectionId, pointId }); setLibraryOpen(true); }} onMove={moveLibraryPoint}/>{hoverPoint && <CircleMarker center={hoverPoint} radius={11} interactive={false} pathOptions={{ color: '#fff', weight: 3, fillColor: '#f97316', fillOpacity: 1 }}/>}{route && <RouteLines key={selectedStage ?? 'all'} sections={sections}/>}{mandatory.map((m, i) => <Marker key={m.id} position={[m.lat, m.lng]} icon={mandatoryIcon(zoom, visited[i])} zIndexOffset={-200}><Tooltip direction="top" offset={[0, -12]}>{m.name}</Tooltip><Popup><strong>{m.name}</strong><p>{visited[i] ? 'Point obligatoire : le tracé passe ici.' : 'Point obligatoire : le tracé n’y passe pas encore.'}{m.description ? ` ${m.description}` : ''}</p><button disabled={visited[i]} onClick={() => add(m.lat, m.lng)}>Ajouter au parcours</button></Popup></Marker>)}{selectedPath && <Polyline positions={selectedPath} interactive={false} pathOptions={{ color: '#f97316', weight: 8, opacity: 0.95 }}/>}{points.map((p, i) => <Marker key={p.id} position={[p.lat, p.lng]} draggable icon={waypointIcon(i + 1, zoom)} eventHandlers={{ dragend: e => { const position = e.target.getLatLng(); change(points.map(x => x.id === p.id ? { ...x, lat: position.lat, lng: position.lng } : x)); } }}><Popup><strong>{pointLabel(p, i, points.length, boundaries, allPoints)}</strong><p>{boundaries.includes(p.id) ? (selectedStage === boundaries.indexOf(p.id) + 1 ? "Déplacez le départ : l’arrivée précédente restera à sa position." : "Déplacez l’arrivée : le départ suivant restera à sa position.") : p.startsNewStage ? "Déplacez le départ de cette étape indépendamment." : "Déplacez ce point pour forcer le parcours à passer par ici."}</p>{fullRoute?.legDistances && adjacentLegs(points, i).length > 0 && <button disabled={busy} type="button" style={{ display: 'block', marginBottom: 8 }} onClick={e => { e.stopPropagation(); recalculateAround(start + i); }}>Recalculer autour de ce point<small style={{display: 'block', marginTop: 4}}>{adjacentLegs(points, i).map(n => `${n + 1} → ${n + 2}`).join(' et ')} uniquement</small></button>}<button disabled={boundaries.includes(p.id) || p.startsNewStage} onClick={e => { e.stopPropagation(); change(points.filter(x => x.id !== p.id)); }}>Supprimer ce point</button></Popup></Marker>)}</MapContainer>
        <button className={`street-button ${streetView ? "active" : ""}`} aria-label="Ouvrir Street View" aria-pressed={streetView} title="Voir une route dans Google Street View" onClick={() => setStreetView(value => !value)}><PersonStanding size={20}/></button><div className="map-tools"><button aria-label="Afficher tout le parcours" title="Afficher le parcours" disabled={!points.length} onClick={() => setFit(x => x + 1)}><Expand size={19}/></button><button aria-label="Me localiser" title="Me localiser" onClick={() => setLocate(x => x + 1)}><LocateFixed size={20}/></button></div>
        <div className="map-instruction"><span className="instruction-icon"><Plus size={18}/></span><span>{streetView ? 'Cliquez sur la route à voir dans Street View.' : points.length === 0 ? 'Tout commence par un premier point.' : insertAfter ? 'Choisissez la position de votre nouveau checkpoint.' : returnMode ? 'Mode retour activé.' : route ? 'Cliquez sur le tracé pour ajouter un checkpoint.' : 'Ajoutez un point ou déplacez vos étapes.'}<small>{streetView ? 'La vue s’ouvrira dans Google Maps' : points.length === 0 ? 'Cliquez où votre aventure commence' : returnMode && !insertAfter ? 'Sur l’orange : ajoutez un point. Ailleurs : prolongez' : route ? 'Déplacez-le pour imposer le chemin souhaité' : 'Le parcours s’adapte automatiquement'}</small></span>{points.length === 0 && !streetView && <ArrowDown size={17}/>}</div>
        <button type="button" className="map-layer" aria-label="Changer le fond de carte" title="Changer le fond de carte" onClick={() => setBaseLayer(layer => layer === 'latin' ? 'osm' : 'latin')}><span className="layer-preview"/> {baseLayer === 'latin' && !latinFailed ? 'Noms internationaux' : 'OpenStreetMap (noms locaux)'} <ChevronDown size={12}/></button>
        {(busy || error) && <div className={`route-status ${error ? 'error' : ''}`} role={error ? 'alert' : 'status'}>{busy && !error ? <><LoaderCircle className="spin" size={17}/> {progress && progress.total > 1 ? `Calcul en cours… ${Math.min(progress.done, progress.total)}/${progress.total} portions` : 'Recherche du meilleur chemin…'}</> : <><Info size={18}/><span>{error}</span>{points.length >= 2 && <button onClick={() => { refreshLegs.current = failedRefresh.current; setRetry(x => x + 1); }}>Réessayer</button>}</>}</div>}
        </div>
        {!phone && <ElevationProfile route={route} onHover={setHoverPoint} onSelect={setSelectedPath} onRecalculate={() => { cachedRoute.current = null; setRetry(x => x + 1); }}/>}
      </section>}
    </main>}
    {libraryOpen && <PointLibrary library={library} onChange={changeLibrary} activeIds={activeIds} onToggle={toggleCollection} onClose={() => { setLibraryOpen(false); setEditPoint(null); setLibraryTarget(null); }} initialCollection={libraryTarget} showToggle={!home} onPlace={id => { setPlacing(id); setLibraryOpen(false); setEditPoint(null); setHome(false); if (phone) openMapFull(); }} onFocus={focusLibrary} initialEdit={editPoint}/>}
    {confirmDelete && <ConfirmDialog title={`Supprimer « ${confirmDelete.snapshot.name || 'Sans nom'} » ?`} message="Ce parcours sera définitivement supprimé de votre compte. Cette action est irréversible." onConfirm={() => performDeleteSaved(confirmDelete)} onCancel={() => setConfirmDelete(null)}/>}
    {settled && (welcomeDue || (showBeta && !home)) && !newRouteOpen && !libraryOpen && !placing && !help && !accountOpen && !savedOpen && !messageKind && !confirmDelete && <BetaNotice closeLabel={home ? 'Continuer' : 'Continuer à tracer'} onClose={closeNotice} onReport={() => { closeNotice(); setMessageKind('probleme'); }}/>}
    {messageKind === 'probleme' && <MessageDialog icon={<Bug size={22}/>} title="Signaler un problème technique" text="Quelque chose ne fonctionne pas ? Décrivez ce qui s’est passé. La page et le type de navigateur sont joints à votre message." kind="probleme" sender={user} placeholder="Ce qui ne fonctionne pas, et ce que vous faisiez juste avant…" closeLabel="Annuler" onClose={() => setMessageKind(null)}/>}
    {messageKind === 'suggestion' && <MessageDialog icon={<Lightbulb size={22}/>} title="Suggérer une amélioration" text="Qu’aimeriez-vous voir amélioré sur HorizonsGPX ?" kind="suggestion" sender={user} placeholder="Votre idée…" closeLabel="Annuler" onClose={() => setMessageKind(null)}/>}
    {newRouteOpen && <NewRouteModal onClose={() => setNewRouteOpen(false)} onCreate={createRoute}/>}
    {accountOpen && <AccountPanel user={user} plan={plan} savedCount={savedRoutes.length} onClose={() => setAccountOpen(false)} onDelete={onDeleteAccount}/>}
    {savedOpen && <div className="modal-backdrop" onClick={() => setSavedOpen(false)}><div className="help-modal saved-modal" role="dialog" aria-modal="true" aria-label="Mes parcours enregistrés" onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === 'Escape') setSavedOpen(false); }}><button autoFocus className="modal-close icon-button" aria-label="Fermer" onClick={() => setSavedOpen(false)}><X/></button><span className="eyebrow">MON COMPTE</span><h2>Mes parcours</h2><p>Votre brouillon est enregistré automatiquement. Retrouvez ici vos parcours enregistrés.</p>{savedRoutes.length === 0 ? <p>Aucun parcours enregistré pour le moment.</p> : <ul className="saved-list">{savedRoutes.map(entry => <li key={entry.id}><button className="saved-open" onClick={() => openSheet(entry)}><strong>{entry.snapshot.name || 'Sans nom'}</strong><small>{new Date(entry.updatedAt).toLocaleString('fr-FR')} · {entry.snapshot.boundaries.length + 1} étape{entry.snapshot.boundaries.length ? 's' : ''}</small></button><button className="icon-button" aria-label={`Supprimer ${entry.snapshot.name || 'ce parcours'}`} onClick={() => deleteSaved(entry)}><Trash2 size={17}/></button></li>)}</ul>}{allPoints.length > 0 && <button className="import-button" onClick={() => saveRoute(true)}><Save size={16}/> Enregistrer une copie du parcours actuel</button>}{savedMessage && <p className="storage-notice" role="status">{savedMessage}</p>}<div className="backup-actions"><input ref={backupInput} type="file" accept=".json,application/json" hidden onChange={e => { const file = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (file) void uploadBackup(file); }}/><button onClick={downloadBackup} disabled={!allPoints.length && !savedRoutes.length}>Télécharger mes sauvegardes</button><button onClick={() => backupInput.current?.click()}>Restaurer une sauvegarde</button></div><div className="help-note">Le fichier de sauvegarde contient tous vos parcours et votre brouillon. Conservez-le dans un endroit privé.</div></div></div>}
    {help && <div className="modal-backdrop" onClick={() => setHelp(false)}><div className="help-modal" role="dialog" aria-modal="true" aria-label="Comment ça marche" onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === 'Escape') setHelp(false); }}><button autoFocus className="modal-close icon-button" aria-label="Fermer l’aide" onClick={() => setHelp(false)}><X/></button><span className="eyebrow">DU PREMIER POINT AU GRAND AIR</span><h2>Votre aventure en 3 étapes.</h2><p><b>01 · Tracez.</b> Choisissez votre activité et cliquez sur la carte pour placer le départ, les étapes et l’arrivée.</p><p><b>02 · Ajustez.</b> Cliquez directement sur la ligne verte pour créer un checkpoint, puis faites-le glisser afin d’imposer la route ou le chemin souhaité. Le bouton + d’un point permet aussi d’en insérer un après celui-ci ; × le supprime. Pour revenir par des routes déjà tracées, activez « Mode retour » : vos clics prolongent alors le parcours sans modifier l’aller, et le retour s’affiche en orange. Cliquez sur le trait orange pour y ajouter un point, puis faites-le glisser.</p><p><b>03 · Partez.</b> Exportez le GPX pour l’ouvrir dans votre GPS ou votre application sportive.</p><div className="help-note">Le calcul repose sur les données OpenStreetMap. Vérifiez l’accès et les conditions sur le terrain. Votre brouillon et vos parcours sont synchronisés avec votre compte.</div></div></div>}
  </div>;
}
