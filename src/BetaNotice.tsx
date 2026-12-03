import { useEffect, useRef } from 'react';
import { Bug, ChevronDown, Wrench, X } from 'lucide-react';

/** Appel à retours, affiché une fois à un nouvel utilisateur : il montre où appuyer, sans rien demander d’écrire. */
export default function BetaNotice({ initial, closeLabel, onClose }: { initial: string; closeLabel: string; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => { close.current?.focus(); }, []);
  return <div className="modal-backdrop beta-backdrop" onClick={onClose}>
    <div className="help-modal beta-dialog" role="dialog" aria-modal="true" aria-labelledby="notice-title" onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === 'Escape') onClose(); }}>
      <button type="button" className="modal-close icon-button" aria-label="Fermer" onClick={onClose}><X/></button>
      <span className="beta-icon" aria-hidden="true"><Wrench size={22}/></span>
      <h2 id="notice-title">Nous avons besoin de votre aide</h2>
      <p>HorizonsGPX est encore en cours de développement et certaines fonctions peuvent être imparfaites. Vos retours nous aident à progresser. Si besoin, voici où appuyer :</p>
      <ul className="notice-places">
        <li><span className="notice-key" aria-hidden="true"><span className="notice-bug"><Bug size={16}/></span></span><span><strong>Un problème technique ?</strong>Appuyez sur le bouton « Signaler un problème » (l’insecte), en haut à droite.</span></li>
        <li><span className="notice-key" aria-hidden="true"><span className="avatar">{initial}</span><ChevronDown size={14}/></span><span><strong>Une idée d’amélioration ?</strong>Ouvrez le menu de votre compte, en haut à droite, puis « Suggérer une amélioration ».</span></li>
      </ul>
      <div className="beta-actions"><button ref={close} type="button" className="beta-start" onClick={onClose}>{closeLabel}</button></div>
    </div>
  </div>;
}
