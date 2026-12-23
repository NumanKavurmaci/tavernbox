import type { CombatLogEvent, GameEvent, TableSettings } from '@dnd/shared';
import { currentLanguage } from '../i18n.ts';
import { termName } from '../labels.ts';
import type { Someone } from '../logLines.ts';
import english from './voices.en.json';
import turkish from './voices.tr.json';

/**
 * What enemies shout in a fight, and how the log tells of their deaths. No AI writes any of it: the words
 * come from voices.tr.json and voices.en.json, and which of them is taken follows from the event's place
 * in the log and the little that was said before it. So everyone at the table reads the same.
 */

type Entry = CombatLogEvent['events'][number];
type Moment = 'start' | 'attack' | 'hurt' | 'triumph' | 'death';
type Family = keyof typeof turkish.voices;
type Body = keyof typeof turkish.ends;
interface Voice {
  cry: readonly string[];
  hurt: readonly string[];
  death: readonly string[];
  /** Only of a family some of which can speak. */
  words?: Readonly<Record<Moment, readonly string[]>>;
}

export interface Cry {
  by: string;
  text: string;
}

/** What is told of one piece of the log beyond the rules' own lines, each by the place of the entry it goes with. */
export interface Told {
  cries: ReadonlyMap<number, Cry>;
  /** How an enemy died, in place of the plain line. */
  deaths: ReadonlyMap<number, string>;
}
/** By the number of the event. */
export type Tale = ReadonlyMap<number, Told>;

const FAMILIES: ReadonlyArray<readonly [RegExp, Family]> = [
  [/skeleton/, 'bones'],
  [/zombie|claws/, 'zombie'],
  [/(?<!hob)goblin|bugbear/, 'goblin'],
  [/kobold/, 'kobold'],
  [/swarm-of-insects|spider|scorpion|centipede|crab|wasp|beetle|ettercap|ankheg|rust-monster|remorhaz|chuul|drider|worm/, 'crawler'],
  [/dragon|wyvern/, 'dragon'],
  [/lich|mummy|vampire-(?!familiar)|wight|ghoul|ghast/, 'grave'],
  [/ghost|specter|shadow|wraith|wisp/, 'ghost'],
  [/vampire-familiar|bandit|tough|pirate|spy|scout|assassin/, 'outlaw'],
  [/cultist/, 'cultist'],
  [/mage|priest|druid/, 'caster'],
  [/hag$/, 'hag'],
  [/devil|imp$|quasit|balor|dretch|erinyes|glabrezu|hezrou|cubus|lemure|marilith|nalfeshnee|fiend|rakshasa|vrock|oni$/, 'fiend'],
  [/centaur|dryad|satyr|sprite/, 'fey'],
  [/deva|planetar|solar|sphinx|couatl|guardian-naga|unicorn|(?:cloud|storm)-giant/, 'celestial'],
  [/shrub|tree|treant|fungus|mound/, 'plant'],
  [/elemental|mephit|magmin|azer|djinni|efreeti|stalker|xorn/, 'elemental'],
  [/golem|animated|shield-guardian|homunculus|gargoyle/, 'construct'],
  [/pudding|ooze|cube|jelly|mouther|roper|grick|mimic/, 'ooze'],
  [/hound|jackal|mastiff|hyena|dog$|worg|^(?:dire-)?wolf$|werewolf-wolf/, 'wolf'],
  [/lion|tiger$|panther|cat$|griffon|chimera/, 'cat'],
  [/shark|piranha|seahorse|whale|octopus|plesiosaurus|archelon/, 'fish'],
  [/horse|pony|mule|camel|deer|elk|goat|nightmare|hippogriff|pegasus/, 'hoof'],
  [/eagle|hawk|raven|owl$|vulture|roc$|axe-beak|cockatrice|pteranodon/, 'bird'],
  [/bat$|bats$|(?:^|-)rats?$|weasel|stirge|darkmantle|cloaker/, 'squeak'],
  [/snake|basilisk|lizard|crocodile|hydra|salamander/, 'snake'],
  [/frog|toad/, 'frog'],
  [/(?<!were)bear|boar$|ape$|baboon|badger|bulette|behir|gorgon|tarrasque|saur|triceratops|elephant|mammoth|rhinoceros|hippopotamus/, 'beast'],
  [/giant$|ogre|troll|ettin|gnoll|minotaur|grimlock|merrow|sahuagin|berserker/, 'brute'],
  [/guard|hobgoblin|knight|gladiator|warrior|noble|commoner|merfolk/, 'soldier'],
];

/** Those of a family with words who have none the party would understand: their stat blocks list no Common and no telepathy. */
const WORDLESS =
  /gargoyle|(?:flesh|iron|stone)-golem|animated|shield-guardian|homunculus|wyrmling|dragon-turtle|pseudodragon|wyvern|(?:fire|frost|hill|stone)-giant|troll|ettin|gnoll|minotaur|grimlock|merrow|sahuagin|centaur|dryad|specter|shadow|-elemental|mephit|magmin|azer|djinni|efreeti|xorn|fungus|mound|lemure|dretch|owlbear/;

const BODIES: ReadonlyArray<readonly [RegExp, Body]> = [
  [/^swarm/, 'swarm'],
  [/skeleton/, 'bones'],
  [/ghost|specter|shadow|wraith|wisp|mist|invisible-stalker/, 'ghost'],
  [/pudding|ooze|cube|jelly/, 'ooze'],
  [/golem|animated|shield-guardian|homunculus|gargoyle|gorgon/, 'construct'],
  [/shrub|tree|treant|fungus|mound/, 'plant'],
  [/elemental|mephit|magmin|azer|djinni|efreeti|xorn/, 'elemental'],
];

/** How a monster sounds, by its SRD index, and whether it says words the party understands. */
export function voiceOf(ref: string): { family: Family; speaks: boolean } {
  const family = FAMILIES.find(([look]) => look.test(ref))?.[1] ?? 'monster';
  return { family, speaks: 'words' in turkish.voices[family] && !WORDLESS.test(ref) };
}

export const bodyOf = (ref: string): Body => BODIES.find(([look]) => look.test(ref))?.[1] ?? 'flesh';

const book = () => (currentLanguage() === 'en' ? english : turkish);

/** The same numbers give the same roll everywhere: from 0 up to, not including, 1. */
function chance(...numbers: number[]): number {
  let mixed = 2166136261;
  for (const number of numbers) {
    mixed = Math.imul(mixed ^ number, 16777619);
    mixed = Math.imul(mixed ^ (mixed >>> 15), 2246822519);
    mixed ^= mixed >>> 13;
  }
  return (mixed >>> 0) / 4294967296;
}

const pick = <T>(list: readonly T[], roll: number): T => list[Math.floor(roll * list.length)]!;

/** What was taken last is not taken again as long as there is something else. */
const REMEMBERED = 8;
function freshly(recent: string[], list: readonly string[], roll: number): string {
  const first = Math.floor(roll * list.length);
  const turned = [...list.slice(first), ...list.slice(0, first)];
  const text = turned.reduce((best, one) => (recent.lastIndexOf(one) < recent.lastIndexOf(best) ? one : best));
  recent.push(text);
  if (recent.length > REMEMBERED) recent.shift();
  return text;
}

/** How often an enemy who could shout does, beyond the first shout of a fight and the last ones. */
const TALKATIVE = 0.45;
/** And how many pieces of the log pass in quiet after any shout; a turn is one to three of them. */
const QUIET = 5;
const TRIUMPHANT = 0.7;
/** How often one who can speak says something rather than growl. */
const WORDY = 0.7;
/** More than these who die at once would be a choir. */
const DYING_CRIES = 2;

/** Who cannot make a sound. */
const MUTE: ReadonlySet<string> = new Set(['paralyzed', 'petrified', 'unconscious']);

/** What such a creature can let out at such a moment. */
function wordsFor(ref: string, moment: Moment, voices: TableSettings['voices'], roll: number): readonly string[] {
  const { family, speaks } = voiceOf(ref);
  const voice: Voice = book().voices[family];
  return voices === 'speech' && speaks && voice.words && roll < WORDY ? voice.words[moment] : voice[moment === 'hurt' || moment === 'death' ? moment : 'cry'];
}

/** The last damage a creature took before this entry, and where in the list it is. */
const blowTo = (id: string, events: readonly Entry[], before: number): { at: number; blow: Extract<Entry, { type: 'damage' }> } | null => {
  for (let at = before - 1; at >= 0; at -= 1) {
    const entry = events[at]!;
    if (entry.type === 'damage' && entry.targetId === id && entry.amount > 0) return { at, blow: entry };
  }
  return null;
};

const PHYSICAL: ReadonlySet<string> = new Set(['slashing', 'piercing', 'bludgeoning']);

/** How an enemy died, told as a story: by whose hand and by what, then what became of it. */
function deathOf({ events, seq }: CombatLogEvent, index: number, id: string, who: (id: string) => Someone | undefined, recent: string[]): string {
  const foe = who(id);
  const { kills, ends } = book();
  const fill = (text: string, values: Readonly<Record<string, string>>) => text.replace(/\{(\w+)\}/g, (_, name: string) => values[name] ?? '');
  const end = fill(freshly(recent, ends[bodyOf(foe?.ref ?? '')], chance(seq, index, 3)), { foe: foe?.name ?? '' });
  const last = blowTo(id, events, index);
  if (!last) return end;
  const { at, blow } = last;
  const told = (how: keyof typeof kills, values: Readonly<Record<string, string>> = {}) => `${fill(freshly(recent, kills[how], chance(seq, index, 4)), values)} ${end}`;
  const before = events[at - 1];
  if (before?.type === 'fall' && before.combatantId === id) return told('fall');
  const killer = blow.sourceId === undefined || blow.sourceId === id ? undefined : who(blow.sourceId);
  if (!killer) return end;
  const by = { who: killer.name, with: termName(blow.source) };
  const type = blow.parts.reduce((most, part) => (part.total > most.total ? part : most), blow.parts[0]!)?.type;
  if (!type) return told('other', by);
  if (!PHYSICAL.has(type)) return told(type, by);
  // Only an attack is a cut, a thrust or a blow: of what a spell or a trait does no more is known than that it hurt.
  const attack = events.slice(0, at).findLast((one) => one.type === 'attack' && one.targetId === id);
  if (attack?.type !== 'attack' || attack.attack !== blow.source) return told('other', by);
  return told(attack.kind === 'ranged' ? (`${type}-far` as keyof typeof kills) : type, by);
}

/** What the enemies let out in the whole log, and how they died. */
export function taleOf(log: readonly GameEvent[], who: (id: string) => Someone | undefined, voices: TableSettings['voices']): Tale {
  const tale = new Map<number, Told>();
  const mute = new Map<string, Set<string>>();
  const recent: string[] = [];
  /** Kept apart: a scream does not make a death forgotten. */
  const recentDeaths: string[] = [];
  let last = -Infinity;
  for (const event of log) {
    if (event.type !== 'combat') continue;
    const { events, seq } = event;
    const cries = new Map<number, Cry>();
    const deaths = new Map<number, string>();
    const enemy = (id: string | undefined): id is string => id !== undefined && who(id)?.side === 'enemy' && !mute.get(id)?.size;
    const say = (by: string, moment: Moment, index: number) => {
      if (voices === 'off') return;
      cries.set(index, { by, text: freshly(recent, wordsFor(who(by)?.ref ?? '', moment, voices, chance(seq, index, 1)), chance(seq, index, 2)) });
    };
    const dying = new Set(events.flatMap((entry) => (entry.type === 'death' ? [entry.combatantId] : [])));
    const chatter: Array<[string, Moment, number]> = [];
    let dead = 0;
    events.forEach((entry, index) => {
      if (entry.type === 'combat_start') {
        mute.clear();
        const foes = entry.order.filter(({ side }) => side === 'enemy');
        if (foes.length > 0) say(pick(foes, chance(seq, index)).id, 'start', index);
      } else if (entry.type === 'condition' && MUTE.has(entry.condition)) {
        const holds = mute.get(entry.targetId) ?? new Set();
        if (entry.added) holds.add(entry.condition);
        else holds.delete(entry.condition);
        mute.set(entry.targetId, holds);
      } else if (entry.type === 'attack' && enemy(entry.attackerId) && !dying.has(entry.attackerId)) chatter.push([entry.attackerId, 'attack', index]);
      else if (entry.type === 'damage' && entry.amount > 0 && enemy(entry.targetId) && !dying.has(entry.targetId)) chatter.push([entry.targetId, 'hurt', index]);
      else if (entry.type === 'death' && who(entry.combatantId)?.side === 'enemy') {
        dead += 1;
        if (dead <= DYING_CRIES && enemy(entry.combatantId)) say(entry.combatantId, 'death', index);
        deaths.set(index, deathOf(event, index, entry.combatantId, who, recentDeaths));
      } else if (entry.type === 'down' && who(entry.combatantId)?.side === 'party') {
        const by = blowTo(entry.combatantId, events, index)?.blow.sourceId;
        if (enemy(by) && !dying.has(by) && chance(seq, index) < TRIUMPHANT) say(by, 'triumph', index);
      }
    });
    if (cries.size === 0 && chatter.length > 0 && seq - last > QUIET && chance(seq) < TALKATIVE) say(...pick(chatter, chance(seq, chatter.length)));
    if (cries.size > 0) last = seq;
    if (cries.size > 0 || deaths.size > 0) tale.set(seq, { cries, deaths });
  }
  return tale;
}
