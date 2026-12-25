import type { CombatantView, CombatLogEvent } from '@dnd/shared';
import type { GameView } from './model.ts';
import { effectName } from './battle/effects.ts';
import { termName } from './labels.ts';

type ConditionId = CombatantView['conditions'][number];
type DamageType = Extract<CombatLogEvent['events'][number], { type: 'damage' }>['parts'][number]['type'];

/** What a word of the story is about; each has its own colour. */
export type WordKind = 'friend' | 'foe' | 'spell' | 'attack' | 'feature' | 'damage' | 'heal' | 'condition' | 'good' | 'bad' | 'math';

export interface Piece {
  text: string;
  kind?: WordKind;
}

/** The names that mean something at this table, by what they are. */
export type Named = ReadonlyMap<string, WordKind>;

/** "Goblin 2" is also met as "Goblin". */
const unnumbered = (name: string): string => name.replace(/ \d+$/, '');

/** What the server says of a feature: its index gets its name, a name stays. */
const nameOf = (source: string): string => (/^[a-z0-9-]+$/.test(source) ? termName(source) : source);

/** The features, and the spells that go on working, a line about this names as the reason for something. Goes with the server's describe.ts. */
function featuresOf(event: CombatLogEvent['events'][number]): string[] {
  switch (event.type) {
    case 'feature':
      return [termName(event.feature)];
    case 'damage':
      return [...event.parts.map(({ label }) => label), ...(event.boosts ?? []), ...(event.soaks ?? [])].filter((label) => label !== event.source).map(nameOf);
    case 'condition':
      return event.source ? [nameOf(event.source)] : [];
    case 'save':
      return [nameOf(event.source)];
    case 'effect':
      return [effectName(event.effect) ?? termName(event.effect)];
    default:
      return [];
  }
}

/** Everyone and everything the table has met so far by name. */
export function namedAt({ party, combat, events }: Pick<GameView, 'party' | 'combat' | 'events'>): Named {
  const named = new Map<string, WordKind>();
  const add = (name: string | undefined, kind: WordKind) => {
    if (name && name.length > 1 && !named.has(name)) named.set(name, kind);
  };
  const creature = (name: string, side: CombatantView['side']) => {
    if (side === 'neutral') return;
    add(name, side === 'party' ? 'friend' : 'foe');
    if (side === 'enemy') add(unnumbered(name), 'foe');
  };
  for (const { name } of party) creature(name, 'party');
  for (const { name, side } of combat?.combatants ?? []) creature(name, side);
  for (const event of events) {
    if (event.type !== 'combat') continue;
    for (const one of event.events) if (one.type === 'combat_start') for (const { name, side } of one.order) creature(name, side);
  }
  for (const { spells, spellItems } of party) for (const { name } of [...spells, ...spellItems.flatMap((item) => item.spells)]) add(name, 'spell');
  for (const event of events) {
    if (event.type !== 'combat') continue;
    // A spell that attacks is told as a spell.
    for (const one of event.events) if (one.type === 'spell') add(one.name, 'spell');
    for (const one of event.events) {
      if (one.type === 'attack') add(one.attack, 'attack');
      else for (const name of featuresOf(one)) add(name, 'feature');
    }
  }
  return named;
}

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/['’]/g, "['’]");
const plain = (text: string): string => text.replace(/’/g, "'");
const oneOf = (words: readonly string[]): string => words.map(escaped).join('|');

// As tables, so that the compiler asks for one that is missing.
const DAMAGE_TYPES: Readonly<Record<DamageType, true>> = {
  acid: true, bludgeoning: true, cold: true, fire: true, force: true, lightning: true, necrotic: true,
  piercing: true, poison: true, psychic: true, radiant: true, slashing: true, thunder: true,
};
const CONDITIONS: Readonly<Record<ConditionId, true>> = {
  blinded: true, charmed: true, deafened: true, frightened: true, grappled: true, incapacitated: true, invisible: true,
  paralyzed: true, petrified: true, poisoned: true, prone: true, restrained: true, stunned: true, unconscious: true,
};
const TYPES = oneOf(Object.keys(DAMAGE_TYPES).map(termName));
const AFFLICTIONS = oneOf([...Object.keys(CONDITIONS).map(termName), 'Concentration', 'Konsantrasyon']);

/** Said in the story and in the rules' lines alike. */
const ANYWHERE: ReadonlyArray<readonly [WordKind, string]> = [
  ['damage', `\\d+ (?:(?:${TYPES})(?:(?:, | ve | and |/| \\+ )(?:${TYPES}))* )?(?:damage|hasar(?:ı|ını|ına)?)`],
  ['heal', '\\+\\d+ (?:Temporary )?HP|[1-9]\\d* (?:Temporary )?Hit Points|\\+?[1-9]\\d* (?:Geçici )?Sağlık Puanı'],
  ['condition', `${AFFLICTIONS}|(?:Exhaustion|Bitkinlik)(?: \\d)?`],
];
/** Said this way only by the rules, where the words follow a pattern; in a story they are just words. */
const IN_RULES: ReadonlyArray<readonly [WordKind, string]> = [
  ['bad', "başarısız|ıska|öldü|yere düştü|0 Hit Points|0 Sağlık Puanı|(?<=, )(?:miss|failure|died|automatic failure)|(?<= )(?:is down|died)(?=\\.)"],
  ['good', 'başarılı|isabet|Critical Hit|Kritik Vuruş|(?<=, )(?:hit|success|automatic success)(?=[ .,])'],
  ['math', 'd20 \\d+(?:/\\d+)*(?: [+−-] \\d+)*(?: = \\d+)?|(?<=\\) )[+−-] \\d+(?: [+−-] \\d+)*(?: = \\d+)?|(?:DC|AC|Zorluk Derecesi|Zırh Sınıfı) \\d+|\\+ (?:gizli|hidden) bonus'],
  // Slow is left to the spell of that name: what the mastery does is told as "Slowed".
  ['feature', 'Advantage|Disadvantage|Avantaj|Dezavantaj|Opportunity Attack|Fırsat Saldırısı|Resistance|Vulnerability|Immunity|Direnç|Savunmasızlık|Bağışıklık|Evasion|Cleave|Graze|Nick|Push|Sap|Slowed|Topple|Vex'],
];

/** Finds the words of a text that have a colour. `rules`: the text is a line of the rules, not someone's story. */
export type Reader = (text: string, rules: boolean) => Piece[];

export function readerOf(named: Named): Reader {
  const kinds = new Map([...named].map(([name, kind]) => [plain(name), kind]));
  // "Fire Bolt" before "Fire": the longer name wins.
  const names = [...named.keys()].sort((a, b) => b.length - a.length);
  const patternOf = (groups: ReadonlyArray<readonly [WordKind, string]>) =>
    new RegExp(`(?<![\\p{L}\\p{N}])(?:${names.length > 0 ? `(?<name>${oneOf(names)})|` : ''}${groups.map(([kind, words]) => `(?<${kind}>${words})`).join('|')})(?![\\p{L}\\p{N}])`, 'gu');
  const story = patternOf(ANYWHERE);
  const rule = patternOf([...IN_RULES, ...ANYWHERE]);
  return (text, rules) => {
    const pieces: Piece[] = [];
    let from = 0;
    for (const match of text.matchAll(rules ? rule : story)) {
      const [group] = Object.entries(match.groups ?? {}).find(([, found]) => found !== undefined) ?? [];
      const kind = group === 'name' ? kinds.get(plain(match[0])) : (group as WordKind | undefined);
      if (!kind) continue;
      if (match.index > from) pieces.push({ text: text.slice(from, match.index) });
      pieces.push({ text: match[0], kind });
      from = match.index + match[0].length;
    }
    if (from < text.length) pieces.push({ text: text.slice(from) });
    return pieces;
  };
}
