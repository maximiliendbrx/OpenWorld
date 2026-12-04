import { useMemo, useState } from 'react';
import { ArrowLeft, Download, Pencil } from 'lucide-react';
import { downloadGpx } from './download';
import { ActivityIcon } from './NewRouteModal';
import RouteDetails, { RouteFigures } from './RouteDetails';
import ShareImageButton from './ShareImageButton';
import { computedRoute, stagesOf, totalStats } from './routeStats';
import { createGpx } from './routing';
import { stageRanges } from './stages';
import type { SavedRoute } from './storage';

/** Fiche d’un parcours enregistré : on le consulte ici, et « Modifier » ouvre l’éditeur. */
export default function RouteSheet({ entry, onBack, onEdit }: { entry: SavedRoute; onBack: () => void; onEdit: () => void }) {
  const { snapshot } = entry;
  const name = snapshot.name || 'Sans nom';
  const route = useMemo(() => computedRoute(snapshot), [snapshot]);
  const figures = useMemo(() => route ? totalStats(route, stagesOf(route, snapshot.points, snapshot.boundaries)) : null, [route, snapshot]);
  const stages = snapshot.boundaries.length + 1;
  const [shown, setShown] = useState<number | null>(null);
  return <main className="home catalog" aria-label="Fiche du parcours"><div className="home-inner catalog-view">
    <button type="button" className="catalog-back" onClick={onBack}><ArrowLeft size={15}/> Mes parcours</button>
    <div className="catalog-view-head"><span className="home-activity"><ActivityIcon activity={snapshot.activity} size={15}/> {snapshot.activity === 'road' ? 'Route' : snapshot.activity === 'gravel' ? 'Gravel' : 'VTT'}</span><h1>{name}</h1>
      <p className="catalog-stats">{figures && <RouteFigures stats={figures}/>}<span>{stages} étape{stages > 1 ? 's' : ''}</span></p>
      <small className="sheet-date">Modifié le {new Date(entry.updatedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}</small></div>
    <div className="catalog-actions sheet-actions">
      <button type="button" className="catalog-primary" onClick={onEdit}><Pencil size={16}/> Modifier le parcours</button>
      {route && <button type="button" className="catalog-button" onClick={() => downloadGpx(createGpx(route, name, stageRanges(snapshot.points, snapshot.boundaries)), name)}><Download size={16}/> Télécharger le GPX</button>}
      {route && <ShareImageButton stage={shown} name={name} activity={snapshot.activity} points={snapshot.points} boundaries={snapshot.boundaries} route={route}/>}
    </div>
    {route ? <RouteDetails name={name} activity={snapshot.activity} onStageChange={setShown} points={snapshot.points} boundaries={snapshot.boundaries} route={route}/>
      : <p className="home-empty">{snapshot.points.length < 2 ? 'Ce parcours n’a pas encore de tracé.' : 'Le tracé de ce parcours n’est pas encore calculé.'} Cliquez sur « Modifier le parcours » pour le compléter.</p>}
  </div></main>;
}
