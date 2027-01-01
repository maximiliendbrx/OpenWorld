import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { CircleMarker, Marker, Polyline, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import { Check, Undo2, X } from 'lucide-react';
import { stageRanges } from './stages';
import { editBoundary, separateStart, stageDistances, type StageDraft } from './stageEdit';

const colors = ['#17654a', '#b9501d', '#325aa8', '#844896'];

// Ne proposer que les points déjà présents sur la trace, sans en créer.
function nearest(map: L.Map, draft: StageDraft, at: L.LatLng) {
  const pos = map.project(at);
  let best: string | undefined;
  let gap = 22;
  draft.route.legs.forEach((line, i) => {
    const end = line.at(-1);
    if (!end || i === draft.route.legs.length - 1) return;
    const d = pos.distanceTo(map.project(end));
    if (d < gap) {
      best = draft.points[i+1].id;
      gap = d;
    }
  });
  return best;
}

export default function StageEditor({ initial, close }: { initial: StageDraft; close: (boundaries?: string[]) => void }) {
  const [history, setHistory] = useState([initial]);
  const draft = history[history.length - 1];
  const [moving, select] = useState<string | null>(null);
  const [error, warn] = useState('');
  const apply = (id: string | null, at?: L.LatLng) => {
    const cut = at && nearest(map, draft, at);
    if (at && !cut) { warn('Sélectionnez un point existant sur le tracé.'); return; }
    try {
      const next = editBoundary(draft, id, cut);
      setHistory([...history.slice(-19), next]);
      select(null); warn('');
    } catch (e) { warn((e as Error).message); }
  };
  const map = useMapEvents({ click: e => apply(moving, e.latlng) });
  const distances = useMemo(() => stageDistances(draft), [draft]);
  const lines = useMemo(() => stageRanges(draft.points, draft.boundaries).map(({start, end}) =>
    draft.route.legs.slice(start, end).flatMap((line, i) => i ? line.slice(1) : line)), [draft]);
  const host = map.getContainer().parentElement!;
  return <>
    {lines.map((line, i) => line.length > 1 && <Polyline key={i} positions={line} interactive={false} pathOptions={{color:colors[i%colors.length],weight:5,opacity:1}}/>)}
    {draft.route.legs.map((leg, i) => {
      const end = leg.at(-1);
      const id = draft.points[i+1].id;
      if (!end || i === draft.route.legs.length - 1 || draft.boundaries.includes(id)) return null;
      return <CircleMarker key={id} center={end} radius={5} interactive={false}
        pathOptions={{ color:'#24533d', weight:2, fillColor:'white', fillOpacity:1 }}/>;
    })}
    {draft.boundaries.map((id, i) => {
      const end = draft.points.findIndex(p => p.id === id);
      const position = draft.route.legs[end - 1]?.at(-1);
      if (!position) return null;
      const fixed = separateStart(draft, id);
      const title = `Fin de l’étape ${i+1}`;
      return <Marker key={id} position={position} title={title} alt={title} draggable={!fixed}
        icon={L.divIcon({className: 'stage-pin-edit' + (id === moving ? ' selected' : ''), iconSize:[36,36],
          html:`<span style="background:${fixed ? '#616a73' : colors[i%colors.length]}">${i+1}</span>`})}
        eventHandlers={{
          click: () => { select(fixed || moving === id ? null : id); warn(fixed ? 'Arrivée et départ séparés. Cette coupure reste fixe.' : ''); },
          dragend: e => { const at = e.target.getLatLng(); e.target.setLatLng(position); apply(id, at); },
        }}/>;
    })}
    {createPortal(<>
      <div className="stage-edit-head">
        <div className="stage-edit-actions">
          <button onClick={() => close()}><X size={15}/> Annuler</button>
          <button aria-label="Annuler la dernière limite" disabled={history.length < 2} onClick={() => {setHistory(history.slice(0,-1)); select(null); warn('');}}><Undo2 size={16}/></button>
          <button className="stage-apply" onClick={() => close(history.length > 1 ? draft.boundaries : undefined)}><Check size={16}/> Valider</button>
        </div>
        <div className="stage-counts" aria-label="Distances des étapes">{distances.map((d,i) => <span key={i}>
          <b style={{background:colors[i%colors.length]}}>{i+1}</b>{(d/1000).toLocaleString('fr-FR',{maximumFractionDigits:2})} km
        </span>)}</div>
      </div>
      <div className="stage-edit-help">
        <strong>{moving ? `Déplacer la fin de l’étape ${draft.boundaries.indexOf(moving)+1}` : 'Modifier les étapes'}</strong>
        <div role="status">{error || (moving ? 'Choisissez un point blanc pour déplacer la limite.' : 'Touchez un point blanc pour créer une étape. Déplacez un numéro sur un point blanc pour ajuster la limite.')}</div>
        {moving && <div className="stage-edit-actions">
          <button onClick={() => {select(null); warn('');}}>Retour</button>
          <button onClick={() => apply(moving)}>Fusionner les étapes</button>
        </div>}
      </div>
    </>,host)}
  </>;
}
