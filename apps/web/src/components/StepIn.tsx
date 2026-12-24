import type { CombatView } from '@dnd/shared';
import { t } from '../i18n.ts';
import type { GameView } from '../model.ts';
import { Icon } from './Icon.tsx';

/** At a table that shares turns: this player's characters who can go now, while the one whose turn it is waits. */
export function StepIn({ game, combat }: { game: GameView; combat: CombatView }) {
  const { command } = game;
  const ready = combat.combatants.filter(({ id, kind, ref }) => kind === 'character' && combat.mayStepIn?.includes(id) && game.party.some((member) => member.id === ref && (member.isMe || member.player === null)));
  // While what happened is still played on the map, the fight on the screen is behind the one that is played.
  if (!command || game.fightOver || game.skipReplay || ready.length === 0) return null;
  const busy = game.status !== 'open' || Boolean(game.rollRequest) || game.rolling === true;
  const mine = (ref: string) => game.party.some((member) => member.id === ref && member.isMe);
  return (
    <span className="turn-steps">
      {ready.map(({ id, ref, name }) => (
        <button key={id} type="button" className="ghost small" disabled={busy} title={t('Süren tur yarım kalmaz: bu karakter bitirince kaldığı yerden sürer.')} onClick={() => command({ type: 'step_in', actorId: id })}>
          <Icon name="hourglass" />
          {mine(ref) ? t('Şimdi ben oynayayım') : t('Şimdi {name} oynasın', { name })}
        </button>
      ))}
    </span>
  );
}
