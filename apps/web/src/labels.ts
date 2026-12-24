import { SKILL_ABILITY as RULES_SKILL_ABILITY, type DiceRollEvent, type TableSettings, type TimeView } from '@dnd/shared';
import { locale, t } from './i18n.ts';
import type { D20Event, FightRoll, LandedRoll, LastingCondition, RollRequest } from './model.ts';

/**
 * D&D terms stay in English everywhere (abilities, skills, classes, conditions,
 * DC, Advantage and so on); only the surrounding interface text is Turkish.
 */

const LOWERCASE_WORDS = new Set(['of', 'the', 'and', 'on', 'from']);

/** Index words that lost their apostrophe. */
const POSSESSIVES: Readonly<Record<string, string>> = {
  arcanists: 'Arcanist’s',
  commanders: 'Commander’s',
  devils: 'Devil’s',
  dragons: 'Dragon’s',
  hunters: 'Hunter’s',
  lands: 'Land’s',
  monks: 'Monk’s',
  natures: 'Nature’s',
  paladins: 'Paladin’s',
  physicians: 'Physician’s',
  stalkers: 'Stalker’s',
  thieves: 'Thieves’',
  tricksters: 'Trickster’s',
};

/** Indexes that the word rules below would spell wrong. */
const NAMES: Readonly<Record<string, string>> = {
  'beasts-strike': 'Beast’s Strike',
  'case-crossbow-bolt': 'Case, Crossbow Bolt',
  'case-map-or-scroll': 'Case, Map or Scroll',
  'crusaders-mantle': 'Crusader’s Mantle',
  'dark-ones-blessing': 'Dark One’s Blessing',
  'dark-ones-own-luck': 'Dark One’s Own Luck',
  'dragons-breath': 'Dragon’s Breath',
  'enlarge-reduce': 'Enlarge/Reduce',
  'fey-touched': 'Fey-Touched',
  'heroes-feast': 'Heroes’ Feast',
  'hunters-mark': 'Hunter’s Mark',
  'jallarzis-storm-of-radiance': 'Jallarzi’s Storm of Radiance',
  'pot-iron': 'Pot, Iron',
  'psi-guarded-mind': 'Guarded Mind',
  'psi-powered-leap': 'Psi-Powered Leap',
  'revelation-in-flesh': 'Revelation in Flesh',
  'shadow-touched': 'Shadow-Touched',
  'war-gods-blessing': 'War God’s Blessing',
  'yolandes-regal-presence': 'Yolande’s Regal Presence',
};

/** "sleight-of-hand" becomes "Sleight of Hand". */
export function termName(index: string): string {
  const known = NAMES[index];
  if (known) return known;
  return index
    .split('-')
    .map((word, position) =>
      position > 0 && LOWERCASE_WORDS.has(word) ? word : (POSSESSIVES[word] ?? word.charAt(0).toUpperCase() + word.slice(1)),
    )
    .join(' ');
}

/** One of the options a feature offers, by the build field the pick goes into: a Primal Companion's "land" is a Beast of the Land. */
export function optionName(field: string, option: string): string {
  return field === 'companion' ? `Beast of the ${termName(option)}` : termName(option);
}

/** A limited feature as the sheet lists it; "free-cast:divine-smite" is the casting of that spell without a slot. */
export function resourceName(key: string): string {
  return key.startsWith('free-cast:') ? t('{length} (Büyü Hanesi harcamadan)', { length: termName(key.slice('free-cast:'.length)) }) : termName(key);
}

/** "str" becomes "STR". */
export function abilityName(index: string): string {
  return index.toUpperCase();
}

const ABILITY_NAMES: Readonly<Record<string, string>> = {
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma',
};

/** "str" becomes "Strength". */
export function abilityFullName(index: string): string {
  return ABILITY_NAMES[index] ?? abilityName(index);
}

/** The ability each skill normally uses, for the icon and the label beside a skill. */
/** The ways of setting the ability scores of a new character. */
export const METHOD_NAMES: Readonly<Record<TableSettings['abilityMethods'][number], string>> = {
  'standard-array': 'Standard Array',
  'point-buy': 'Point Buy',
  rolled: t('Zar at (4d6)'),
};

export const SKILL_ABILITY: Readonly<Record<string, string>> = RULES_SKILL_ABILITY;

const MODE_LABELS: Record<D20Event['mode'], string> = {
  normal: '',
  advantage: 'Advantage',
  disadvantage: 'Disadvantage',
};

export function signed(value: number): string {
  return value < 0 ? `−${Math.abs(value)}` : `+${value}`;
}

function spacedSigned(value: number): string {
  return value < 0 ? `− ${Math.abs(value)}` : `+ ${value}`;
}

const FIGHT_ROLLS: Readonly<Record<FightRoll['roll'], string>> = {
  attack: 'Attack roll',
  death: 'Death Saving Throw',
  initiative: 'Initiative',
};

/** "Athletics (STR) check"; a fight names the skill alone, or neither. */
const checkName = (skill: string | undefined, ability: string): string =>
  skill ? `${termName(skill)}${ability && ` (${ability})`} check` : `${ability || 'Ability'} check`;

/** What is being rolled, without the character: "Athletics (STR) check, Advantage" or "DEX saving throw". */
export function checkSubject(event: LandedRoll): string {
  const mode = MODE_LABELS[event.mode];
  const subject =
    event.type === 'fight_roll'
      ? FIGHT_ROLLS[event.roll]
      : event.type === 'saving_throw'
        ? `${abilityName(event.ability)} saving throw`
        : [checkName(event.skill, abilityName(event.ability)), event.tool && termName(event.tool)].filter(Boolean).join(', ');
  return `${subject}${mode ? `, ${mode}` : ''}`;
}

export function checkTitle(event: D20Event): string {
  return `${event.characterName}: ${checkSubject(event)}`;
}

/** What came on top of the modifier; a reroll adds no number. */
export const extraMath = ({ label, value }: { label: string; value: number }): string => ` ${value === 0 ? '' : `${spacedSigned(value)} `}(${label})`;

/** Why no die was rolled: "Zar atılmadı: Unconscious". Null when one was. */
export function noDie(event: LandedRoll): string | null {
  if (event.rolls.length > 0) return null;
  return t('Zar atılmadı: {reason}', { reason: (event.extra ?? []).map(({ label }) => label.replace(/: fails automatically$/, '')).join(', ') });
}

export function checkMath(event: D20Event): string {
  const none = noDie(event);
  if (none) return none;
  const dice = event.rolls.length > 1 ? `[${event.rolls.join(', ')}] ${event.natural}` : `${event.natural}`;
  const extra = (event.extra ?? []).map((part) => extraMath(part)).join('');
  return `${dice} ${spacedSigned(event.modifier)}${extra} = ${event.total}${event.dc > 0 ? `, DC ${event.dc}` : ''}`;
}

const CONDITION_ENDS: Readonly<Record<LastingCondition['ends'], string>> = {
  short: t('Kısa ya da Uzun Dinlenme ile geçer'),
  long: t('Uzun Dinlenme ile geçer'),
  cure: t('Tedavi edilene kadar sürer'),
};

export const conditionEnds = (ends: LastingCondition['ends']): string => CONDITION_ENDS[ends];

/** What the character sheet says under a condition: where it came from, when it ends and what else it does. */
export function conditionNote({ source, ends, rides, wakes, slows }: LastingCondition): string {
  return [
    source,
    rides ? t('{condition} geçince biter', { condition: termName(rides) }) : conditionEnds(ends),
    wakes && t('Hasar alınca biter'),
    slows && t('Hareket Hızı yarıya iner'),
  ]
    .filter(Boolean)
    .join(' · ');
}

export const exhaustionName = (level: number): string => `Exhaustion ${level}`;

/** What a roll led to, a line for each: the damage taken, the condition that stays, the Death Saving Throws so far. */
export function rollOutcome(event: LandedRoll): string[] {
  // Standing up again and dying end the count.
  if (event.type === 'fight_roll' && event.deathSaves && (event.result === 'success' || event.result === 'failure')) return [t('{successes} başarı, {failures} başarısızlık', event.deathSaves)];
  if (event.type !== 'saving_throw' || !event.outcome) return [];
  const { damage, condition, also = [], played, exhaustion } = event.outcome;
  const lines: string[] = [];
  if (damage) {
    lines.push([`${damage.taken} ${damage.type ? `${termName(damage.type)} ` : ''}damage`, damage.resisted && 'Resistance', damage.dead ? t('öldü') : damage.down && '0 HP'].filter(Boolean).join(' · '));
  }
  if (condition?.applied) {
    const names = [condition.id, ...also].map(termName).join(', ');
    lines.push(`${names} · ${condition.hours === undefined ? conditionEnds(condition.ends) : t('{hours} saat', { hours: condition.hours })}`);
  }
  if (condition?.immune) lines.push(`${termName(condition.id)} · Immunity`);
  if (exhaustion) lines.push([exhaustionName(exhaustion.level), exhaustion.dead && t('öldü')].filter(Boolean).join(' · '));
  // Someone already down plays no rounds.
  if (played && played.rounds > 0) {
    lines.push(
      [
        played.conditions.map(termName).join(', '),
        t('{rounds} tur sürdü', { rounds: played.rounds }),
        played.damage > 0 && `${played.damage} damage`,
        played.dead ? t('öldü') : played.down && '0 HP',
      ]
        .filter(Boolean)
        .join(' · '),
    );
  }
  return lines;
}

export function rollMath(event: DiceRollEvent): string {
  const parts = event.result.terms.map((term, index) => {
    const body = `[${term.rolls.join(', ')}]`;
    if (index === 0) return term.sign < 0 ? `− ${body}` : body;
    return `${term.sign < 0 ? '−' : '+'} ${body}`;
  });
  if (event.result.modifier !== 0) {
    parts.push(parts.length === 0 ? `${event.result.modifier}` : spacedSigned(event.result.modifier));
  }
  return parts.join(' ');
}

export function clock(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
}

const MINUTES_PER_DAY = 24 * 60;

/** An hour of the game's clock: "18:30". */
export const hourText = ({ hour, minute }: Pick<TimeView, 'hour' | 'minute'>): string => `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

/** When something ends by the game's clock (`at` counts its minutes): the hour, and the day too unless that is today. */
export function endText(at: number, now: TimeView | undefined): string {
  const day = Math.floor(at / MINUTES_PER_DAY) + 1;
  const hour = hourText({ hour: Math.floor((at % MINUTES_PER_DAY) / 60), minute: at % 60 });
  return day === now?.day ? t('Bitiş {hour}', { hour }) : t('Bitiş {day}. gün {hour}', { day, hour });
}

/** A wait of so many minutes: "6 sa 30 dk". */
export function waitText(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours > 0 && t('{hours} sa', { hours }), (rest > 0 || hours === 0) && t('{minutes} dk', { minutes: rest })].filter(Boolean).join(' ');
}

/** A damage formula as people read it: without dice it is one number ("1-1" is 0), with dice the minus is a real minus sign. */
export function plainDamage(formula: string): string {
  const flat = /^(\d+)([+-]\d+)$/.exec(formula);
  return flat ? String(Math.max(0, Number(flat[1]) + Number(flat[2]))) : formula.replace('-', '−');
}

/** What a roll that is still to be made is about: "DEX saving throw, Advantage". */
export function rollSubject(request: RollRequest): string {
  const ability = request.ability ? abilityName(request.ability) : '';
  const mode = MODE_LABELS[request.mode];
  const kinds = {
    save: `${ability} saving throw`,
    check: checkName(request.skill, ability),
    ...FIGHT_ROLLS,
  };
  return `${kinds[request.roll]}${mode ? `, ${mode}` : ''}`;
}

/** What the roll is for: "Longsword → Goblin 2", or nothing where the source only repeats the subject. */
export function rollReason({ roll, source, target }: RollRequest): string {
  const named = source && !(roll in FIGHT_ROLLS && source === FIGHT_ROLLS[roll as FightRoll['roll']]) ? reasonName(source) : '';
  return [named, target].filter(Boolean).join(' → ');
}

const VERDICTS: Readonly<Record<NonNullable<FightRoll['result']>, { text: string; good: boolean }>> = {
  critical: { text: 'Critical Hit', good: true },
  hit: { text: t('İsabet'), good: true },
  miss: { text: t('Iska'), good: false },
  success: { text: t('Başarılı'), good: true },
  failure: { text: t('Başarısız'), good: false },
  stable: { text: t('Durumu stabil'), good: true },
  revived: { text: t('1 Sağlık Puanı ile ayağa kalktı'), good: true },
  dead: { text: t('Öldü'), good: false },
};

/** How the roll went, in a word. Null for one that only counts. */
export function rollVerdict(event: LandedRoll): { text: string; good: boolean } | null {
  if (event.type === 'fight_roll') return event.result && VERDICTS[event.result];
  return VERDICTS[event.success ? 'success' : 'failure'];
}

/** What the rules engine says about the situation, where no rule has a name for it. */
const CIRCUMSTANCES: Readonly<Record<string, string>> = {
  'enemy within 5 feet': t('5 ft içinde düşman var'),
  'long range': t('Uzun menzil'),
  underwater: t('Su altı'),
  'species trait': t('Irk özelliği'),
  'target Blinded': t('Hedef Kör'),
  'target Restrained': t('Hedef Zapt Edilmiş'),
  'target dancing': t('Hedef dans ediyor'),
  'target helpless': t('Hedef kendini koruyamıyor'),
  'target reckless': t('Hedef Reckless Attack yaptı'),
  'unseen attacker': t('Hedef saldıranı görmüyor'),
  'Heavy weapon': t('Ağır silah'),
};

/** A reason the rules engine or the GM gives: an index such as "shield-bash" gets its name, a sentence stays. */
export const reasonName = (reason: string): string => CIRCUMSTANCES[reason] ?? (/^[a-z0-9-]+$/.test(reason) ? termName(reason) : reason);
