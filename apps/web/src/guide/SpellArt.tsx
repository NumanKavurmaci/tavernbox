import type { GuideSpell } from './api.ts';
import { iconPath } from './art.ts';

/** The picture of a spell: its icon in the colour of its school. Decorative: the name stands next to it. */
export function SpellArt({ spell, className = '' }: { spell: Pick<GuideSpell, 'index' | 'school'>; className?: string }) {
  return (
    <span className={`spell-art ${className}`} data-school={spell.school}>
      <svg viewBox="0 0 512 512" aria-hidden="true" focusable="false">
        <path d={iconPath('spells', spell.index)} fill="currentColor" />
      </svg>
    </span>
  );
}
