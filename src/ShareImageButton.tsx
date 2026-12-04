import { lazy, Suspense, useState } from 'react';
import { createPortal } from 'react-dom';
import { Share2 } from 'lucide-react';
import type { Activity, Point, Route } from './routing';

const ShareImageDialog = lazy(() => import('./ShareImageDialog'));

/** Bouton des fiches de parcours qui ouvre la fabrication de l’image carrée, sur la partie demandée (tout le parcours ou une étape). */
export default function ShareImageButton({ stage = null, card = false, ...props }: { name: string; activity: Activity; points: Point[]; boundaries: string[]; route: Route; stage?: number | null; card?: boolean }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="catalog-button" aria-label={card && stage !== null ? `Image à partager de l’étape ${stage + 1}` : undefined} onClick={() => setOpen(true)}><Share2 size={card ? 15 : 16}/> {card ? 'Image' : stage === null ? 'Image à partager' : `Image de l’étape ${stage + 1}`}</button>
    {open && createPortal(<Suspense fallback={null}><ShareImageDialog {...props} initialStage={stage} onClose={() => setOpen(false)}/></Suspense>, document.body)}
  </>;
}
