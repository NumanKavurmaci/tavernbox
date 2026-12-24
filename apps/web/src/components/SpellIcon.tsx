import { useEffect, useState } from 'react';
import { spellIcon } from '../battle/actionIcons.ts';
import { Icon } from './Icon.tsx';

type Drawing = (spell: string) => string | undefined;

let drawings: Drawing | null = null;
let coming: Promise<void> | undefined;

/** The guide's drawings, one for every spell: a large file, so it comes with the first spell on the screen. */
const fetchDrawings = () =>
  (coming ??= import('../guide/art.ts').then(
    ({ iconPath }) => {
      drawings = (spell) => iconPath('spells', spell);
    },
    () => {
      coming = undefined;
    },
  ));

/** The picture of one spell, the same as in the guide; until that is here, the one for its kind. `tone` is the type of its damage. */
export function SpellIcon({ spell, tone }: { spell: string; tone?: string | undefined }) {
  const [, redraw] = useState(drawings !== null);
  useEffect(() => {
    if (drawings) return;
    let wanted = true;
    void fetchDrawings().then(() => wanted && redraw(true));
    return () => {
      wanted = false;
    };
  }, []);
  const className = tone ? `damage-${tone}` : undefined;
  const path = drawings?.(spell);
  if (!path) return <Icon name={spellIcon(spell)} {...(className ? { className } : {})} />;
  return (
    <svg className={className ? `icon ${className}` : 'icon'} viewBox="0 0 512 512" aria-hidden="true" focusable="false">
      <path d={path} fill="currentColor" />
    </svg>
  );
}
