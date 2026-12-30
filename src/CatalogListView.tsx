import { useEffect, useMemo, useState } from 'react';
import L from 'leaflet';
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet';
import { ArrowLeft, Download, LoaderCircle, Lock, MapPin, Pencil } from 'lucide-react';
import { readCatalogPoints, type CatalogList } from './catalog';
import { readCatalogList } from './catalogBackend';
import LatinBaseLayer from './LatinBaseLayer';
import { collectionToKmz, type LibraryPoint } from './library';
import { poiIcon } from './poiIcon';

function Focus({ point }: { point: LibraryPoint | null }) {
  const map = useMap();
  useEffect(() => { if (point) map.setView([point.lat, point.lng], Math.max(map.getZoom(), 14)); }, [map, point]);
  return null;
}

/** Une liste de points de la bibliothèque : l’original se consulte et se télécharge ; « Modifier » travaille sur une copie. */
export default function CatalogListView({ item, onBack, onEdit }: { item: CatalogList; onBack: () => void; onEdit: (name: string, points: LibraryPoint[]) => void }) {
  const [points, setPoints] = useState<LibraryPoint[] | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [copyError, setCopyError] = useState('');
  const [focus, setFocus] = useState<LibraryPoint | null>(null);
  const [latinFailed, setLatinFailed] = useState(false);
  useEffect(() => {
    let active = true;
    setError(''); setPoints(null);
    readCatalogList(item.id)
      .then(value => { if (active) setPoints(readCatalogPoints(value)); })
      .catch(() => { if (active) setError('Impossible d’ouvrir cette liste. Vérifiez votre connexion.'); });
    return () => { active = false; };
  }, [item.id, attempt]);
  const bounds = useMemo(() => points ? L.latLngBounds(points.map(p => [p.lat, p.lng] as [number, number])) : null, [points]);
  const download = () => {
    if (!points) return;
    const url = URL.createObjectURL(new Blob([collectionToKmz({ id: item.id, name: item.name, updatedAt: '', points })], { type: 'application/vnd.google-earth.kmz' }));
    const link = document.createElement('a'); link.href = url; link.download = `${item.name.replace(/[^a-zA-Z0-9à-ÿ_-]+/g, '-').slice(0, 70) || 'points'}.kmz`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const edit = () => {
    if (!points) return;
    setCopyError('');
    try { onEdit(item.name, points); }
    catch (e) { setCopyError(e instanceof Error ? e.message : 'Copie impossible.'); }
  };
  return <div className="home-inner catalog-view">
    <button type="button" className="catalog-back" onClick={onBack}><ArrowLeft size={15}/> Retour au dossier</button>
    <div className="catalog-view-head"><span className="home-activity"><MapPin size={15}/> Points clés</span><h1>{item.name}</h1>
      <p className="catalog-stats"><span><b>{item.count.toLocaleString('fr-FR')}</b> point{item.count > 1 ? 's' : ''}</span></p></div>
    {error ? <p className="home-empty" role="alert">{error} <button type="button" className="catalog-button" onClick={() => setAttempt(n => n + 1)}>Réessayer</button></p>
      : !points || !bounds ? <p className="home-empty" role="status"><LoaderCircle className="spin" size={17}/> Chargement des points…</p>
      : <>
        <div className="catalog-map">
          <MapContainer bounds={bounds} boundsOptions={{ padding: [40, 40], maxZoom: 14 }} className="map" scrollWheelZoom>
            {latinFailed ? <TileLayer key="osm" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"/> : <LatinBaseLayer key="latin" onFail={() => setLatinFailed(true)}/>}
            {points.map(p => <Marker key={p.id} position={[p.lat, p.lng]} icon={poiIcon(p.icon, 13)} title={p.name}><Popup><strong>{p.icon} {p.name}</strong>{p.description && <><br/>{p.description}</>}</Popup></Marker>)}
            <Focus point={focus}/>
          </MapContainer>
        </div>
        <div className="catalog-actions">
          <button type="button" className="catalog-primary" onClick={edit}><Pencil size={16}/> Modifier dans mes points clés</button>
          <button type="button" className="catalog-button" onClick={download}><Download size={16}/> Télécharger en KMZ</button>
        </div>
        {copyError && <p className="catalog-error" role="alert">{copyError}</p>}
        <p className="catalog-lock"><Lock size={13}/> L’original reste intact : « Modifier » en enregistre une copie dans « Mes points clés ».</p>
        <ul className="catalog-points" aria-label="Points de la liste">{points.map(p => <li key={p.id}><button type="button" onClick={() => { setFocus({ ...p }); window.scrollTo({ top: 0, behavior: 'smooth' }); }}><span className="catalog-emoji">{p.icon}</span><span><strong>{p.name || 'Sans nom'}</strong>{p.description && <small>{p.description}</small>}</span></button></li>)}</ul>
      </>}
  </div>;
}
