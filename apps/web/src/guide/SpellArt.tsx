import type { GuideSpell } from './api.ts';
import { iconPath } from './art.ts';
import { EntryIcon } from './EntryIcon.tsx';

/** The picture of a spell: its icon in the colour of its school. Decorative: the name stands next to it. */
export function SpellArt({ spell, className = '' }: { spell: Pick<GuideSpell, 'index' | 'school'>; className?: string }) {
  return (
    <span className={`spell-art ${className}`} data-school={spell.school}>
      <EntryIcon path={iconPath('spells', spell.index)} />
    </span>
  );
}
