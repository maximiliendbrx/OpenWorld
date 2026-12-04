import { useEffect, useState } from 'react';
import { ArrowLeft, Download, LoaderCircle, Lock, Pencil } from 'lucide-react';
import { readCatalogSnapshot, type CatalogRoute } from './catalog';
import { readCatalogRoute } from './catalogBackend';
import { downloadGpx } from './download';
import { ActivityIcon } from './NewRouteModal';
import RouteDetails from './RouteDetails';
import ShareImageButton from './ShareImageButton';
import { createGpx } from './routing';
import { stageRanges } from './stages';
import type { Snapshot } from './storage';

export const activityLabel = (activity: CatalogRoute['activity']) => activity === 'road' ? 'Route' : activity === 'gravel' ? 'Gravel' : 'VTT';
export const kilometres = (metres: number) => (metres / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 });

/** Un parcours de la bibliothèque : l’original se consulte et se télécharge ; « Modifier » travaille sur une copie. */
export default function CatalogRouteView({ item, onBack, onEdit }: { item: CatalogRoute; onBack: () => void; onEdit: (snapshot: Snapshot) => void }) {
  const [snapshot, setSnapshot] = useState<ReturnType<typeof readCatalogSnapshot> | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [copyError, setCopyError] = useState('');
  const [shown, setShown] = useState<number | null>(null);
  useEffect(() => {
    let active = true;
    setError(''); setSnapshot(null); setShown(null);
    readCatalogRoute(item.id)
      .then(value => { if (active) setSnapshot(readCatalogSnapshot(value)); })
      .catch(() => { if (active) setError('Impossible d’ouvrir ce parcours. Vérifiez votre connexion.'); });
    return () => { active = false; };
  }, [item.id, attempt]);
  const route = snapshot?.cached.route ?? null;
  const download = () => { if (route && snapshot) downloadGpx(createGpx(route, item.name, stageRanges(snapshot.points, snapshot.boundaries)), item.name); };
  const edit = () => {
    if (!snapshot) return;
    setCopyError('');
    try { onEdit({ ...snapshot, name: item.name }); }
    catch (e) { setCopyError(e instanceof Error ? e.message : 'Copie impossible.'); }
  };
  return <div className="home-inner catalog-view">
    <button type="button" className="catalog-back" onClick={onBack}><ArrowLeft size={15}/> Retour au dossier</button>
    <div className="catalog-view-head"><span className="home-activity"><ActivityIcon activity={item.activity} size={15}/> {activityLabel(item.activity)}</span><h1>{item.name}</h1>
      <p className="catalog-stats"><span><b>{kilometres(item.distance)}</b> km</span><span>{item.ascent !== null ? <>▲ <b>{item.ascent.toLocaleString('fr-FR')}</b> m</> : 'Dénivelé non fourni'}</span><span>{item.stages} étape{item.stages > 1 ? 's' : ''}</span></p></div>
    {error ? <p className="home-empty" role="alert">{error} <button type="button" className="catalog-button" onClick={() => setAttempt(n => n + 1)}>Réessayer</button></p>
      : !route ? <p className="home-empty" role="status"><LoaderCircle className="spin" size={17}/> Chargement du tracé…</p>
      : <>
        <RouteDetails name={item.name} activity={item.activity} onStageChange={setShown} points={snapshot!.points} boundaries={snapshot!.boundaries} route={route}/>
        <div className="catalog-actions">
          <button type="button" className="catalog-primary" onClick={edit}><Pencil size={16}/> Modifier dans mes parcours</button>
          <button type="button" className="catalog-button" onClick={download}><Download size={16}/> Télécharger le GPX</button>
          <ShareImageButton stage={shown} name={item.name} activity={item.activity} points={snapshot!.points} boundaries={snapshot!.boundaries} route={route}/>
        </div>
        {copyError && <p className="catalog-error" role="alert">{copyError}</p>}
        <p className="catalog-lock"><Lock size={13}/> L’original reste intact : « Modifier » en enregistre une copie dans « Mes parcours ».</p>
      </>}
  </div>;
}
