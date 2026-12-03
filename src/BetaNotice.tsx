import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Bug, Wrench, X } from 'lucide-react';
import { noticeArrow, type Arrow, type Box } from './noticeArrow';

/** Appel à retours, affiché une fois à un nouvel utilisateur : une flèche montre le bouton pour écrire, sans zone de texte ici. */
export default function BetaNotice({ closeLabel, onClose, onReport }: { closeLabel: string; onClose: () => void; onReport: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<{ button: Box; arrow: Arrow | null } | null>(null);
  useEffect(() => { close.current?.focus(); }, []);
  useLayoutEffect(() => {
    const header = () => document.querySelector('header .report-button');
    if ((header()?.getBoundingClientRect().top ?? 0) < 0) window.scrollTo(0, 0);
    const measure = () => {
      const button = header()?.getBoundingClientRect(), box = card.current?.getBoundingClientRect();
      setShown(button?.width && box ? { button: { left: button.left, top: button.top, width: button.width, height: button.height }, arrow: noticeArrow(button, box) } : null);
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    if (card.current) observer?.observe(card.current);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => { observer?.disconnect(); window.removeEventListener('resize', measure); window.removeEventListener('scroll', measure, true); };
  }, []);
  return <div className="modal-backdrop beta-backdrop notice-backdrop" onClick={onClose} onKeyDown={e => { if (e.key === 'Escape') onClose(); }}>
    <div ref={card} className="help-modal beta-dialog notice-dialog" role="dialog" aria-modal="true" aria-labelledby="notice-title" onClick={e => e.stopPropagation()}>
      <button type="button" className="modal-close icon-button" aria-label="Fermer" onClick={onClose}><X/></button>
      <span className="beta-icon" aria-hidden="true"><Wrench size={22}/></span>
      <h2 id="notice-title">Nous avons besoin de votre aide</h2>
      <p>HorizonsGPX est encore en cours de développement et certaines fonctions peuvent être imparfaites. Vos retours nous aident à progresser.</p>
      <p className="notice-main">Pour nous écrire un message, appuyez sur le bouton <span className="notice-inline"><Bug size={14} aria-label="Signaler un problème"/></span> en haut à droite.</p>
      <p className="notice-more">Une idée d’amélioration ? Vous pouvez aussi passer par le menu de votre compte, puis « Suggérer une amélioration ».</p>
      <div className="beta-actions"><button ref={close} type="button" className="beta-start" onClick={onClose}>{closeLabel}</button></div>
    </div>
    {shown?.arrow && <svg className="notice-arrow" aria-hidden="true"><path d={shown.arrow.path}/><path d={shown.arrow.head}/></svg>}
    {shown && <button type="button" className="notice-target" style={shown.button} aria-label="Écrire un message : signaler un problème" onClick={e => { e.stopPropagation(); onReport(); }}><Bug size={16}/>{shown.button.width > 60 && <span>Signaler un problème</span>}</button>}
  </div>;
}
