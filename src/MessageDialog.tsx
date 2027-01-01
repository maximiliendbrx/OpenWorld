import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Check, Copy, Send, X } from 'lucide-react';
import { captureBugView } from './bugCapture';
import { CONTACT_EMAIL } from './feedback';
import { MESSAGE_MAX_LENGTH, isSendable, sendMessage, type MessageKind, type Sender } from './messages';

type Props = { icon: ReactNode; title: string; text: string; kind: MessageKind; sender: Sender; placeholder: string; closeLabel: string; onClose: () => void };

/** Fenêtre avec une zone de texte : le message part directement vers l’équipe, sans ouvrir la messagerie. */
export default function MessageDialog({ icon, title, text, kind, sender, placeholder, closeLabel, onClose }: Props) {
  const field = useRef<HTMLTextAreaElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const [message, setMessage] = useState('');
  const [state, setState] = useState<'writing' | 'sending' | 'sent'>('writing');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [capture, setCapture] = useState<string | null | undefined>();
  const [attach, setAttach] = useState(true);
  const pending = kind === 'probleme' && attach && capture === undefined;
  useEffect(() => {
    if (kind !== 'probleme') { field.current?.focus(); return; }
    let active = true;
    const finish = (image: string | null) => {
      if (!active) return;
      active = false;
      window.clearTimeout(timeout);
      setCapture(image);
    };
    const timeout = window.setTimeout(() => finish(null), 8000);
    void captureBugView().then(finish, () => finish(null));
    return () => { active = false; window.clearTimeout(timeout); };
  }, [kind]);
  useEffect(() => { if (state === 'sent') close.current?.focus(); }, [state]);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (pending || !isSendable(message) || state === 'sending') return;
    setState('sending'); setError('');
    const result = await sendMessage(kind, message, attach && capture ? capture.split(',')[1] : undefined);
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
            {kind === 'probleme' && (capture === null
              ? <p className="message-sender" role="status">Capture indisponible. Vous pouvez envoyer votre message sans image.</p>
              : <div className="report-capture">
                  <label><input type="checkbox" checked={attach} disabled={state === 'sending'} onChange={e => setAttach(e.target.checked)}/> Joindre la capture du site</label>
                  {pending && <small role="status">Préparation de la capture…</small>}
                  {attach && capture && <>
                    <small>La carte et vos données visibles peuvent apparaître sur l’image envoyée à l’équipe.</small>
                    <details><summary>Voir la capture</summary><img src={capture} alt="Aperçu de la capture jointe au signalement"/></details>
                  </>}
                </div>)}
            <p className="message-sender">Envoyé avec votre nom et votre adresse : <b>{sender.name || 'nom non renseigné'}</b> · {sender.email}</p>
            {error && <div className="message-error" role="alert"><p>{error}</p><p>Vous pouvez aussi écrire à {CONTACT_EMAIL} <button type="button" onClick={copy}><Copy size={13}/> {copied ? 'Copiée' : 'Copier'}</button></p></div>}
            <div className="beta-actions"><button type="submit" className="beta-start" disabled={pending || !isSendable(message) || state === 'sending'}><Send size={17}/> {state === 'sending' ? 'Envoi en cours…' : 'Envoyer'}</button><button ref={close} type="button" className="beta-mail" onClick={onClose}>{closeLabel}</button></div>
          </form></>}
    </div>
  </div>;
}
