import type { Character, CharacterSheet, RunningSpell } from '../character.ts';
import { lastsLong, spanMinutes, type SpellInfo } from '../content.ts';
import type { Rng } from '../rng.ts';
import { spellNumbers, type Ctx } from './core.ts';
import { backInPlace, freeEncounter } from './setup.ts';
import { SPELLS } from './spells/index.ts';
import type { Combatant, CombatEvent } from './types.ts';

/**
 * Spells that go on between fights (`Character.running`): what a character cast on the road and still concentrates on,
 * or that runs by its own clock. The Game Master tells what most of them do. A few do in a fight what its rules say,
 * and those are at work as the fight begins: whoever was Invisible at the door still is behind it.
 */

/** The spells of ten minutes or more that a fight begins with: they help their target and ask for no roll. */
export const CARRIED: ReadonlySet<string> = new Set([
  'barkskin',
  'elemental-weapon',
  'enhance-ability',
  'expeditious-retreat',
  'fire-shield',
  'fly',
  'freedom-of-movement',
  'gaseous-form',
  'invisibility',
  'longstrider',
  'magic-weapon',
  'pass-without-trace',
  'polymorph',
  'protection-from-energy',
  'protection-from-evil-and-good',
  'protection-from-poison',
  'see-invisibility',
  'shapechange',
  'shield-of-faith',
  'stoneskin',
  'true-polymorph',
  'true-seeing',
  'warding-bond',
]);

/** A new form comes with Temporary Hit Points of its own, which a second fight would hand out again: these end with the first. */
const FORMS: ReadonlySet<string> = new Set(['polymorph', 'true-polymorph', 'shapechange']);

/** What a casting between fights leaves running, or undefined for one that is over at once or within minutes. */
export function runningSpell(info: SpellInfo | undefined, cast: Extract<CombatEvent, { type: 'spell' }>, now: number): RunningSpell | undefined {
  // One whose rules work outside a fight as well is kept as what it does (`LongEffect`, a companion).
  if (!info || cast.into || !cast.narrative || SPELLS[cast.spell]?.outside || !lastsLong(info.duration)) return undefined;
  const minutes = spanMinutes(info.duration);
  if (minutes === undefined) return undefined;
  return {
    spell: cast.spell,
    name: cast.name,
    slotLevel: cast.slotLevel || info.level,
    targets: [...cast.targets],
    ...(cast.choice !== undefined ? { choice: cast.choice } : {}),
    ...(info.concentration ? { concentration: true as const } : {}),
    endsAt: now + minutes,
  };
}

/** The caster's record with one more spell that runs: one Concentration at a time, and no spell twice. */
export function withRunning(character: Character, spell: RunningSpell): Character {
  const others = (character.running ?? []).filter((other) => other.spell !== spell.spell && !(other.concentration && spell.concentration));
  return { ...character, running: [...others, spell] };
}

/** Whoever falls to 0 Hit Points concentrates on nothing. */
export function lapsed(character: Character): Character {
  if (!character.running || (character.hp > 0 && !character.dead)) return character;
  const { running, ...rest } = character;
  const left = running.filter((spell) => !spell.concentration);
  return left.length > 0 ? { ...rest, running: left } : rest;
}

/** The record after a fight: the forms that spells gave are over. */
export function shedForms(character: Character): Character {
  if (!character.running?.some((spell) => FORMS.has(spell.spell))) return character;
  const { running, ...rest } = character;
  const left = running.filter((spell) => !FORMS.has(spell.spell));
  return left.length > 0 ? { ...rest, running: left } : rest;
}

const knownBy = (sheet: CharacterSheet | undefined, spell: string) => [...(sheet?.spells ?? []), ...(sheet?.gearSpells ?? [])].find((known) => known.index === spell);

/**
 * The fighters as a fight finds them, with the spells that were already running on them at work. Nothing is spent and
 * nobody is told: the casting was, when it happened.
 */
export function alreadyCast(fighters: readonly Combatant[], casters: readonly Character[], rng: Rng): Combatant[] {
  const due = casters.flatMap((caster) => (caster.running ?? []).filter((spell) => CARRIED.has(spell.spell)).map((spell) => ({ caster: caster.id, spell })));
  if (due.length === 0) return [...fighters];
  const ctx: Ctx = { enc: freeEncounter([...fighters]), rng, events: [] };
  for (const { caster: id, spell } of due) {
    const caster = ctx.enc.combatants[id];
    const mechanics = SPELLS[spell.spell];
    const known = knownBy(caster?.sheet, spell.spell);
    if (!caster || !mechanics || !known) continue;
    const targets = (mechanics.target.type === 'self' ? [id] : spell.targets).flatMap((target) => ctx.enc.combatants[target] ?? []).filter((target) => !target.dead && (mechanics.fits?.(target) ?? true));
    if (targets.length === 0) continue;
    if (spell.concentration) delete caster.concentration;
    mechanics.cast({
      ctx,
      caster,
      spell: known,
      targets,
      castLevel: spell.slotLevel,
      up: Math.max(0, spell.slotLevel - known.level),
      usedSlot: false,
      state: { empowered: false },
      ...spellNumbers(caster, known),
      ...(spell.choice !== undefined ? { choice: spell.choice } : {}),
    });
  }
  return backInPlace(fighters, ctx.enc);
}
