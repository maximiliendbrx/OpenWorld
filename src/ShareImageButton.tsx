import { lazy, Suspense, useState } from 'react';
import { Share2 } from 'lucide-react';
import type { Activity, Point, Route } from './routing';

const ShareImageDialog = lazy(() => import('./ShareImageDialog'));

/** Bouton des fiches de parcours qui ouvre la fabrication de l’image carrée. */
export default function ShareImageButton(props: { name: string; activity: Activity; points: Point[]; boundaries: string[]; route: Route }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="catalog-button" onClick={() => setOpen(true)}><Share2 size={16}/> Image à partager</button>
    {open && <Suspense fallback={null}><ShareImageDialog {...props} onClose={() => setOpen(false)}/></Suspense>}
  </>;
}
