import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Check, Copy, Send, X } from 'lucide-react';
import { CONTACT_EMAIL } from './feedback';
import { MESSAGE_MAX_LENGTH, isSendable, sendMessage, type MessageKind, type Sender } from './messages';

type Props = { icon: ReactNode; title: string; text: string; kind: MessageKind; sender: Sender; signupUserId?: string; placeholder: string; closeLabel: string; autoFocus?: boolean; onClose: () => void };

/** Fenêtre avec une zone de texte : le message part directement vers l’équipe, sans ouvrir la messagerie. */
export default function MessageDialog({ icon, title, text, kind, sender, signupUserId, placeholder, closeLabel, autoFocus = true, onClose }: Props) {
  const field = useRef<HTMLTextAreaElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const [message, setMessage] = useState('');
  const [state, setState] = useState<'writing' | 'sending' | 'sent'>('writing');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => { (autoFocus ? field.current : close.current)?.focus(); }, []);
  useEffect(() => { if (state === 'sent') close.current?.focus(); }, [state]);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!isSendable(message) || state === 'sending') return;
    setState('sending'); setError('');
    const result = await sendMessage(kind, message, signupUserId);
    if (result.ok) setState('sent');
    else { setState('writing'); setError(result.error); }
  };
  const copy = () => { navigator.clipboard?.writeText(CONTACT_EMAIL).then(() => setCopied(true)).catch(() => setCopied(false)); };
  // Un clic à côté de la fenêtre ne doit pas faire perdre un message en cours d’écriture.
  const dismiss = () => { if (state === 'sent' || !message.trim()) onClose(); };
  return <div className="modal-backdrop beta-backdrop" onClick={dismiss}>
    <div className="help-modal beta-dialog" role="dialog" aria-modal="true" aria-labelledby="message-title" onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === 'Escape') dismiss(); }}>
      <button type="button" className="modal-close icon-button" aria-label="Fermer" onClick={onClose}><X/></button>
      <span className="beta-icon" aria-hidden="true">{state === 'sent' ? <Check size={22}/> : icon}</span>
      <h2 id="message-title">{state === 'sent' ? 'Message envoyé, merci !' : title}</h2>
      {state === 'sent'
        ? <><p role="status">Nous l’avons bien reçu. Si une réponse est utile, elle arrivera à {sender.email}.</p><div className="beta-actions"><button ref={close} type="button" className="beta-start" onClick={onClose}>Fermer</button></div></>
        : <><p>{text}</p>
          <form className="message-form" onSubmit={submit}>
            <label htmlFor="message-text">Votre message</label>
            <textarea ref={field} id="message-text" rows={5} maxLength={MESSAGE_MAX_LENGTH} placeholder={placeholder} value={message} disabled={state === 'sending'} onChange={e => setMessage(e.target.value)}/>
            <p className="message-sender">Envoyé avec votre nom et votre adresse : <b>{sender.name || 'nom non renseigné'}</b> · {sender.email}</p>
            {error && <div className="message-error" role="alert"><p>{error}</p><p>Vous pouvez aussi écrire à {CONTACT_EMAIL} <button type="button" onClick={copy}><Copy size={13}/> {copied ? 'Copiée' : 'Copier'}</button></p></div>}
            <div className="beta-actions"><button type="submit" className="beta-start" disabled={!isSendable(message) || state === 'sending'}><Send size={17}/> {state === 'sending' ? 'Envoi en cours…' : 'Envoyer'}</button><button ref={close} type="button" className="beta-mail" onClick={onClose}>{closeLabel}</button></div>
          </form></>}
    </div>
  </div>;
}
