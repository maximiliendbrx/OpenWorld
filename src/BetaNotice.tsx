import { Wrench } from 'lucide-react';
import ContactDialog from './ContactDialog';
import { feedbackLink } from './feedback';

/** Appel à retours, affiché à l’inscription puis au premier tracé. */
export default function BetaNotice({ closeLabel, onClose }: { closeLabel: string; onClose: () => void }) {
  return <ContactDialog icon={<Wrench size={22}/>} title="Nous avons besoin de votre aide" text="HorizonsGPX est encore en cours de développement et certaines fonctions peuvent être imparfaites. Un problème, une idée d’amélioration ? Écrivez-nous : vos retours nous aident à progresser." link={feedbackLink} closeLabel={closeLabel} onClose={onClose}/>;
}
