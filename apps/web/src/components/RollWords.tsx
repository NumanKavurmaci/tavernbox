import { t } from '../i18n.ts';
import { reasonName, rollReason, rollSubject } from '../labels.ts';
import type { RollRequest } from '../model.ts';

/** What the roll is for, in the words of the question. */
export function RollHead({ request }: { request: RollRequest }) {
  // Whose move forced a save says something; nobody forces a Death Saving Throw or an attack of one's own.
  const forcedBy = request.roll === 'save' || request.roll === 'check' ? request.actor : undefined;
  const reason = [forcedBy, rollReason(request)].filter(Boolean).join(' · ');
  return (
    <>
      <span className="dice-who">{request.characterName}</span>
      <span className="dice-subject">{rollSubject(request)}</span>
      {reason && <span className="dice-reason">{reason}</span>}
    </>
  );
}

/** Why two dice are thrown, or why reasons on both sides leave it at one. */
export function RollReasons({ request: { advantage, disadvantage } }: { request: RollRequest }) {
  const reasons = [...advantage.map((reason) => ({ mode: t('Avantaj'), reason })), ...disadvantage.map((reason) => ({ mode: t('Dezavantaj'), reason }))];
  if (reasons.length === 0) return null;
  return (
    <ul className="roll-parts">
      {reasons.map(({ mode, reason }) => (
        <li key={`${mode}:${reason}`}>
          <span>{reasonName(reason)}</span>
          <strong>{mode}</strong>
        </li>
      ))}
    </ul>
  );
}
