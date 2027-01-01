import type { CombatLogEvent } from '@dnd/shared';
import { onlyTold } from './castWords.ts';
import { currentLanguage, t } from './i18n.ts';
import { abilityFullName, termName } from './labels.ts';
import type { CastOption, ItemSource, PartyMember, SpellCast, SpellStat, StoreOption } from './model.ts';

/**
 * Casting a spell outside a fight. What can be cast, on whom and with which slots comes from the
 * server; this only picks what the player most likely means and reads spell names out of a sentence.
 */

/** How a casting is paid for: a slot of this level, or null for none. */
export type Payment = number | null;

/** What a spell from an item takes of its charges at this level. */
export const chargesFor = ({ level, charges }: ItemSource, pay: Payment): number => (charges ? charges.cost + (pay ?? level) - level : 0);

/** What a choice among an item's castings is called: its level, unless every one of them is cast at the same. */
export const levelName = ({ from }: { from?: ItemSource | null }, level: number): string => (from?.sameLevel ? '' : t('{level}. seviye', { level }));

/** What one use of a magic item takes from it; nothing for one that can be used all day. */
export const priceOfUse = ({ charges, daily }: Pick<ItemSource, 'charges' | 'daily'>): string =>
  charges ? t('{count} yük harcar', { count: charges.cost }) : daily ? t('1 günlük hak harcar') : '';

/** What a casting costs, in the words that stand beside its button. */
export function castPrice({ from, ritual }: { from?: ItemSource | null; ritual?: boolean }, pay: Payment): string {
  if (from?.stored) return t('1 saklı büyü harcar');
  if (from?.charges || from?.daily) return priceOfUse({ ...from, ...(from.charges ? { charges: { ...from.charges, cost: chargesFor(from, pay) } } : {}) });
  if (pay !== null) return t('{level}. seviye Büyü Hanesi harcar', { level: pay });
  return ritual ? t('Ritüel, Büyü Hanesi harcamaz') : t('Büyü Hanesi harcamaz');
}

/** Whether a casting uses anything up. */
export const isFree = ({ from }: CastOption, { pay }: CastPlan): boolean => (from ? !from.charges && !from.daily && !from.stored : pay === null);

/** The casting of a spell of the character's own, or of the item with this key. One spell can wait in an item at two levels. */
export const castingOf = (casts: readonly CastOption[] | undefined, { key, level }: Pick<SpellStat, 'key' | 'level'>, item: string | null): CastOption | undefined =>
  casts?.find((option) => option.spell === key && (option.from?.key ?? null) === item && (!option.from?.stored || option.from.level === level));

/** The items the spell can be cast into, each with the slot that would go: the one chosen, or else the lowest that fits. */
export function storesFor(storing: readonly StoreOption[] | undefined, slotLevels: readonly number[], chosen: Payment): Array<{ store: StoreOption; slotLevel: number }> {
  return (storing ?? []).flatMap((store) => {
    const slotLevel = [chosen, ...slotLevels].find((level): level is number => level !== null && store.levels.includes(level));
    return slotLevel === undefined ? [] : [{ store, slotLevel }];
  });
}

/** The casting a sentence means: from the item it names, or else the caster's own, or else one from an item. */
export function castingInText(casts: readonly CastOption[], spell: string, text: string): CastOption | undefined {
  const ways = casts.filter((option) => option.spell === spell);
  return ways.find(({ from }) => from && find(text, from.name) >= 0) ?? ways.find((option) => paymentsOf(option).length > 0) ?? ways[0];
}

export interface CastPlan {
  pay: Payment;
  targets: readonly string[];
  choice?: string;
}

/** The spell that goes out with the player's next message. */
export interface CastDraft {
  casterId: string;
  spell: string;
  level: number;
  /** The magic item it is cast from. */
  item: string | null;
  /** What the player has set; until then the likeliest is meant. */
  plan?: CastPlan;
  /** Picked from the list of spells; otherwise the message only speaks of it. */
  added?: boolean;
  /** The message speaks of it, but it is not to be cast. */
  declined?: boolean;
}

/** The casting a draft means, while there is one. */
export const optionOf = (casts: readonly CastOption[] | undefined, { spell, level, item }: CastDraft): CastOption | undefined => castingOf(casts, { key: spell, level }, item);

/** The plan of a draft as far as it still holds: slots and wounds can change while the player writes. */
export function planOf(option: CastOption, draft: CastDraft | null, party: readonly PartyMember[], casterId: string, named: readonly string[] = []): CastPlan {
  const plan = draft?.plan;
  if (!plan || !paymentsOf(option).includes(plan.pay)) return firstPlan(option, party, casterId, named);
  const reach = targetsOf(option, plan.pay);
  return { ...plan, targets: plan.targets.filter((id) => reach?.useful.includes(id)) };
}

export const paymentsOf = (option: CastOption): Payment[] => [...(option.free ? [null] : []), ...option.slotLevels];

/** Whom the spell can be cast on when it is paid for this way, and at most how many; null when there is nobody to pick. */
export function targetsOf({ targets, level, freeFor }: CastOption, pay: Payment): { ids: readonly string[]; useful: readonly string[]; max: number } | null {
  if (!targets) return null;
  const reached = (ids: readonly string[]) => (pay === null && freeFor !== null ? ids.filter((id) => id === freeFor) : ids);
  return { ids: reached(targets.ids), useful: reached(targets.useful), max: targets.max + (targets.perSlot ?? 0) * Math.max(0, (pay ?? level) - level) };
}

/** The same plan paid for in another way, which may reach fewer. */
export function payWith(option: CastOption, plan: CastPlan, pay: Payment): CastPlan {
  const reach = targetsOf(option, pay);
  const kept = plan.targets.filter((id) => reach?.useful.includes(id)).slice(0, reach?.max);
  return { ...plan, pay, targets: kept.length > 0 || reach?.useful.length !== 1 ? kept : reach.useful };
}

/** Spells that turn a creature into another: a long list of forms, and the server knows the best one a target can take. */
export const FORM_SPELLS: ReadonlySet<string> = new Set(['polymorph', 'shapechange', 'true-polymorph']);

/** Spells whose choice is the form of a companion that stays with its master, or to keep those it has. */
const CALLS: ReadonlySet<string> = new Set(['find-familiar', 'find-steed', 'animate-dead', 'create-undead']);

const ABILITIES: ReadonlySet<string> = new Set(['str', 'dex', 'con', 'int', 'wis', 'cha']);

export const castChoiceName = (choice: string): string => (choice === 'renew' ? t('Elindekileri koru') : ABILITIES.has(choice) ? abilityFullName(choice) : termName(choice));

/** What a character has that a spell can end, by the choices of such spells. */
const sufferings = ({ lasting, exhaustion, curses, equipment }: PartyMember): string[] => [
  ...(lasting ?? []).map(({ id }) => id),
  ...(exhaustion ? ['exhaustion'] : []),
  ...(curses || equipment?.items.some(({ magic }) => magic?.cursed) ? ['curse'] : []),
];

/** What the caster has to pick: the form of what a spell calls or, for one that heals, the conditions it can end for those it is cast on. */
export function choicesOf({ spell, choices, narrative }: CastOption, { targets }: CastPlan, party: readonly PartyMember[]): readonly string[] {
  if (CALLS.has(spell) || narrative) return choices;
  const suffered = choices.length > 0 ? party.filter(({ id }) => targets.includes(id)).flatMap(sufferings) : [];
  return choices.filter((choice) => suffered.includes(choice));
}

/** Whether the spell still lacks somebody to be cast on. */
export const lacksTarget = (option: CastOption, plan: CastPlan): boolean => option.targets !== null && !option.narrative && plan.targets.length === 0;

/** The cheapest casting, on whom it helps most. `named`: the characters the player wrote about. */
export function firstPlan(option: CastOption, party: readonly PartyMember[], casterId: string, named: readonly string[] = []): CastPlan {
  // A free casting may not reach the one it is for.
  const ways = paymentsOf(option);
  const reaching = (wanted: (id: string) => boolean) => ways.filter((pay) => targetsOf(option, pay)?.useful.some(wanted));
  const [pay = null] = [...reaching((id) => named.includes(id)), ...reaching(() => true), ...ways];
  return { pay, targets: likelyTargets(option, pay, party, casterId, named) };
}

function likelyTargets(option: CastOption, pay: Payment, party: readonly PartyMember[], casterId: string, named: readonly string[]): string[] {
  const reach = targetsOf(option, pay);
  if (!reach) return [];
  const { useful, max } = reach;
  const meant = named.filter((id) => useful.includes(id)).slice(0, max);
  if (meant.length > 0) return meant;
  // Another form is seldom for the caster, and the rest is as likely for somebody the GM plays.
  if (option.narrative) return FORM_SPELLS.has(option.spell) ? [] : useful.filter((id) => id === casterId);
  if (useful.length <= max) return [...useful];
  if (max > 1) return [];
  if (option.rolls[pay ?? 0]?.healing) {
    const health = (id: string) => {
      const hp = party.find((member) => member.id === id)?.hp;
      return hp ? hp.current / hp.max : 1;
    };
    return [...useful].sort((a, b) => health(a) - health(b)).slice(0, 1);
  }
  return useful.includes(casterId) ? [casterId] : [];
}

/** Of a spell that waits in an item, the level says which one is meant. */
export const storedAt = ({ stored, level }: ItemSource): { slotLevel?: number } => (stored ? { slotLevel: level } : {});

export function castOf(option: CastOption, { pay, targets, choice }: CastPlan): SpellCast {
  return {
    spell: option.spell,
    ...(option.from ? { from: option.from.key } : {}),
    ...(pay !== null ? { slotLevel: pay } : option.from ? storedAt(option.from) : { free: true }),
    ...(targets.length > 0 ? { targets: [...targets] } : {}),
    ...(choice ? { choice } : {}),
  };
}

const LETTER = '[\\p{L}\\p{N}]';
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/['’]/g, "['’]");

/** Where the name stands in the text as a word of its own; a Turkish ending after an apostrophe is fine. */
function find(text: string, name: string, anyCase = true): number {
  return new RegExp(`(?<!${LETTER})${escaped(name)}(?!${LETTER})`, anyCase ? 'iu' : 'u').exec(text)?.index ?? -1;
}

/** The sentence around a place in a text. */
const sentenceAt = (text: string, at: number): string => `${/[^.!?\n]*$/.exec(text.slice(0, at))?.[0] ?? ''}${/^[^.!?\n]*/.exec(text.slice(at))?.[0] ?? ''}`;

/**
 * The spell a sentence speaks of, the first when there are several. English sentences use words such
 * as "light" and "sleep" for themselves, so there a one-word name counts only when capitalized inside
 * a sentence, or after "cast". A sentence that says the spell is not cast, or is still going, casts
 * nothing: a slot is not to be spent on a word.
 */
export function spellInText(text: string, spells: readonly SpellStat[]): SpellStat | null {
  let first: { spell: SpellStat; at: number } | null = null;
  for (const spell of spells) {
    const plainWord = currentLanguage() === 'en' && !/\s/.test(spell.name);
    let at = find(text, spell.name, !plainWord);
    if (plainWord && (at < 0 || /(^|[.!?]\s*)$/.test(text.slice(0, at)))) at = find(text, `cast ${spell.name}`);
    if (at < 0 || onlyTold(sentenceAt(text, at))) continue;
    // "Mass Cure Wounds" also holds "Cure Wounds": the longer name starts earlier and wins.
    if (!first || at < first.at || (at === first.at && spell.name.length > first.spell.name.length)) first = { spell, at };
  }
  return first?.spell ?? null;
}

/** The characters a sentence names, in the order it names them. */
export function namedInText(text: string, party: readonly PartyMember[]): string[] {
  return party
    .map(({ id, name }) => ({ id, at: find(text, name) }))
    .filter(({ at }) => at >= 0)
    .sort((a, b) => a.at - b.at)
    .map(({ id }) => id);
}

/**
 * A casting in one short line: "Mira, Cure Wounds yaptı: Lira +13 Sağlık Puanı". Null for anything
 * that takes more words than that.
 */
export function castSummary({ events }: CombatLogEvent, party: readonly PartyMember[]): string | null {
  const names = new Map(party.map(({ id, name }) => [id, name]));
  const [cast, ...rest] = events;
  if (cast?.type !== 'spell' || !names.has(cast.casterId)) return null;
  const gains = new Map<string, string[]>(cast.targets.filter((id) => id !== cast.casterId).map((id) => [id, []]));
  const gain = (id: string, what: string) => gains.set(id, [...(gains.get(id) ?? []), what]);
  for (const event of rest) {
    if (event.type === 'heal') gain(event.targetId, t('+{amount} Sağlık Puanı', { amount: event.amount }));
    else if (event.type === 'temp_hp') gain(event.targetId, t('+{amount} Geçici Sağlık Puanı', { amount: event.tempHp }));
    else if (event.type === 'condition' && !event.added) gain(event.targetId, t('{condition} geçti', { condition: termName(event.condition) }));
    else if (event.type !== 'effect' && event.type !== 'concentration') return null;
  }
  if ([...gains.keys()].some((id) => !names.has(id))) return null;
  const how = cast.ritual ? t('Ritüel') : cast.item?.name;
  const holder = cast.into && cast.into.holder !== cast.casterId ? ` (${names.get(cast.into.holder)})` : '';
  const name = cast.into ? `${cast.name} → ${cast.into.name}${holder}` : how ? `${cast.name} (${how})` : cast.name;
  const who = names.get(cast.casterId)!;
  if (cast.into) return t('{who} büyüyü eşyaya koydu: {spell}', { who, spell: name });
  const own = gains.get(cast.casterId);
  if (gains.size === (own ? 1 : 0) && (own || cast.targets.includes(cast.casterId))) return [t('{who}, kendine {spell} yaptı', { who, spell: name }), own?.join(' · ')].filter(Boolean).join(': ');
  const told = [...gains].map(([id, what]) => [names.get(id), what.join(' · ')].filter(Boolean).join(' '));
  return [t('{who}, {spell} yaptı', { who, spell: name }), told.join(', ')].filter(Boolean).join(': ');
}
