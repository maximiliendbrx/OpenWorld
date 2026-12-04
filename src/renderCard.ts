import { CARD_SIZE, type Figure } from './shareCard';

type Coordinate = [number, number];
type Pixel = { x: number; y: number };
export type MapShot = { canvas: HTMLCanvasElement; lines: Pixel[][]; starts: Pixel[]; arrival: Pixel };

const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
/** La carte est dessinée en demi-taille puis doublée : les noms de lieux restent lisibles sur un téléphone. */
const SCALE = 2;

/**
 * Dessine hors de l’écran le fond de carte cadré sur le tracé (avec de la place en bas pour les chiffres),
 * et donne la position du tracé en pixels de l’image. `starts` : les débuts d’étape à repérer.
 */
export async function shootMap(lines: Coordinate[][], starts: Coordinate[]): Promise<MapShot> {
  const [{ default: maplibre }] = await Promise.all([import('maplibre-gl'), import('maplibre-gl/dist/maplibre-gl.css')]);
  const side = CARD_SIZE / SCALE;
  const holder = document.createElement('div');
  holder.style.cssText = `position:fixed;left:-${side * 4}px;top:0;width:${side}px;height:${side}px;pointer-events:none`;
  holder.setAttribute('aria-hidden', 'true');
  document.body.appendChild(holder);
  let map: InstanceType<typeof maplibre.Map> | null = null;
  try {
    const bounds = new maplibre.LngLatBounds();
    for (const line of lines) for (const [lat, lng] of line) bounds.extend([lng, lat]);
    map = new maplibre.Map({ container: holder, style: STYLE_URL, bounds, fitBoundsOptions: { padding: { top: 106, left: 48, right: 48, bottom: 150 }, maxZoom: 15 }, interactive: false, attributionControl: false, pixelRatio: SCALE, fadeDuration: 0, canvasContextAttributes: { preserveDrawingBuffer: true } });
    const ready = map;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Le fond de carte met trop de temps à répondre.')), 30_000);
      ready.once('idle', () => { clearTimeout(timer); resolve(); });
      ready.on('error', () => { if (!ready.isStyleLoaded() && !ready.getStyle()) { clearTimeout(timer); reject(new Error('Fond de carte indisponible.')); } });
    });
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = CARD_SIZE;
    canvas.getContext('2d')!.drawImage(map.getCanvas(), 0, 0, CARD_SIZE, CARD_SIZE);
    const place = ([lat, lng]: Coordinate): Pixel => { const p = ready.project([lng, lat]); return { x: p.x * SCALE, y: p.y * SCALE }; };
    const drawn = lines.map(line => {
      const out: Pixel[] = [];
      line.forEach((at, i) => { const p = place(at), last = out[out.length - 1]; if (!last || i === line.length - 1 || Math.hypot(p.x - last.x, p.y - last.y) >= 1.5) out.push(p); });
      return out;
    });
    const end = lines[lines.length - 1];
    return { canvas, lines: drawn, starts: starts.map(place), arrival: place(end[end.length - 1]) };
  } finally {
    map?.remove();
    holder.remove();
  }
}

function dot(context: CanvasRenderingContext2D, at: Pixel, fill: string, radius: number, label?: string) {
  context.beginPath(); context.arc(at.x, at.y, radius, 0, Math.PI * 2);
  context.fillStyle = fill; context.fill();
  context.lineWidth = 5; context.strokeStyle = '#fff'; context.stroke();
  if (label) { context.fillStyle = '#fff'; context.font = `700 ${radius}px "DM Sans", sans-serif`; context.textAlign = 'center'; context.textBaseline = 'middle'; context.fillText(label, at.x, at.y + 1); context.textBaseline = 'alphabetic'; }
}

/** Réduit la taille du texte jusqu’à ce qu’il tienne, puis le coupe s’il reste trop long. */
function fitted(context: CanvasRenderingContext2D, text: string, weight: number, size: number, smallest: number, width: number): string {
  const set = () => { context.font = `${weight} ${size}px "DM Sans", sans-serif`; };
  set();
  while (size > smallest && context.measureText(text).width > width) { size -= 2; set(); }
  let shown = text;
  while (shown.length > 1 && context.measureText(shown === text ? shown : `${shown}…`).width > width) shown = shown.slice(0, -1);
  return shown === text ? shown : `${shown.trimEnd()}…`;
}

function shade(context: CanvasRenderingContext2D, from: number, to: number, strength: number) {
  const gradient = context.createLinearGradient(0, from, 0, to);
  gradient.addColorStop(0, 'rgba(14,22,18,0)'); gradient.addColorStop(0.55, `rgba(14,22,18,${strength * 0.6})`); gradient.addColorStop(1, `rgba(14,22,18,${strength})`);
  context.fillStyle = gradient; context.fillRect(0, Math.min(from, to), CARD_SIZE, Math.abs(to - from));
}

/** Compose l’image carrée : carte, tracé, repères, chiffres, et au choix le nom du parcours et le logo. */
export function drawCard(target: HTMLCanvasElement, shot: MapShot, { color, figures, title, logo }: { color: string; figures: Figure[]; title: string; logo: HTMLImageElement | null }) {
  target.width = target.height = CARD_SIZE;
  const context = target.getContext('2d')!;
  context.drawImage(shot.canvas, 0, 0);
  // Les voiles sombres passent sous le tracé, qui garde ainsi sa couleur.
  shade(context, CARD_SIZE - 440, CARD_SIZE, 0.88);
  if (title || logo) shade(context, title && logo ? 300 : 220, 0, 0.8);
  context.lineJoin = context.lineCap = 'round';
  for (const [stroke, width] of [['rgba(255,255,255,0.92)', 17], [color, 9]] as const) {
    context.strokeStyle = stroke; context.lineWidth = width;
    for (const line of shot.lines) { context.beginPath(); line.forEach((p, i) => i ? context.lineTo(p.x, p.y) : context.moveTo(p.x, p.y)); context.stroke(); }
  }
  dot(context, shot.arrival, '#a23d2e', 13);
  const numbered = shot.starts.length > 1;
  shot.starts.forEach((at, i) => dot(context, at, '#28583e', numbered ? 20 : 13, numbered ? String(i + 1) : undefined));
  let top = 52;
  if (logo) { const width = 360, height = width * logo.height / logo.width; context.drawImage(logo, 56, top, width, height); top += height + 26; }
  context.fillStyle = '#fff'; context.textAlign = 'left';
  if (title) { const shown = fitted(context, title, 700, 54, 36, CARD_SIZE - 112); context.fillText(shown, 56, top + 46); }
  const column = CARD_SIZE / Math.max(1, figures.length);
  context.textAlign = 'center';
  figures.forEach((figure, i) => {
    const x = column * (i + 0.5);
    context.fillStyle = 'rgba(255,255,255,0.86)'; context.font = '500 34px "DM Sans", sans-serif'; context.fillText(figure.label, x, 922);
    context.fillStyle = '#fff'; const value = fitted(context, figure.value, 700, 66, 40, column - 28); context.fillText(value, x, 996);
  });
  // Mention obligatoire des auteurs du fond de carte.
  context.fillStyle = 'rgba(255,255,255,0.7)'; context.font = '400 17px "DM Sans", sans-serif'; context.textAlign = 'right';
  context.fillText('© OpenStreetMap · © OpenMapTiles · OpenFreeMap', CARD_SIZE - 22, CARD_SIZE - 18);
}

/** Le logo blanc du site, avec des dimensions explicites pour pouvoir être dessiné par tous les navigateurs. */
export async function loadLogo(): Promise<HTMLImageElement> {
  const response = await fetch('./brand/logo-horizontal-blanc.svg');
  if (!response.ok) throw new Error('logo');
  const source = (await response.text()).replace('<svg ', '<svg width="2922" height="481" ');
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`;
  await image.decode();
  return image;
}
