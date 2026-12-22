import type { RollPreview as EngineRolls } from '@dnd/shared';
import { currentLanguage, t } from '../i18n.ts';
import { reasonName, signed, termName } from '../labels.ts';
import { Icon } from '../components/Icon.tsx';
import './turn.css';

/** How far something carries, in feet; beyond `near` and up to `far` an attack has Disadvantage. */
export interface RangeFeet {
  near: number;
  far?: number;
}

/** The dice behind a choice as the engine names them, and what only the table can add. */
export interface RollPreview extends Omit<EngineRolls, 'save'> {
  /** Against a Grapple the target picks the ability, so this is words. */
  save?: { ability: string; dc: number; half?: boolean };
  mode?: 'advantage' | 'disadvantage';
  /** Why, in the words the roll itself will use; both sides together cancel out. */
  advantage?: string[];
  disadvantage?: string[];
  /** What the target stands behind. */
  cover?: 'half' | 'three-quarters';
  /** What happens without dice of its own. */
  note?: string;
}

/** What cover adds to the target's Armor Class. */
const COVER = {
  half: { name: 'Half Cover', bonus: 2 },
  'three-quarters': { name: 'Three-Quarters Cover', bonus: 5 },
} as const;

/** Each roll on a line of its own, with the picture of what it is for. */
export function RollLines({ rolls }: { rolls: RollPreview }) {
  const { attack, mode, advantage = [], disadvantage = [], cover, save, damage, healing, note } = rolls;
  return (
    <span className="rolls" lang="en">
      {attack !== undefined && (
        <span>
          <Icon name="attack" /> <b>d20{attack !== 0 && signed(attack)}</b>
          {mode && <em className={mode}>{termName(mode)}</em>}
        </span>
      )}
      {advantage.map((reason) => (
        <span key={`+${reason}`} className="roll-why advantage">
          <i aria-label="Advantage">▲</i> {reasonName(reason)}
        </span>
      ))}
      {disadvantage.map((reason) => (
        <span key={`-${reason}`} className="roll-why disadvantage">
          <i aria-label="Disadvantage">▼</i> {reasonName(reason)}
        </span>
      ))}
      {advantage.length > 0 && disadvantage.length > 0 && (
        <span className="roll-why" lang={currentLanguage()}>
          {t('Birbirini götürür: düz zar')}
        </span>
      )}
      {cover && (
        <span>
          <Icon name="round-shield" /> <b>{COVER[cover].name}</b> AC {signed(COVER[cover].bonus)}
        </span>
      )}
      {save && (
        <span>
          <Icon name="shield-reflect" /> <b>DC {save.dc}</b> {save.ability.toUpperCase()} save
          {save.half && <em>{t('başarırsa yarısı')}</em>}
        </span>
      )}
      {damage?.map(({ dice, type }) => (
        <span key={`${dice}:${type}`}>
          <Icon name="rolling-dices" /> <b>{dice}</b> {type && termName(type)}
        </span>
      ))}
      {note && <span lang={currentLanguage()}>{note}</span>}
      {healing && (
        <span>
          <Icon name="healing" /> <b>{healing}</b> HP
        </span>
      )}
    </span>
  );
}
