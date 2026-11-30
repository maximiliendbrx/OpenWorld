import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Copy, Mail, X } from 'lucide-react';
import { CONTACT_EMAIL } from './feedback';

/** Fenêtre qui propose d'écrire à l'équipe, avec l'adresse à copier si aucune messagerie ne s'ouvre. */
export default function ContactDialog({ icon, title, text, link, closeLabel, onClose }: { icon: ReactNode; title: string; text: string; link: string; closeLabel: string; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => { close.current?.focus(); }, []);
  const copy = () => { navigator.clipboard?.writeText(CONTACT_EMAIL).then(() => setCopied(true)).catch(() => setCopied(false)); };
  return <div className="modal-backdrop beta-backdrop" onClick={onClose}>
    <div className="help-modal beta-dialog" role="dialog" aria-modal="true" aria-labelledby="contact-title" onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === 'Escape') onClose(); }}>
      <button className="modal-close icon-button" aria-label="Fermer" onClick={onClose}><X/></button>
      <span className="beta-icon" aria-hidden="true">{icon}</span>
      <h2 id="contact-title">{title}</h2>
      <p>{text}</p>
      <div className="beta-actions"><a className="beta-mail" href={link} onClick={onClose}><Mail size={17}/> Envoyer un e-mail</a><button ref={close} className="beta-start" onClick={onClose}>{closeLabel}</button></div>
      <p className="beta-address">{CONTACT_EMAIL} <button type="button" onClick={copy}><Copy size={13}/> {copied ? 'Copiée' : 'Copier'}</button></p>
    </div>
  </div>;
}
