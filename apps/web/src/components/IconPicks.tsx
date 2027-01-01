import type { ReactNode } from 'react';
import { useMoveTip, type MoveInfo } from '../battle/MoveTip.tsx';
import { t } from '../i18n.ts';
import { picking, type Option } from './choices.tsx';
import { Icon } from './Icon.tsx';
import { RuleText } from './RuleText.tsx';
import { SpellIcon } from './SpellIcon.tsx';
import './tiles.css';

/** What a tile shows and what its note says. */
export interface TileOption extends Option {
  /** What the note says apart from the words: how a spell is cast, what a class starts with. */
  about?: Pick<MoveInfo, 'kind' | 'cost' | 'price'>;
  facts?: readonly string[];
  /** Why it cannot be picked; a reason of its own goes before the list being full. */
  why?: string | undefined;
}

const pictureOf = ({ spell, icon }: Option): ReactNode => (spell ? <SpellIcon spell={spell.index} tone={spell.tone} /> : <Icon name={icon ?? 'feature'} />);

/** Why nothing more can be picked. */
export const noPlace = (): string => t('Hakkın doldu: önce seçtiklerinden birini bırak.');

/** Everything the note on a tile says. */
const infoOf = (option: TileOption): MoveInfo => ({
  name: option.name,
  ...option.about,
  picture: pictureOf(option),
  words: [option.facts?.join(' · '), option.description].filter(Boolean).join('\n\n'),
});

/**
 * Things to pick, each only a picture: what it is and does comes with a note, on hover, on focus or
 * on a long press. With `max` 1 a new pick replaces the old one, and its words stand below.
 */
export function IconPicks(props: {
  groups: readonly { title?: string; options: readonly TileOption[] }[];
  value: readonly string[];
  max?: number;
  /** Picks made earlier that stay as they are. */
  locked?: readonly string[];
  /** Each has its name under its picture, for what a newcomer could not tell by the picture alone. */
  named?: boolean;
  onChange: (next: string[]) => void;
}) {
  const { groups, value, max, locked = [], named = false, onChange } = props;
  const { about, note } = useMoveTip();
  const { full, toggle } = picking(value, max, onChange);
  const whyNot = (option: TileOption): string | undefined => {
    if (value.includes(option.id)) return locked.includes(option.id) ? t('Bunu daha önce aldın, yerinde kalır.') : undefined;
    if (option.why) return option.why;
    return full ? noPlace() : undefined;
  };
  const only = max === 1 ? groups.flatMap(({ options }) => options).find(({ id }) => value.includes(id)) : undefined;
  return (
    <div className="icon-picks">
      <p className="cc-hint icon-picks-touch">{t('Seçmek için dokun, okumak için basılı tut.')}</p>
      {groups.map(({ title, options }, position) => (
        <section key={title ?? position}>
          {title && <h4>{title}</h4>}
          <div className={`tiles${named ? ' tiles-named' : ''}`}>
            {options.map((option) => {
              const picked = value.includes(option.id);
              const why = whyNot(option);
              return (
                <button
                  key={option.id}
                  type="button"
                  className={`tile${picked ? ' picked' : ''}`}
                  aria-label={option.name}
                  aria-pressed={picked}
                  // What cannot be picked still says why, so it stays a button that can be reached.
                  aria-disabled={why !== undefined}
                  {...about({ ...infoOf(option), why })}
                  onClick={() => why === undefined && toggle(option.id)}
                >
                  {pictureOf(option)}
                  {named && <span className="tile-name" lang="en">{option.name}</span>}
                </button>
              );
            })}
          </div>
        </section>
      ))}
      {only && (
        <div className="icon-picked" aria-live="polite">
          <p className="icon-picked-head">
            {pictureOf(only)}
            <strong lang="en">{only.name}</strong>
          </p>
          {only.facts && <p className="cc-facts">{only.facts.join(' · ')}</p>}
          {only.description && <p className="cc-desc"><RuleText text={only.description} /></p>}
        </div>
      )}
      {note}
    </div>
  );
}

/** One of several, as pictures. A change clears what hangs on the pick, so pressing the picked one again is no change. */
export function IconChoice({ options, value, named = false, onChange }: { options: readonly TileOption[]; value: string | undefined; named?: boolean; onChange: (id: string) => void }) {
  return <IconPicks named={named} groups={[{ options }]} value={value === undefined ? [] : [value]} max={1} onChange={([id]) => id !== undefined && onChange(id)} />;
}

/** What a character has, as small pictures to read; `open` empty places wait for picks. */
export function IconStrip({ options, open = 0 }: { options: readonly TileOption[]; open?: number }) {
  const { about, note } = useMoveTip({ tap: true });
  return (
    <div className="tiles icon-strip">
      {options.map((option) => (
        <span key={option.id} className="tile" role="img" tabIndex={0} aria-label={option.name} {...about(infoOf(option))}>
          {pictureOf(option)}
        </span>
      ))}
      {Array.from({ length: open }, (_, place) => (
        <span key={place} className="tile tile-open" role="img" aria-label={t('Boş yer')} />
      ))}
      {note}
    </div>
  );
}
