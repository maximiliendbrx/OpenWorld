import { useEffect, useMemo, useState } from 'react';
import { Download, LoaderCircle, Share2, X } from 'lucide-react';
import { downloadBlob, fileName } from './download';
import { drawCard, loadLogo, shootMap, type MapShot } from './renderCard';
import { stagesOf, totalStats } from './routeStats';
import { continuousSegments, type Activity, type Point, type Route } from './routing';
import { cardFigures, DEFAULT_SPEED, estimatedSeconds, formatDuration, parseSpeed } from './shareCard';

const COLORS = [{ label: 'Orange', value: '#f4610b' }, { label: 'Vert', value: '#207256' }, { label: 'Bleu', value: '#1f5fd1' }];

/** Fabrique une image carrée du parcours (ou d’une étape) à télécharger ou partager. */
export default function ShareImageDialog({ name, activity, points, boundaries, route, initialStage = null, onClose }: { name: string; activity: Activity; points: Point[]; boundaries: string[]; route: Route; initialStage?: number | null; onClose: () => void }) {
  const stages = useMemo(() => stagesOf(route, points, boundaries), [route, points, boundaries]);
  const [stage, setStage] = useState<number | null>(() => initialStage !== null && stages[initialStage]?.route ? initialStage : null);
  const part = stage === null ? route : stages[stage].route!;
  const stats = useMemo(() => stage === null ? totalStats(route, stages) : stages[stage].stats, [stage, route, stages]);
  const [withTime, setWithTime] = useState(false);
  const [average, setAverage] = useState(String(DEFAULT_SPEED[activity]));
  const speed = parseSpeed(average);
  const [color, setColor] = useState(COLORS[0].value);
  const [withName, setWithName] = useState(false);
  const [withLogo, setWithLogo] = useState(true);
  const [logo, setLogo] = useState<HTMLImageElement | null>(null);
  const [shot, setShot] = useState<{ part: Route; map: MapShot } | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [image, setImage] = useState<{ url: string; blob: Blob } | null>(null);
  const label = stage === null ? name : `${name} – Étape ${stage + 1}`;
  useEffect(() => {
    let active = true;
    setShot(null); setImage(null); setError('');
    const starts = stage === null && stages.length > 1 ? stages.flatMap(item => item.route ? [item.route.coordinates[0]] : []) : [part.coordinates[0]];
    Promise.all([shootMap(continuousSegments(part), starts), document.fonts?.load('700 66px "DM Sans"'), document.fonts?.load('500 34px "DM Sans"')])
      .then(([map]) => { if (active) setShot({ part, map }); })
      .catch(() => { if (active) setError('Impossible de dessiner la carte. Vérifiez votre connexion puis réessayez.'); });
    return () => { active = false; };
  }, [part, attempt]);
  useEffect(() => {
    if (!withLogo || logo) return;
    loadLogo().then(setLogo).catch(() => { setWithLogo(false); setError('Logo indisponible.'); });
  }, [withLogo, logo]);
  useEffect(() => {
    if (!shot || shot.part !== part) return;
    let active = true;
    const canvas = document.createElement('canvas');
    drawCard(canvas, shot.map, { color, figures: cardFigures({ distance: stats.distance, up: stats.up, speed: withTime ? speed : null }), title: withName ? label : '', logo: withLogo ? logo : null });
    canvas.toBlob(blob => { if (active && blob) setImage({ blob, url: URL.createObjectURL(blob) }); }, 'image/png');
    return () => { active = false; };
  }, [shot, part, color, withTime, speed, withName, withLogo, logo, label, stats]);
  useEffect(() => () => { if (image) URL.revokeObjectURL(image.url); }, [image]);
  const file = fileName(name, stage, 'png', '-visuel');
  const shareable = Boolean(image && typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([image.blob], file, { type: 'image/png' })] }));
  const share = () => {
    if (!image) return;
    navigator.share({ files: [new File([image.blob], file, { type: 'image/png' })], title: label })
      .catch(e => { if (!(e instanceof DOMException && e.name === 'AbortError')) setError('Partage impossible ici : téléchargez l’image.'); });
  };
  return <div className="modal-backdrop" onClick={onClose}><div className="help-modal share-modal" role="dialog" aria-modal="true" aria-labelledby="share-title" onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === 'Escape') onClose(); }}>
    <button type="button" autoFocus className="modal-close icon-button" aria-label="Fermer" onClick={onClose}><X size={18}/></button>
    <h2 id="share-title"><Share2 size={20}/> Image à partager</h2>
    {stages.length > 1 && <div className="share-options share-part"><label>Partie du parcours<select value={stage ?? 'all'} onChange={e => setStage(e.target.value === 'all' ? null : Number(e.target.value))}><option value="all">Tout le parcours</option>{stages.map((item, i) => item.route && <option key={i} value={i}>Étape {i + 1}</option>)}</select></label></div>}
    <div className="share-preview">{image ? <img src={image.url} alt={`Visuel du parcours ${label}`}/> : error ? <p role="alert">{error} <button type="button" className="catalog-button" onClick={() => setAttempt(n => n + 1)}>Réessayer</button></p> : <p role="status"><LoaderCircle className="spin" size={18}/> Préparation de l’image…</p>}</div>
    {image && error && <p className="catalog-error" role="alert">{error}</p>}
    <div className="share-options">
      <fieldset><legend>Couleur du tracé</legend>{COLORS.map(item => <button type="button" key={item.value} className="share-color" aria-pressed={color === item.value} onClick={() => setColor(item.value)}><span style={{ background: item.value }}/>{item.label}</button>)}</fieldset>
      <label className="share-check"><input type="checkbox" checked={withLogo} onChange={e => setWithLogo(e.target.checked)}/> Logo HorizonsGPX</label>
      <label className="share-check"><input type="checkbox" checked={withName} onChange={e => setWithName(e.target.checked)}/> Nom du parcours</label>
      <label className="share-check"><input type="checkbox" checked={withTime} onChange={e => setWithTime(e.target.checked)}/> Temps estimé</label>
      {withTime && <label>Moyenne visée (km/h)<input type="text" inputMode="decimal" maxLength={4} value={average} aria-invalid={speed === null} onChange={e => setAverage(e.target.value)}/><small>{speed === null ? 'Indiquez une moyenne entre 5 et 60 km/h pour afficher le temps.' : `Temps estimé : ${formatDuration(estimatedSeconds(stats.distance, speed))}.`}</small></label>}
    </div>
    <div className="catalog-actions share-actions">
      <button type="button" className="catalog-primary" disabled={!image} onClick={() => image && downloadBlob(image.blob, file)}><Download size={16}/> Télécharger l’image</button>
      {shareable && <button type="button" className="catalog-button" onClick={share}><Share2 size={16}/> Partager</button>}
    </div>
  </div></div>;
}
