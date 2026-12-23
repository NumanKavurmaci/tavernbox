import { useDeferredValue, useMemo } from 'react';
import { t } from '../i18n.ts';
import { termName } from '../labels.ts';
import type { GuideSpell } from './api.ts';
import { guideHref } from './route.ts';
import { SpellCard } from './SpellCard.tsx';
import { filterSpells, readFilter, writeFilter, type SpellFilter } from './spells.ts';
import { levelName } from './words.ts';

const unique = (values: readonly string[]): string[] => [...new Set(values)].sort();

export function SpellList({ spells, search, filter: show }: { spells: readonly GuideSpell[]; search: URLSearchParams; filter: (href: string) => void }) {
  const filter = readFilter(search);
  const change = (next: Partial<SpellFilter>) => show(guideHref(['spells'], writeFilter({ ...filter, ...next })));
  const query = useDeferredValue(search.toString());
  const found = useMemo(() => filterSpells(spells, readFilter(new URLSearchParams(query))), [spells, query]);
  const { classes, schools, levels } = useMemo(
    () => ({ classes: unique(spells.flatMap((spell) => spell.classes)), schools: unique(spells.map(({ school }) => school)), levels: unique(spells.map(({ level }) => String(level))) }),
    [spells],
  );
  const filtered = Object.keys(writeFilter(filter)).length > 0;
  return (
    <>
      <h1>Spells</h1>
      <div className="guide-filters">
        <input type="search" value={filter.text} placeholder={t('Büyü adı')} aria-label={t('Büyü adı')} onChange={(event) => change({ text: event.target.value })} />
        <Pick label="Class" value={filter.class} onChange={(value) => change({ class: value })} options={classes.map((id) => [id, termName(id)])} />
        <Pick label={t('Seviye')} value={filter.level} onChange={(level) => change({ level })} options={levels.map((level) => [level, levelName(Number(level))])} />
        <Pick label="School" value={filter.school} onChange={(school) => change({ school })} options={schools.map((id) => [id, termName(id)])} />
        <Toggle label="Ritual" on={filter.ritual} onChange={(ritual) => change({ ritual })} />
        <Toggle label="Concentration" on={filter.concentration} onChange={(concentration) => change({ concentration })} />
        <Toggle label={t('Motorun hesapladıkları')} on={filter.engine} onChange={(engine) => change({ engine })} />
      </div>
      <p className="hint guide-count" aria-live="polite">
        {t('{n} büyü', { n: found.length })}
        {filtered && (
          <button type="button" className="ghost small" onClick={() => show(guideHref(['spells']))}>
            {t('Süzgeçleri temizle')}
          </button>
        )}
      </p>
      {levels.map((level) => {
        const cards = found.filter((spell) => String(spell.level) === level);
        return (
          cards.length > 0 && (
            <section key={level}>
              <h2>{level === '0' ? 'Cantrips' : levelName(Number(level))}</h2>
              <div className="guide-cards">
                {cards.map((spell) => (
                  <SpellCard key={spell.index} spell={spell} />
                ))}
              </div>
            </section>
          )
        );
      })}
    </>
  );
}

function Pick({ label, value, options, onChange }: { label: string; value: string; options: readonly (readonly [string, string])[]; onChange: (value: string) => void }) {
  return (
    <select value={value} aria-label={label} onChange={(event) => onChange(event.target.value)}>
      <option value="">{t('{label}: hepsi', { label })}</option>
      {options.map(([id, name]) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
    </select>
  );
}

function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" className="ghost small guide-toggle" aria-pressed={on} onClick={() => onChange(!on)}>
      {label}
    </button>
  );
}
