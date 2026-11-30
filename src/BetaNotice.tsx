import { Wrench } from 'lucide-react';
import MessageDialog from './MessageDialog';
import type { Sender } from './messages';

/** Appel à retours, affiché à l’inscription puis au premier tracé. */
export default function BetaNotice({ sender, signupUserId, closeLabel, onClose }: { sender: Sender; signupUserId?: string; closeLabel: string; onClose: () => void }) {
  return <MessageDialog icon={<Wrench size={22}/>} title="Nous avons besoin de votre aide" text="HorizonsGPX est encore en cours de développement et certaines fonctions peuvent être imparfaites. Un problème, une idée d’amélioration ? Vos retours nous aident à progresser." kind="suggestion" sender={sender} signupUserId={signupUserId} placeholder="Votre idée ou le problème rencontré…" autoFocus={false} closeLabel={closeLabel} onClose={onClose}/>;
}
