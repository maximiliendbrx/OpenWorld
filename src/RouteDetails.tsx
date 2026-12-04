import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { CircleMarker, MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap } from 'react-leaflet';
import { Download } from 'lucide-react';
import { downloadGpx } from './download';
import ElevationProfile, { buildProfile } from './ElevationProfile';
import LatinBaseLayer from './LatinBaseLayer';
import RouteLines from './RouteLines';
import { stagesOf, totalStats, type StageInfo, type Stats } from './routeStats';
import ShareImageButton from './ShareImageButton';
import { continuousSegments, createGpx, routeSections, type Activity, type Point, type Route } from './routing';

const kilometres = (metres: number) => (metres / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 });
const metres = (value: number) => value.toLocaleString('fr-FR');
const stagePin = (number: number) => L.divIcon({ className: 'stage-pin', html: `<span>${number}</span>`, iconSize: [24, 24], iconAnchor: [12, 12] });

/** Distance, dénivelés et altitude maximale ; ce qui est inconnu n’est pas affiché. */
export function RouteFigures({ stats }: { stats: Stats }) {
  return <>
    <span><b>{kilometres(stats.distance)}</b> km</span>
    {stats.up !== null ? <span>▲ <b>{metres(stats.up)}</b> m</span> : <span>Dénivelé non fourni</span>}
    {stats.down !== null && <span>▼ <b>{metres(stats.down)}</b> m</span>}
    {stats.high !== null && <span>Point haut <b>{metres(stats.high)}</b> m</span>}
  </>;
}

const FRAMING: L.FitBoundsOptions = { padding: [30, 30], maxZoom: 15 };

/** Garde le tracé affiché centré, y compris quand la fenêtre ou l’orientation change. */
function Frame({ bounds }: { bounds: L.LatLngBounds }) {
  const map = useMap();
  useEffect(() => {
    map.fitBounds(bounds, FRAMING);
    const observer = new ResizeObserver(() => { map.invalidateSize(); map.fitBounds(bounds, { ...FRAMING, animate: false }); });
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map, bounds]);
  return null;
}

/** Profil miniature d’une étape ; toutes les étapes partagent la même échelle d’altitude, pour se comparer. */
function Sparkline({ route, low, high }: { route: Route; low: number; high: number }) {
  const samples = useMemo(() => buildProfile(route, 160), [route]);
  if (!samples) return null;
  const length = samples[samples.length - 1].d || 1, span = Math.max(high - low, 100);
  const line = samples.map((s, i) => `${i ? 'L' : 'M'}${(s.d / length * 300).toFixed(1)},${(46 - (s.ele - low) / span * 42).toFixed(1)}`).join('');
  return <svg className="stage-spark" viewBox="0 0 300 48" preserveAspectRatio="none" aria-hidden="true"><path d={`${line}L300,48L0,48Z`} className="profile-area"/><path d={line} className="profile-line" vectorEffect="non-scaling-stroke"/></svg>;
}

/** Le tracé d’un parcours sur la carte, son profil d’altitude et, en dessous, le détail de ses étapes. */
export default function RouteDetails({ name, activity, points, boundaries, route, onStageChange }: { name: string; activity: Activity; points: Point[]; boundaries: string[]; route: Route; onStageChange?: (stage: number | null) => void }) {
  const [chosen, setChosen] = useState<number | null>(null);
  const [hover, setHover] = useState<[number, number] | null>(null);
  const [selected, setSelected] = useState<[number, number][] | null>(null);
  const [latinFailed, setLatinFailed] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const stages = useMemo(() => stagesOf(route, points, boundaries), [route, points, boundaries]);
  const whole = useMemo(() => totalStats(route, stages), [route, stages]);
  const several = stages.length > 1;
  const current: StageInfo | null = chosen === null ? null : stages[chosen] ?? null;
  const shown = current?.route ?? route;
  const sections = useMemo(() => current?.route ? routeSections(points.slice(current.start, current.end + 1), current.route) : routeSections(points, route), [current, points, route]);
  const others = useMemo(() => current ? continuousSegments(route) : [], [current, route]);
  const bounds = useMemo(() => L.latLngBounds(shown.coordinates), [shown]);
  const departure = shown.coordinates[0], arrival = shown.coordinates[shown.coordinates.length - 1];
  const show = (stage: number | null) => { setChosen(stage); setHover(null); setSelected(null); onStageChange?.(stage); };
  const showOnMap = (stage: number) => { show(stage); box.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); };
  return <>
    <div className="catalog-map" ref={box}>
      {several && <div className="sheet-tabs" role="group" aria-label="Partie affichée"><button type="button" aria-pressed={chosen === null} onClick={() => show(null)}>Tout le parcours</button>{stages.map((stage, i) => <button type="button" key={i} aria-pressed={chosen === i} disabled={!stage.route} onClick={() => show(i)}>Étape {i + 1}</button>)}</div>}
      {/* Aperçu fixe : ni zoom ni déplacement (la page défile normalement par-dessus) ; l’éditeur s’ouvre avec « Modifier ». */}
      <MapContainer bounds={bounds} boundsOptions={FRAMING} className="map map-still" preferCanvas zoomSnap={0.25} zoomControl={false} scrollWheelZoom={false} doubleClickZoom={false} touchZoom={false} boxZoom={false} keyboard={false} dragging={false}>
        <Frame bounds={bounds}/>
        {latinFailed ? <TileLayer key="osm" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"/> : <LatinBaseLayer key="latin" onFail={() => setLatinFailed(true)}/>}
        {others.map((line, i) => <Polyline key={i} positions={line} interactive={false} pathOptions={{ color: '#7d8c83', weight: 3, opacity: 0.55 }}/>)}
        <RouteLines key={chosen ?? 'all'} sections={sections}/>
        {selected && <Polyline positions={selected} interactive={false} pathOptions={{ color: '#f97316', weight: 8, opacity: 0.95 }}/>}
        <CircleMarker center={arrival} radius={8} pathOptions={{ color: '#fff', weight: 3, fillColor: '#a23d2e', fillOpacity: 1 }}><Tooltip>Arrivée</Tooltip></CircleMarker>
        {several && !current
          ? stages.map((stage, i) => stage.route && <Marker key={i} position={stage.route.coordinates[0]} icon={stagePin(i + 1)} eventHandlers={{ click: () => show(i) }}><Tooltip direction="top" offset={[0, -12]}>Départ étape {i + 1}</Tooltip></Marker>)
          : <CircleMarker center={departure} radius={8} pathOptions={{ color: '#fff', weight: 3, fillColor: '#28583e', fillOpacity: 1 }}><Tooltip>Départ</Tooltip></CircleMarker>}
        {hover && <CircleMarker center={hover} radius={9} interactive={false} pathOptions={{ color: '#fff', weight: 3, fillColor: '#f97316', fillOpacity: 1 }}/>}
      </MapContainer>
      <ElevationProfile route={shown} onHover={setHover} onSelect={setSelected}/>
    </div>
    {several && <section className="sheet-stages" aria-label="Les étapes">
      <h2>Les {stages.length} étapes</h2>
      <ol>{stages.map((stage, i) => <li key={i} className={chosen === i ? 'active' : ''}>
        <button type="button" className="stage-card" disabled={!stage.route} aria-label={`Voir l’étape ${i + 1} sur la carte`} onClick={() => showOnMap(i)}>
          <strong>Étape {i + 1}</strong>
          {stage.route ? <><span className="catalog-stats"><RouteFigures stats={stage.stats}/></span><Sparkline route={stage.route} low={whole.low ?? 0} high={whole.high ?? 0}/></> : <span className="catalog-stats">Étape encore vide</span>}
        </button>
        {stage.route && <div className="stage-actions">
          <ShareImageButton card stage={i} name={name} activity={activity} points={points} boundaries={boundaries} route={route}/>
          <button type="button" className="catalog-button" aria-label={`Télécharger le GPX de l’étape ${i + 1}`} onClick={() => downloadGpx(createGpx(stage.route!, `${name} – Étape ${i + 1}`), name, i)}><Download size={15}/> GPX</button>
        </div>}
      </li>)}</ol>
    </section>}
  </>;
}
