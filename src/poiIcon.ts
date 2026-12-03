import L from 'leaflet';

/** Marqueur d’un point d’une liste (émoticône), plus petit quand la carte est dézoomée. */
const poiIcons = new Map<string, L.DivIcon>();
export const poiIcon = (emoji: string, zoom: number) => {
  const size = zoom >= 13 ? 34 : zoom >= 10 ? 28 : 22, key = `${emoji}:${size}`;
  let icon = poiIcons.get(key);
  if (!icon) {
    const safe = emoji.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    icon = L.divIcon({ className: 'poi', html: `<span style="font-size:${Math.round(size * 0.55)}px">${safe}</span>`, iconSize: [size, size], iconAnchor: [size / 2, size / 2] });
    poiIcons.set(key, icon);
  }
  return icon;
};
