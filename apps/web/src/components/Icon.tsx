import { termName } from '../labels.ts';
import { ICON_PATHS, type IconName } from '../iconPaths.ts';

/** A game-icons.net glyph, drawn in the current text colour. Decorative: pair it with text. */
export function Icon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg
      className={className ? `icon ${className}` : 'icon'}
      viewBox="0 0 512 512"
      aria-hidden="true"
      focusable="false"
    >
      <path d={ICON_PATHS[name]} fill="currentColor" />
    </svg>
  );
}

function known(key: string): key is IconName {
  return Object.hasOwn(ICON_PATHS, key);
}

/** The icon that stands in for a character until portraits exist. */
export function classIcon(className: string): IconName {
  const key = className.toLowerCase();
  return known(key) ? key : 'adventurer';
}

/** The mark of someone these conditions hold; `conditions` are their names on the screen. */
export const conditionIcon = (conditions: readonly string[]): IconName => (conditions.includes(termName('unconscious')) ? 'night-sleep' : conditions.includes(termName('poisoned')) ? 'poison-bottle' : 'evil-eyes');

export function abilityIcon(ability: string): IconName | null {
  return known(ability) ? ability : null;
}

const DIE_SHAPES: Record<number, string> = {
  4: '12,3 22,21 2,21',
  6: '4,4 20,4 20,20 4,20',
  8: '12,2 21,12 12,22 3,12',
  10: '12,2 21,10 12,22 3,10',
  12: '12,2 22,9.5 18,21 6,21 2,9.5',
  20: '12,2 21,7 21,17 12,22 3,17 3,7',
};

/** The outline of a die as seen from the front; a d100 is drawn as a pair of d10s. */
export function DieShape({ sides }: { sides: number }) {
  const shape = DIE_SHAPES[sides];
  return (
    <svg className="icon die-shape" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {shape ? (
        <polygon points={shape} />
      ) : (
        <>
          <polygon points="8,5 14,10.5 8,19 2,10.5" />
          <polygon points="16,5 22,10.5 16,19 10,10.5" />
        </>
      )}
    </svg>
  );
}
