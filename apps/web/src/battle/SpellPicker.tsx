import { useEffect, useRef, useState, type ReactNode } from 'react';
import { t } from '../i18n.ts';
import type { IconName } from '../iconPaths.ts';
import { Icon } from '../components/Icon.tsx';
import { spellHas } from '../guide/spellNames.ts';

/** A long list of spells that something offers besides the caster's own, one level at a time: a Wish, a Divine Intervention. */
export function SpellPicker<Spell extends { spell: string; name: string; level: number }>(props: { icon: IconName; title: string; hint?: string; spells: readonly Spell[]; button: (spell: Spell) => ReactNode }) {
  const { icon, title, hint, spells, button } = props;
  const levels = [...new Set(spells.map(({ level }) => level))].sort((a, b) => b - a);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [picked, setPicked] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  // It stands under the caster's own spells, so what opens would be out of sight.
  useEffect(() => {
    if (open) box.current?.scrollIntoView({ block: 'start' });
  }, [open]);
  // The list changes as the fight goes on; the strongest spells come first.
  const level = picked !== null && levels.includes(picked) ? picked : levels[0];
  const wanted = typed.trim();
  const found = spells.filter((spell) => (wanted ? spellHas({ index: spell.spell, name: spell.name }, wanted) : spell.level === level));

  return (
    <div ref={box} className="spell-picker">
      <div className="turn-buttons">
        <button type="button" className={`ghost small${open ? ' armed' : ''}`} aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className="turn-name">
            <Icon name={icon} />
            {title}
          </span>
          <small>{t('{count} büyü', { count: spells.length })}</small>
        </button>
      </div>
      {open && (
        <>
          {hint && <span className="hint">{hint}</span>}
          <div className="turn-buttons">
            <input type="search" value={typed} placeholder={t('Büyü adı')} aria-label={t('Büyü adı')} onChange={(event) => setTyped(event.target.value)} />
            {!wanted && (
              <label className="check-line">
                {t('Seviye')}
                <select value={level} onChange={(event) => setPicked(Number(event.target.value))}>
                  {levels.map((one) => (
                    <option key={one} value={one}>
                      {one}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <div className="turn-buttons">{found.map(button)}</div>
          {found.length === 0 && <span className="hint">{t('Bu adda büyü yok.')}</span>}
        </>
      )}
    </div>
  );
}
