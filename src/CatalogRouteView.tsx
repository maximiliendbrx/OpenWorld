import { useEffect, useMemo, useState } from 'react';
import L from 'leaflet';
import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip } from 'react-leaflet';
import { ArrowLeft, Copy, Download, LoaderCircle, Lock, Pencil } from 'lucide-react';
import { readCatalogSnapshot, type CatalogRoute } from './catalog';
import { readCatalogRoute } from './catalogBackend';
import ElevationProfile from './ElevationProfile';
import LatinBaseLayer from './LatinBaseLayer';
import { ActivityIcon } from './NewRouteModal';
import RouteLines from './RouteLines';
import { createGpx, routeSections } from './routing';
import type { SavedRoute, Snapshot } from './storage';

export const activityLabel = (activity: CatalogRoute['activity']) => activity === 'road' ? 'Route' : activity === 'gravel' ? 'Gravel' : 'VTT';
export const kilometres = (metres: number) => (metres / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 });

/** Un parcours de la bibliothèque, en lecture seule : carte, profil, téléchargement et copie personnelle. */
export default function CatalogRouteView({ item, onBack, onCopy, onOpenCopy }: { item: CatalogRoute; onBack: () => void; onCopy: (snapshot: Snapshot) => SavedRoute; onOpenCopy: (entry: SavedRoute) => void }) {
  const [snapshot, setSnapshot] = useState<ReturnType<typeof readCatalogSnapshot> | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [copy, setCopy] = useState<SavedRoute | null>(null);
  const [copyError, setCopyError] = useState('');
  const [hover, setHover] = useState<[number, number] | null>(null);
  const [selected, setSelected] = useState<[number, number][] | null>(null);
  const [latinFailed, setLatinFailed] = useState(false);
  useEffect(() => {
    let active = true;
    setError(''); setSnapshot(null);
    readCatalogRoute(item.id)
      .then(value => { if (active) setSnapshot(readCatalogSnapshot(value)); })
      .catch(() => { if (active) setError('Impossible d’ouvrir ce parcours. Vérifiez votre connexion.'); });
    return () => { active = false; };
  }, [item.id, attempt]);
  const route = snapshot?.cached.route ?? null;
  const sections = useMemo(() => snapshot ? routeSections(snapshot.points, snapshot.cached.route) : [], [snapshot]);
  const bounds = useMemo(() => route ? L.latLngBounds(route.coordinates) : null, [route]);
  const download = () => {
    if (!route) return;
    const url = URL.createObjectURL(new Blob([createGpx(route, item.name)], { type: 'application/gpx+xml' }));
    const link = document.createElement('a'); link.href = url; link.download = `${item.name.replace(/[^a-zA-Z0-9à-ÿ_-]+/g, '-').slice(0, 70) || 'horizonsgpx'}.gpx`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const duplicate = () => {
    if (!snapshot) return;
    setCopyError('');
    try { setCopy(onCopy({ ...snapshot, name: item.name })); }
    catch (e) { setCopyError(e instanceof Error ? e.message : 'Copie impossible.'); }
  };
  return <div className="home-inner catalog-view">
    <button type="button" className="catalog-back" onClick={onBack}><ArrowLeft size={15}/> Retour au dossier</button>
    <div className="catalog-view-head"><span className="home-activity"><ActivityIcon activity={item.activity} size={15}/> {activityLabel(item.activity)}</span><h1>{item.name}</h1>
      <p className="catalog-stats"><span><b>{kilometres(item.distance)}</b> km</span><span>{item.ascent !== null ? <>▲ <b>{item.ascent.toLocaleString('fr-FR')}</b> m</> : 'Dénivelé non fourni'}</span><span>{item.stages} étape{item.stages > 1 ? 's' : ''}</span></p></div>
    {error ? <p className="home-empty" role="alert">{error} <button type="button" className="catalog-button" onClick={() => setAttempt(n => n + 1)}>Réessayer</button></p>
      : !route || !bounds ? <p className="home-empty" role="status"><LoaderCircle className="spin" size={17}/> Chargement du tracé…</p>
      : <>
        <div className="catalog-map">
          <MapContainer bounds={bounds} boundsOptions={{ padding: [30, 30] }} className="map" preferCanvas scrollWheelZoom>
            {latinFailed ? <TileLayer key="osm" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"/> : <LatinBaseLayer key="latin" onFail={() => setLatinFailed(true)}/>}
            <RouteLines sections={sections}/>
            {selected && <Polyline positions={selected} interactive={false} pathOptions={{ color: '#f97316', weight: 8, opacity: 0.95 }}/>}
            <CircleMarker center={route.coordinates[route.coordinates.length - 1]} radius={8} pathOptions={{ color: '#fff', weight: 3, fillColor: '#a23d2e', fillOpacity: 1 }}><Tooltip>Arrivée</Tooltip></CircleMarker>
            <CircleMarker center={route.coordinates[0]} radius={8} pathOptions={{ color: '#fff', weight: 3, fillColor: '#28583e', fillOpacity: 1 }}><Tooltip>Départ</Tooltip></CircleMarker>
            {hover && <CircleMarker center={hover} radius={9} interactive={false} pathOptions={{ color: '#fff', weight: 3, fillColor: '#f97316', fillOpacity: 1 }}/>}
          </MapContainer>
          <ElevationProfile route={route} onHover={setHover} onSelect={setSelected}/>
        </div>
        <div className="catalog-actions">
          {copy ? <button type="button" className="catalog-primary" onClick={() => onOpenCopy(copy)}><Pencil size={16}/> Ouvrir ma copie</button>
            : <button type="button" className="catalog-primary" onClick={duplicate}><Copy size={16}/> Copier dans mes parcours</button>}
          <button type="button" className="catalog-button" onClick={download}><Download size={16}/> Télécharger le GPX</button>
        </div>
        {copy && <p className="catalog-notice" role="status">Copié dans « Mes parcours ».</p>}
        {copyError && <p className="catalog-error" role="alert">{copyError}</p>}
        <p className="catalog-lock"><Lock size={13}/> Ce parcours de la bibliothèque n’est pas modifiable. Copiez-le pour l’adapter à votre sortie.</p>
      </>}
  </div>;
}
