import type { GuideSpell } from './api.ts';

export interface SpellFilter {
  text: string;
  class: string;
  level: string;
  school: string;
  ritual: boolean;
  concentration: boolean;
  /** Only the spells the engine works out itself. */
  engine: boolean;
}

/** The filter an address asks for, so a filtered list can be passed on as a link. */
export const readFilter = (search: URLSearchParams): SpellFilter => ({
  text: search.get('q') ?? '',
  class: search.get('class') ?? '',
  level: search.get('level') ?? '',
  school: search.get('school') ?? '',
  ritual: search.has('ritual'),
  concentration: search.has('concentration'),
  engine: search.has('engine'),
});

/** The part of an address that asks for a filter; what is not filtered is not in it. */
export function writeFilter(filter: SpellFilter): Record<string, string> {
  const { text, ritual, concentration, engine, ...picked } = filter;
  const all = { q: text, ...picked, ritual: ritual ? '1' : '', concentration: concentration ? '1' : '', engine: engine ? '1' : '' };
  return Object.fromEntries(Object.entries(all).filter(([, value]) => value !== ''));
}

/** For comparing what was typed: no case, no punctuation, and "hunter's" finds "Hunter’s Mark". */
const plain = (text: string): string => text.toLowerCase().replace(/\u0131/g, 'i').replace(/[^a-z0-9]+/g, '');

export const nameHas = (name: string, typed: string): boolean => plain(name).includes(plain(typed));

export function filterSpells(spells: readonly GuideSpell[], filter: SpellFilter): GuideSpell[] {
  return spells.filter(
    (spell) =>
      nameHas(spell.name, filter.text) &&
      (!filter.class || spell.classes.includes(filter.class)) &&
      (!filter.level || spell.level === Number(filter.level)) &&
      (!filter.school || spell.school === filter.school) &&
      (!filter.ritual || spell.ritual) &&
      (!filter.concentration || spell.concentration) &&
      (!filter.engine || spell.supported),
  );
}

/** The highest slot a character of the game can spend: rows above it would promise what nobody can cast. */
const HIGHEST_SLOT = 6;

export interface PowerRow {
  /** A slot level, or the character level a cantrip grows at. */
  level: number;
  dice: string;
}

/** What the spell deals or heals at each level it can be cast at; empty when there is one row or none. */
export function powerRows({ level, damage, healing }: GuideSpell): PowerRow[] {
  const byLevel = level === 0 ? damage?.byCharacterLevel : (damage?.bySlotLevel ?? healing);
  // The game ends at level 12, before the third step of a cantrip.
  const last = level === 0 ? 12 : HIGHEST_SLOT;
  const rows = Object.entries(byLevel ?? {})
    .map(([at, dice]) => ({ level: Number(at), dice: dice.replace(/\bMOD\b/, 'modifier') }))
    .filter((row) => row.level <= last);
  return rows.length > 1 ? rows : [];
}
