import { Wrench } from 'lucide-react';
import MessageDialog from './MessageDialog';
import type { Sender } from './messages';

/** Appel à retours, affiché une fois à un nouvel utilisateur, après quelques secondes dans son espace. */
export default function BetaNotice({ sender, closeLabel, onClose }: { sender: Sender; closeLabel: string; onClose: () => void }) {
  return <MessageDialog icon={<Wrench size={22}/>} title="Nous avons besoin de votre aide" text="HorizonsGPX est encore en cours de développement et certaines fonctions peuvent être imparfaites. Un problème, une idée d’amélioration ? Vos retours nous aident à progresser." kind="suggestion" sender={sender} placeholder="Votre idée ou le problème rencontré…" autoFocus={false} closeLabel={closeLabel} onClose={onClose}/>;
}
