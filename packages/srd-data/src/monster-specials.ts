import type {
  ConditionId,
  ConditionalDamage,
  CurseId,
  DamageRoll,
  DamageType,
  LegendaryAction,
  MonsterAction,
  MonsterCondition,
  MonsterDuration,
  MonsterEffect,
  MonsterLegendary,
  MonsterPassives,
  MonsterSpell,
  MonsterSpellcasting,
  Size,
  SpellInfo,
  Swallow,
} from '@dnd/rules-engine';
import { CONDITIONS, DAMAGE_TYPES, asAbility } from './ids.ts';
import type { MonsterAbility, SrdMonsterAttack } from './monsters.ts';

/**
 * Reads the parts of a stat block that the rules engine plays besides plain
 * attack rolls: what a hit does after its damage, special actions with a
 * saving throw, and the traits the engine knows by name. Stat blocks are
 * written to a pattern, so this is pattern matching; anything it does not
 * recognise is left alone and stays in the monster's notes for the GM.
 */

/** "5 (1d6 + 2) Slashing damage" or the flat "1 Piercing damage". */
export const DAMAGE = /(\d+)(?: \((\d+d\d+(?: ?[+\-−–] ?\d+)?)\))? ([A-Z][a-z]+) damage/g;

/** The dice of a `DAMAGE` match the way the engine writes them: "1d6+2". */
export const diceOf = (match: RegExpMatchArray): string => (match[2] ?? match[1]!).replace(/[−–]/g, '-').replace(/\s+/g, '');

const isDamageType = (type: string): type is DamageType => (DAMAGE_TYPES as readonly string[]).includes(type);
/** A word of a rule text that names a condition, lower-cased. Monster effects and poisons read their conditions with it. */
export const isCondition = (id: string): id is ConditionId => (CONDITIONS as readonly string[]).includes(id);

function rolls(text: string): DamageRoll[] {
  return [...text.matchAll(DAMAGE)].flatMap((match) => {
    const type = match[3]!.toLowerCase();
    return isDamageType(type) ? [{ dice: diceOf(match), type }] : [];
  });
}

const sentences = (text: string): string[] => text.split(/(?<=\.)\s+(?=[A-Z])/).map((s) => s.trim()).filter(Boolean);

const SIZE_LIMIT = /(Tiny|Small|Medium|Large|Huge) or smaller/;
const sizeLimit = (text: string): Size | undefined => SIZE_LIMIT.exec(text)?.[1]?.toLowerCase() as Size | undefined;

/** "isn't an Undead or elf", "non-Undead creature". */
function sparedTypes(text: string): string[] {
  const match = /non-([A-Z][a-z]+) creature/.exec(text) ?? /isn[’']t an? ([A-Za-z]+)(?: or (?:an? )?([A-Za-z]+))?/.exec(text);
  return match ? match.slice(1).filter((word): word is string => word !== undefined).map((word) => word.toLowerCase()) : [];
}

/** "until the start of the assassin's next turn", "Until the end of its next turn". */
function duration(text: string): MonsterDuration | undefined {
  const match = /(?:until|before) the (start|end) of (its|the target[’']s|the [^.,]*?[’']s?) next turn/i.exec(text);
  if (!match) return undefined;
  const whose = match[2] === 'its' || match[2]!.startsWith('the target') ? 'target' : 'source';
  return `${whose}-turn-${match[1] as 'start' | 'end'}`;
}

const hasContent = (effect: MonsterEffect): boolean =>
  Boolean(effect.damage?.length || effect.conditions?.length || effect.marks?.length || effect.move || effect.drain || effect.curse || effect.exhaustion);

/** The curses the engine follows, by the wording of what each does. Any other curse is left to the GM with the effect it comes in. */
function curseOf(text: string): CurseId | undefined {
  if (/Hit Point maximum decreases by \d+ \(\d+d\d+\) every 24 hours/.test(text)) return 'mummy-rot';
  if (/the cursed target drops to 0 Hit Points, it instead becomes/.test(text)) return 'lycanthropy';
  if (/While cursed, the target gains no benefit from finishing a Short or Long Rest/.test(text)) return 'restless';
  return undefined;
}

/** Text the engine cannot play as written; an effect that depends on it is left to the GM whole. */
const UNPLAYABLE = /attach|instead of dealing damage|is cursed|infernal wound|swallow/i;

/** What a hit or a failed save does, sentence by sentence. Undefined when nothing in the text is something the engine plays. */
export function parseEffects(text: string): MonsterEffect[] | undefined {
  const curse = curseOf(text);
  if (UNPLAYABLE.test(curse ? text.replace(/is cursed/g, '') : text)) return undefined;
  // A Gibbering Mouther's babble: the d8 table is the engine's to roll.
  if (/rolls 1d8 to determine what it does during the current turn/.test(text)) return [{ addles: true }];
  const becomes = /Second Failure: The target has the ([A-Z][a-z]+) condition/.exec(text)?.[1]?.toLowerCase();
  const body = text.split(/\b(?:Second Failure|Failure by 5 or More|Success|Failure or Success|Hit or Miss):/)[0]!.replace(/\b(?:First )?Failure: /g, '');

  // "Failure by 5 or More: While Poisoned, the target also has the Unconscious condition, which ends early if the target takes damage".
  const worse = /Failure by (\d+) or More: While ([A-Z][a-z]+), the target also has the ([A-Z][a-z]+) condition(, which ends early if the target takes (?:any )?damage)?/.exec(text);

  type Draft = { -readonly [K in keyof MonsterEffect]: MonsterEffect[K] } & { conditions?: MonsterCondition[]; damage?: DamageRoll[]; marks?: Array<NonNullable<MonsterEffect['marks']>[number]> };
  const effects: Draft[] = [];
  let current: Draft = {};
  /** The last duration read: "Until this poison ends, ..." lasts as long as what came before it. */
  let lasting: MonsterDuration | undefined;
  for (const sentence of sentences(body)) {
    // What happens when the creature drops is the GM's to tell.
    if (/^If (?:this damage reduces|the target is reduced)/.test(sentence)) break;
    if (/^If the target has \d+ Hit Points or fewer/.test(sentence)) continue;
    if (/^If (?:the )?target is /.test(sentence) && hasContent(current)) {
      effects.push(current);
      current = {};
    }
    if (/^If (?:the )?target is /.test(sentence)) {
      // A flammable object is not a creature.
      if (/flammable object/.test(sentence) && !/creature/.test(sentence)) continue;
      const size = sizeLimit(sentence);
      if (size) current.maxSize = size;
      const spared = sparedTypes(sentence);
      if (spared.length > 0) current.notTypes = spared;
      // "If the target is a Humanoid, it is subjected to the following effect."
      const only = /^If (?:the )?target is an? ([A-Z][a-z]+), it is subjected/.exec(sentence);
      if (only) current.types = [only[1]!.toLowerCase()];
      if (/moved \d+\+? feet straight toward/.test(sentence)) current.charge = true;
    }
    const save = /^([A-Z][a-z]+) Saving Throw: DC (\d+)/.exec(sentence);
    if (save) {
      // A save guards what comes after it, not what the hit already did.
      if (hasContent(current)) {
        effects.push(current);
        current = {};
      }
      current.save = { ability: asAbility(save[1]!.toLowerCase().slice(0, 3)), dc: Number(save[2]) };
      continue;
    }

    if (curse && /\bis cursed\b/.test(sentence)) current.curse = curse;
    const until = duration(sentence);
    lasting = until ?? lasting;
    const fragile = /until it takes damage/.test(sentence);
    const held = /until the grapple ends|While Grappled/i.test(sentence);
    // "has the Poisoned condition for 1 hour": it outlasts the fight.
    const hours = /conditions? for (\d+) hours?/.exec(sentence);
    const added: MonsterCondition[] = [];
    for (const match of sentence.matchAll(/(doesn[’']t )?\bha(?:s|ve) the ((?:[A-Z][a-z]+(?:, and |, | and )?)+) conditions?/g)) {
      if (match[1]) continue;
      for (const word of match[2]!.split(/, and |, | and /)) {
        const id = word.toLowerCase();
        if (!isCondition(id)) continue;
        if (id === 'grappled') {
          const escape = /\(escape DC (\d+)\)/.exec(sentence);
          if (escape) added.push({ id, escapeDc: Number(escape[1]) });
        } else added.push({ id, ...(held ? { withGrapple: true } : until ? { until } : {}), ...(fragile ? { endsOnDamage: true } : {}), ...(hours ? { hours: Number(hours[1]) } : {}) });
      }
    }
    current.conditions = [...(current.conditions ?? []), ...added];
    // A web or a rope holds until someone breaks it: the engine lets the creature strain against it each turn.
    if (/repeats the save(?! whenever| every)|until the (?:web|rope|chain)[^.]*destroyed/.test(sentence)) {
      const first = added[0] ?? current.conditions.find((condition) => !condition.until && !condition.withGrapple && condition.id !== 'grappled');
      const handicap = current.marks?.at(-1);
      if (first) {
        first.repeat = true;
        if (becomes && isCondition(becomes)) first.becomes = becomes;
      } else if (handicap) {
        // No condition to shake off: the save is against the handicap itself (Weakening Breath).
        current.marks = [...current.marks!.slice(0, -1), { id: handicap.id, repeat: true, ...(handicap.value !== undefined ? { value: handicap.value } : {}) }];
      }
    }
    const ongoing = /takes (\d+)(?: \((\d+d\d+(?: ?[+\-−–] ?\d+)?)\))? ([A-Z][a-z]+) damage at the start of each of (?:its|the [^.]*?) turns/.exec(sentence);
    if (ongoing && isDamageType(ongoing[3]!.toLowerCase())) {
      const bearer = current.conditions.find((condition) => condition.id === 'grappled') ?? current.conditions.at(-1);
      if (bearer) bearer.damage = { dice: diceOf(ongoing), type: ongoing[3]!.toLowerCase() as DamageType };
    }
    const extra = /takes an extra (\d+)(?: \((\d+d\d+(?: ?[+\-−–] ?\d+)?)\))? ([A-Z][a-z]+) damage/.exec(sentence);
    if (extra && isDamageType(extra[3]!.toLowerCase())) current.damage = [...(current.damage ?? []), { dice: diceOf(extra), type: extra[3]!.toLowerCase() as DamageType }];

    const mark = (id: NonNullable<MonsterEffect['marks']>[number]['id'], value?: number): void => {
      current.marks = [...(current.marks ?? []), { id, ...(lasting ? { until: lasting } : {}), ...(value !== undefined ? { value } : {}) }];
    };
    const weakened = /Disadvantage on Strength-based D20 Tests and subtracts \d+ \(1d(\d+)\) from its damage rolls/.exec(sentence);
    if (weakened) mark('weakened', Number(weakened[1]));
    const tired = /gains (\d+) Exhaustion levels?/.exec(sentence);
    if (tired) current.exhaustion = Number(tired[1]);
    if (/can[’']t take (?:a Bonus Action or )?Reactions?/.test(sentence)) mark('no-reactions');
    if (/Speed decreases by 10 feet/.test(sentence)) mark('slowed');
    if (/target has Disadvantage on the next attack roll it makes|and has Disadvantage on the next attack roll it makes/.test(sentence)) mark('sapped');
    if (/next attack roll made against the target[^.]* has Advantage/.test(sentence)) mark('exposed');
    if (/can[’']t regain Hit Points/.test(sentence) && !/cursed/.test(sentence)) mark('no-healing');
    if (/starts? burning/.test(sentence)) mark('burning');
    if (/has Advantage on the next attack roll it makes before the end of this turn/.test(sentence)) mark('edge');
    const moved = /(push|pull)(?:es|s|ed) (?:the target )?(?:up to )?(\d+) feet/.exec(sentence);
    if (moved) {
      current.move = moved[1] as 'push' | 'pull';
      current.distance = Number(moved[2]);
    } else if (/pulled into/.test(sentence)) current.move = 'pull';
    if (/Hit Point maximum decreases by an amount equal to the (?:[A-Z][a-z]+ )?damage taken/.test(sentence)) current.drain = true;
    if (current.conditions.length === 0) delete current.conditions;
  }
  effects.push(current);
  if (worse) {
    // The second condition holds while the first does, for as long, and only for a save missed by that much.
    const [by, lead, id] = [Number(worse[1]), worse[2]!.toLowerCase(), worse[3]!.toLowerCase()];
    const first = effects.flatMap((entry) => entry.conditions ?? []).find((condition) => condition.id === lead);
    const { damage: _damage, repeat: _repeat, becomes: _becomes, escapeDc: _escapeDc, ...span } = first ?? { id: lead };
    if (first && isCondition(id)) effects.find((entry) => entry.conditions?.includes(first))!.conditions!.push({ ...span, id, rides: first.id, by, ...(worse[4] ? { endsOnDamage: true } : {}) });
  }
  const kept = effects.filter(hasContent);
  return kept.length > 0 ? kept : undefined;
}

/** "or 18 (4d6 + 4) Piercing damage if the chimera had Advantage": when the stat block's wording is one the engine can check. */
function conditional(attack: SrdMonsterAttack): ConditionalDamage[] {
  const alternatives = new Set([...attack.description.matchAll(/(?:, |—)or (\d+)(?: \((\d+d\d+(?: ?[+\-−–] ?\d+)?)\))?/g)].map(diceOf));
  return attack.conditionalDamage.flatMap((entry) => {
    const when: ConditionalDamage['when'] | undefined =
      /had Advantage/.test(entry.condition) ? 'advantage'
      : /target is Bloodied/.test(entry.condition) ? 'target-bloodied'
      : /is Bloodied/.test(entry.condition) ? 'bloodied'
      : /Grappled by/.test(entry.condition) ? 'grappling'
      : /moved \d+\+? feet straight toward/.test(entry.condition) ? 'charge'
      : undefined;
    return when ? [{ when, damage: { dice: entry.dice, type: entry.type }, ...(alternatives.has(entry.dice) ? { replaces: true } : {}) }] : [];
  });
}

/* ------------------------------ special actions ------------------------------ */

/** Who an area or a reach catches, in the engine's zones, with the area's shape for a battle map. Undefined for wording the engine has no shape for. */
function targetOf(clause: string): MonsterAction['target'] | undefined {
  const whole = clause.replace(/ \([^)]*\)/g, '').replace(/ (?:that )?the [a-z -]+ can see/g, '').replace(/ that can see the \w+/g, '').replace(/ and each object that isn[’']t being worn or carried/, '');
  const limits = {
    ...(sizeLimit(whole) ? { maxSize: sizeLimit(whole)! } : {}),
    ...(sparedTypes(whole).length > 0 ? { notTypes: sparedTypes(whole) } : {}),
  };
  // "each creature that isn't an Undead in a 20-foot Emanation": the limit is read, the area is what is left.
  const text = whole.replace(/^(each (?:creature|enemy)) that isn[’']t an? [A-Z][a-z]+(?= in )/, '$1');
  const tail = '(?: and isn[’\']t an? [A-Za-z]+)?$';
  const many = '^each (?:creature|enemy)(?: that isn[’\']t currently affected by this breath)? ';
  let match = new RegExp(`${many}in an? (\\d+)-foot Cone${tail}`).exec(text);
  if (match) {
    const feet = Number(match[1]);
    return { max: feet <= 15 ? 2 : feet <= 30 ? 3 : feet <= 60 ? 6 : 8, range: 'self', ...limits, shape: { kind: 'cone', feet } };
  }
  match = new RegExp(`${many}in an? (\\d+)-foot-long, (\\d+)-foot-?wide Line${tail}`).exec(text);
  if (match) {
    const feet = Number(match[1]);
    const shape = { kind: 'line' as const, feet, width: Number(match[2]), own: true };
    return feet <= 30 ? { max: 2, range: 'self', ...limits, shape } : { max: feet <= 60 ? 3 : 4, range: feet, ...limits, shape };
  }
  match = new RegExp(`${many}in an? (\\d+)-foot Emanation originating from the [a-z -]+${tail}`).exec(text);
  if (match) return { max: 8, range: 'self', ...(Number(match[1]) <= 10 ? { adjacent: true } : {}), ...limits, shape: { kind: 'emanation', feet: Number(match[1]) } };
  match = new RegExp(`${many}in an? (\\d+)-foot-radius(?:, \\d+-foot-high)? (?:Sphere|Cylinder) (?:centered on|originating from) a point within (\\d+) feet$`).exec(text);
  if (match) {
    const radius = Number(match[1]);
    return { max: radius <= 10 ? 2 : radius <= 20 ? 4 : 6, range: Number(match[2]), ...limits, shape: { kind: 'sphere', feet: radius } };
  }
  if (/^each creature in the [a-z -]+[’']s space$/.test(text)) return { max: 2, range: 'self', adjacent: true };
  if (/^each creature Grappled by the [a-z -]+$/.test(text)) return { max: 8, range: 'self', needs: 'grappled' };
  const one = '^one (?:(?:Tiny|Small|Medium|Large|Huge) or smaller )?(Frightened )?creature';
  match = new RegExp(`${one} within (\\d+) feet$`).exec(text);
  if (match) {
    const feet = Number(match[2]);
    const reach = feet <= 5 ? { range: 'self' as const, adjacent: true } : feet <= 15 ? { range: 'self' as const } : { range: feet };
    return { max: 1, ...reach, ...(match[1] ? { needs: 'frightened' as const } : {}), ...limits };
  }
  if (new RegExp(`${one} in the [a-z -]+[’']s space$`).test(text)) return { max: 1, range: 'self', adjacent: true, ...limits };
  if (new RegExp(`${one} Grappled by the [a-z -]+$`).test(text)) return { max: 1, range: 'self', needs: 'grappled', ...limits };
  return undefined;
}

const baseName = (name: string): string => name.replace(/ \(.*\)$/, '');

const COUNTS: Readonly<Record<string, number>> = { two: 2, three: 3, four: 4, five: 5, six: 6 };
const SIZED = '((?:Tiny|Small|Medium|Large|Huge) or smaller)';

/**
 * Swallow, in its two wordings: a creature the monster holds saves or is
 * swallowed, or (Giant Frog, Giant Toad) it is swallowed with no save.
 */
function swallowAction(ability: MonsterAbility, time: MonsterAction['time']): MonsterAction | undefined {
  const text = ability.description;
  const each = /takes ([^.]*? damage) at the (start|end) of each of /.exec(text);
  const single = /At the end of the [^.]*? next turn, the swallowed target takes ([^.]*? damage)/.exec(text);
  const damage = rolls(each?.[1] ?? single?.[1] ?? '');
  const save = /^([A-Z][a-z]+) Saving Throw: DC (\d+), ([^.]*)\.\s*Failure: ([^.]*)\./.exec(text);
  const held = new RegExp(`swallows a ${SIZED} target it is grappling`).exec(text);
  const target = targetOf(save ? save[3]! : held ? `one ${held[1]} creature Grappled by the monster` : '');
  if (damage.length === 0 || !target) return undefined;
  const most = /up to (\w+) creatures swallowed at a time/.exec(text)?.[1];
  const out = /takes (\d+) damage or more on a single turn[^.]*?DC (\d+) Constitution saving throw/.exec(text);
  const swallow: Swallow = {
    max: COUNTS[most ?? ''] ?? 1,
    damage,
    at: each?.[2] === 'start' ? 'start' : 'end',
    ...(out ? { out: { damage: Number(out[1]), dc: Number(out[2]) } } : {}),
    ...(single ? { once: true as const } : {}),
    ...(/can[’']t use Bite/.test(text) ? { bars: 'Bite' } : {}),
    ...(/Blinded/.test(text) ? {} : { sighted: true as const }),
  };
  // Kraken: the failed save hurts whatever it holds, and what is small enough goes down.
  const blow = save ? rolls(save[4]!) : [];
  const only = sizeLimit(new RegExp(`If the target is ${SIZED.replace(' or smaller', '')} or smaller, it is swallowed`).exec(text)?.[0] ?? '');
  return {
    name: baseName(ability.name),
    time,
    ...(save ? { save: ability.save ?? { ability: asAbility(save[1]!.toLowerCase().slice(0, 3)), dc: Number(save[2]) } } : {}),
    target,
    ...(blow.length > 0 ? { damage: blow } : {}),
    onSuccess: 'none',
    effects: [{ ...(only ? { maxSize: only } : {}), swallow }],
  };
}

/** A failure that turns the creature on its friends: an aboleth's Dominate Mind, a ghost's Possession. */
function dominion(failure: string): MonsterEffect | undefined {
  if (/is possessed by the/.test(failure)) return { dominates: { possession: true } };
  if (!/acts as an ally to the [a-z -]+ and is under its control/.test(failure)) return undefined;
  return { dominates: /repeats the save whenever it takes damage/.test(failure) ? { hurt: true } : {} };
}

/** A harpy's Luring Song: the Humanoids and Giants around it are drawn to the singer. */
function lureAction(ability: MonsterAbility, time: MonsterAction['time']): MonsterAction | undefined {
  const match = /([A-Z][a-z]+) Saving Throw: DC (\d+), each ([A-Z][a-z]+) and ([A-Z][a-z]+) in a (\d+)-foot Emanation originating from the [a-z -]+ when the song starts/.exec(ability.description);
  if (!match || !/has the Charmed condition until the song ends/.test(ability.description)) return undefined;
  return {
    name: baseName(ability.name),
    time,
    save: ability.save ?? { ability: asAbility(match[1]!.toLowerCase().slice(0, 3)), dc: Number(match[2]) },
    target: { max: 8, range: 'self', types: [match[3]!.toLowerCase(), match[4]!.toLowerCase()], shape: { kind: 'emanation', feet: Number(match[5]) } },
    onSuccess: 'none',
    effects: [{ lures: true }],
    // Whoever saves is immune to the song for a day: one song a fight comes close without keeping lists.
    perDay: 1,
  };
}

/** "one Humanoid the ghost can see within 5 feet": the creature type an action is for, and its target clause without it. */
function typedTarget(clause: string): MonsterAction['target'] | undefined {
  const typed = /^one (Aberration|Beast|Celestial|Construct|Dragon|Elemental|Fey|Fiend|Giant|Humanoid|Monstrosity|Ooze|Plant|Undead) /.exec(clause);
  const target = targetOf(typed ? clause.replace(typed[1]!, 'creature') : clause);
  if (!target) return undefined;
  // "one creature the dragon can see", "each creature in a 30-foot Cone that can see the ghost"; a point it can see asks nothing of whoever stands there.
  const sight = /\bthat can see the /.test(clause) ? ('seen' as const) : /^one\b.* can see\b/.test(clause) ? ('sees' as const) : undefined;
  return { ...target, ...(typed ? { types: [typed[1]!.toLowerCase()] } : {}), ...(sight ? { sight } : {}) };
}

/** A saving-throw ability in the engine's shape, or undefined when its targets or its effect are beyond the engine. */
function saveAction(ability: MonsterAbility, time: MonsterAction['time']): MonsterAction | undefined {
  const name = baseName(ability.name);
  if (name === 'Swallow') return swallowAction(ability, time);
  const match = /([A-Z][a-z]+) Saving Throw: DC (\d+), ([^.]*)\.\s*(.*)$/s.exec(ability.description);
  if (!match) return undefined;
  // "The ape hurls a boulder at a point it can see within 90 feet. ... Sphere centered on that point."
  const point = /at (a point) it can see (within \d+ feet)\./.exec(ability.description);
  const target = typedTarget(point ? match[3]!.replace(/centered on that point$/, `centered on ${point[1]} ${point[2]}`) : match[3]!);
  const failure = /\bFailure: (.*?)(?=\s*(?:Success|Failure or Success|Second Failure|Failure by 5 or More):|$)/s.exec(match[4]!)?.[1];
  if (!target || !failure || UNPLAYABLE.test(failure)) return undefined;
  const first = sentences(failure)[0] ?? '';
  // "If the target has 100 Hit Points or fewer, it drops to 0 Hit Points. Otherwise, ..."; a Slaying Bow's "it dies. It otherwise takes ...".
  const drops = /If the (?:target|creature) has (\d+) Hit Points or fewer, it (drops to 0 Hit Points|dies)/.exec(failure);
  const damage = drops ? rolls(/(?:Otherwise, |It otherwise )[^.]*\./.exec(failure)?.[0] ?? '') : rolls(first.replace(/takes an extra[^.]*/, '').replace(/[^,.]*at the start of each[^.]*/, ''));
  const turned = dominion(failure);
  const effects = turned ? [turned] : parseEffects(match[4]!.slice(match[4]!.indexOf('Failure: ')));
  if (damage.length === 0 && !effects) return undefined;
  const onceEach = /Success: The target is immune/.test(match[4]!) && ability.rechargeOn === undefined && ability.usesPerDay === undefined;
  return {
    name,
    time,
    save: ability.save ?? { ability: asAbility(match[1]!.toLowerCase().slice(0, 3)), dc: Number(match[2]) },
    target,
    ...(damage.length > 0 ? { damage } : {}),
    ...(drops ? { dropsAtOrBelow: Number(drops[1]), ...(drops[2] === 'dies' ? { slays: true } : {}) } : {}),
    onSuccess: /Success: Half damage/.test(match[4]!) ? 'half' : 'none',
    ...(effects ? { effects } : {}),
    ...(ability.rechargeOn !== undefined ? { recharge: ability.rechargeOn } : {}),
    // A creature that saves is immune for a day: one use a fight comes close without keeping lists.
    ...(ability.usesPerDay !== undefined ? { perDay: ability.usesPerDay } : onceEach ? { perDay: 1 } : {}),
  };
}

/** Fire Aura and its like: no save, damage to everyone around at the end of each of the monster's turns. */
function aura(ability: MonsterAbility): MonsterAction | undefined {
  const match = /^At the end of each of the [^,]*turns, each creature (?:of the [^ ]+ choice )?in a (\d+)-foot Emanation originating from the [a-z -]+? takes ([^.]*damage)/.exec(ability.description);
  const damage = match ? rolls(match[2]!) : [];
  if (!match || damage.length === 0) return undefined;
  return {
    name: baseName(ability.name),
    time: 'turn-end',
    target: { max: 8, range: 'self', ...(Number(match[1]) <= 10 ? { adjacent: true } : {}), shape: { kind: 'emanation', feet: Number(match[1]) } },
    damage,
    onSuccess: 'none',
    ...(/start burning/.test(ability.description) ? { effects: [{ marks: [{ id: 'burning' as const }] }] } : {}),
  };
}

/**
 * A Stench, a Fear Aura: a save for whoever starts its turn in reach of the
 * monster. Undefined when what a failure does is beyond the engine.
 */
function presence(ability: MonsterAbility): MonsterAction | undefined {
  const text = ability.description;
  const match = /([A-Z][a-z]+) Saving Throw: DC (\d+), any ([A-Za-z ]+?) that starts its turn (?:in the aura|in an? (\d+)-foot Emanation originating from the [a-z -]+|within (\d+) feet of the [a-z -]+)[^.]*\.\s*(.*)$/s.exec(text);
  if (!match) return undefined;
  const feet = Number(match[4] ?? /aura in an? (\d+)-?foot Emanation/.exec(text)?.[1]);
  const effects = parseEffects(match[6]!.slice(match[6]!.indexOf('Failure: ')));
  if (!effects || !(feet > 0 || match[5])) return undefined;
  // "any Beast or Humanoid": only creatures of those types.
  const types = /^(?:creature|enemy)$/.test(match[3]!) ? [] : match[3]!.split(' or ').map((word) => word.toLowerCase());
  return {
    name: baseName(ability.name),
    time: 'presence',
    save: ability.save ?? { ability: asAbility(match[1]!.toLowerCase().slice(0, 3)), dc: Number(match[2]) },
    target: {
      ...(feet > 0 ? { max: 8, range: 'self' as const, ...(feet <= 10 ? { adjacent: true } : {}), shape: { kind: 'emanation' as const, feet } } : { max: 1, range: Number(match[5]) }),
      ...(types.length > 0 ? { types } : {}),
    },
    onSuccess: 'none',
    effects,
    ...(/Success: The target is immune/.test(text) ? { inures: true } : {}),
  };
}

/** "The marilith teleports up to 120 feet to an unoccupied space it can see." */
const LEAP = /\bteleports? (?:itself or a willing [a-z]+ within \d+ feet of itself )?up to (\d+) feet to an unoccupied space (?:it|the [a-z -]+?) can see/;

/** A teleport of the stat block: nothing else, or with damage for whoever stands around the space it leaves. */
function leapAction(ability: MonsterAbility, time: MonsterAction['time']): MonsterAction | undefined {
  const match = LEAP.exec(ability.description);
  if (!match) return undefined;
  const rest = ability.description.slice(match.index + match[0].length);
  const left = /^, and each creature within (\d+) feet of the space it left takes ([^.]*damage)\./.exec(rest);
  const damage = left ? rolls(left[2]!) : [];
  if (left ? damage.length === 0 : !/^\.\s*(?:The [a-z -]+ can[’']t take this action again[^.]*\.)?\s*$/.test(rest)) return undefined;
  return {
    name: baseName(ability.name),
    time,
    target: left ? { max: 8, range: 'self', shape: { kind: 'emanation', feet: Number(left[1]) } } : { max: 0, range: 'self' },
    ...(left ? { damage } : {}),
    onSuccess: 'none',
    leap: { feet: Number(match[1]) },
  };
}

/** World-Shaking Movement: a wave around the monster that breaks Concentration and throws the smaller creatures down, with no save. */
function shockWave(ability: MonsterAbility): MonsterAction | undefined {
  const match = /in a (\d+)-foot Emanation originating from itself\. Creatures in that area lose Concentration and, if (Tiny|Small|Medium|Large|Huge) or smaller, have the Prone condition/.exec(ability.description);
  if (!match) return undefined;
  return {
    name: baseName(ability.name),
    time: 'action',
    target: { max: 8, range: 'self', shape: { kind: 'emanation', feet: Number(match[1]) } },
    onSuccess: 'none',
    effects: [{ unfocuses: true }, { maxSize: match[2]!.toLowerCase() as Size, conditions: [{ id: 'prone' }] }],
  };
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** How the Multiattack sentence works the action in: "... and uses X", "... and uses X, Y, or Z", "It can replace one attack with a use of X". */
function inMultiattack(name: string, text: string | undefined): MonsterAction['multiattack'] {
  if (!text) return undefined;
  const escaped = escapeRegExp(name);
  if (new RegExp(`replace [^.]*? with a use of [^.]*?\\b${escaped}\\b`).test(text)) return 'replaces';
  const uses = new RegExp(`\\buses? (?!of )[^.]*?\\b${escaped}\\b[^.]*`).exec(text);
  if (!uses) return undefined;
  return /\bor\b/.test(uses[0]) ? 'either' : 'adds';
}

/** "The kraken throws a Large or smaller creature Grappled by it to a space it can see within 60 feet": the save is for the thrown creature and for whoever it lands on. */
function flingAction(ability: MonsterAbility, time: MonsterAction['time']): MonsterAction | undefined {
  const thrown = new RegExp(`throws an? ${SIZED} creature Grappled by it to a space it can see within (\\d+) feet`).exec(ability.description);
  if (!thrown) return undefined;
  const held = ability.description.replace('the creature thrown and each creature in the destination space', `one ${thrown[1]} creature Grappled by the monster`);
  const action = saveAction({ ...ability, description: held }, time);
  return action && { ...action, fling: { feet: Number(thrown[2]) } };
}

/** "Whenever it roars, the roar has a different effect, as detailed below": the entries named after it come in their order, each once, and Multiattack's "uses Roar" means the next of them. */
const IN_TURN = /has a different effect, as detailed below/;

/* ------------------------------ traits ------------------------------ */

const FLAGS: Readonly<Record<string, keyof MonsterPassives>> = {
  'Pack Tactics': 'packTactics',
  'Blood Frenzy': 'bloodFrenzy',
  'Bloodied Frenzy': 'bloodiedFrenzy',
  'Blurred Form': 'blurredForm',
  'Magic Resistance': 'magicResistance',
  'Undead Fortitude': 'undeadFortitude',
  Flyby: 'flyby',
  Evasion: 'evasion',
  Invisibility: 'invisible',
  Reactive: 'reactive',
  'Reflective Carapace': 'reflective',
};

export interface MonsterSpecials {
  /** By attack name: what the hit does besides its plain damage. */
  attacks: Map<string, { effects?: MonsterEffect[]; conditional?: ConditionalDamage[] }>;
  actions: MonsterAction[];
  passives: MonsterPassives;
  /** What the engine now plays, as "Kind: Name" (kinds: Trait, Action, Bonus Action, Reaction, Rider, Conditional), so the GM's notes can leave it out. */
  played: Set<string>;
}

export function monsterSpecials(block: {
  attacks: readonly SrdMonsterAttack[];
  traits: readonly MonsterAbility[];
  otherActions: readonly MonsterAbility[];
  bonusActions: readonly MonsterAbility[];
  reactions: readonly MonsterAbility[];
  multiattackText?: string;
  /** The senses line of the stat block, as the data file words it. */
  senses?: Record<string, unknown>;
}): MonsterSpecials {
  const out: MonsterSpecials = { attacks: new Map(), actions: [], passives: {}, played: new Set() };
  // "Darkvision 120 ft. (unimpeded by magical Darkness)".
  if (/unimpeded by magical darkness/i.test(String(block.senses?.['darkvision'] ?? ''))) out.passives.unimpeded = true;

  for (const attack of block.attacks) {
    const effects = attack.rider ? parseEffects(attack.rider) : undefined;
    const extra = conditional(attack);
    if (effects) out.played.add(`Rider: ${attack.name}`);
    if (extra.length > 0 && extra.length === attack.conditionalDamage.length) out.played.add(`Conditional: ${attack.name}`);
    if (effects || extra.length > 0) out.attacks.set(attack.name, { ...(effects ? { effects } : {}), ...(extra.length > 0 ? { conditional: extra } : {}) });
  }

  const add = (kind: string, ability: MonsterAbility, action: MonsterAction | undefined, series?: { name: string; after?: string }): void => {
    if (!action) return;
    const how = action.time === 'action' ? inMultiattack(series?.name ?? action.name, block.multiattackText) : undefined;
    const ordered = series ? { perDay: 1, ...(series.after ? { after: series.after } : {}) } : {};
    out.actions.push({ ...action, ...ordered, ...(how ? { multiattack: how } : {}) });
    out.played.add(`${kind}: ${ability.name}`);
  };
  const series = block.otherActions.filter((ability) => IN_TURN.test(ability.description)).map((ability) => baseName(ability.name));
  const last = new Map<string, string>();
  for (const ability of block.otherActions) {
    const name = baseName(ability.name);
    const of = series.find((header) => name.endsWith(` ${header}`));
    const action = flingAction(ability, 'action') ?? lureAction(ability, 'action') ?? saveAction(ability, 'action') ?? leapAction(ability, 'action');
    add('Action', ability, action, of ? { name: of, ...(last.has(of) ? { after: last.get(of)! } : {}) } : undefined);
    if (of && action) last.set(of, action.name);
    if (series.includes(name) && block.otherActions.some((other) => baseName(other.name).endsWith(` ${name}`))) out.played.add(`Action: ${ability.name}`);
  }
  for (const ability of block.bonusActions) {
    // Nimble Escape, Cunning Action, Shadow Stealth: "The goblin takes the Disengage or Hide action."
    const quick = /^(?:While in Dim Light or Darkness, )?[Tt]he [a-z -]+ takes the ((?:Dash|Disengage|Hide)(?:(?:,? or |, )(?:Dash|Disengage|Hide))*) action\.$/.exec(ability.description);
    if (quick) {
      out.passives.bonusActions = (['dash', 'disengage', 'hide'] as const).filter((action) => quick[1]!.toLowerCase().includes(action));
      out.played.add(`Bonus Action: ${ability.name}`);
    } else add('Bonus Action', ability, saveAction(ability, 'bonus') ?? leapAction(ability, 'bonus'));
  }

  for (const trait of block.traits) {
    const name = baseName(trait.name);
    const flag = FLAGS[name];
    const absorbs = /^([A-Z][a-z]+) Absorption$/.exec(name)?.[1]?.toLowerCase();
    if (flag === 'invisible' && !/has the Invisible condition\.$/.test(trait.description)) continue;
    if (flag) (out.passives as Record<string, unknown>)[flag] = true;
    else if (name === 'Legendary Resistance') out.passives.legendaryResistance = trait.usesPerDay ?? Number(/\((\d+)\/Day/.exec(trait.name)?.[1] ?? 1);
    else if (name === 'Regeneration') {
      const amount = /regains (\d+) Hit Points at the start of each of its turns/.exec(trait.description);
      const stopped = /takes ([A-Z][a-z]+)(?: or ([A-Z][a-z]+))? damage, this trait doesn[’']t function/.exec(trait.description);
      if (!amount) continue;
      const stoppedBy = (stopped?.slice(1) ?? []).filter((type): type is string => type !== undefined).map((type) => type.toLowerCase()).filter(isDamageType);
      out.passives.regeneration = { amount: Number(amount[1]), ...(stoppedBy.length > 0 ? { stoppedBy } : {}) };
    } else if (absorbs && isDamageType(absorbs)) out.passives.absorbs = absorbs;
    else if (name === 'Sunlight Sensitivity' || name === 'Sunlight Weakness') {
      // The engine knows the sunlight of a Daylight spell; that of the day outside is the GM's to tell, so the note stays.
      out.passives.sunlight = name === 'Sunlight Weakness' ? 'weakness' : 'sensitivity';
      continue;
    } else {
      const dies = name === 'Death Burst' || /when it dies\./.test(trait.description);
      add('Trait', trait, dies ? saveAction(trait, 'death') : (aura(trait) ?? presence(trait)));
      continue;
    }
    out.played.add(`Trait: ${trait.name}`);
  }

  for (const reaction of block.reactions) {
    const name = baseName(reaction.name);
    const text = reaction.description;
    const bonus = /adds (\d+) to its AC against that attack/.exec(text);
    // Whirlwind of Sand: "... is hit by an attack roll. Response: The mummy adds 2 to its AC against the attack, ... and the mummy teleports up to 60 feet ..."
    const whirl = /is hit by an attack roll\.\s*Response: The [a-z -]+ adds (\d+) to its AC against the attack, possibly causing the attack to miss, and the [a-z -]+ teleports up to (\d+) feet to an unoccupied space it can see\.(?: Each creature of its choice that it can see within 5 feet of its destination space has the ([A-Z][a-z]+) condition until the end of the [a-z -]+[’']s next turn\.)?/.exec(text);
    // Pursuit: "Another creature the nalfeshnee can see ends its move within 120 feet ... uses Teleport, but its destination space must be within 10 feet of the triggering creature."
    const pursuit = /ends its move within (\d+) feet of the [a-z -]+\.\s*Response: The [a-z -]+ uses Teleport, but its destination space must be within (\d+) feet of the triggering creature/.exec(text);
    if ((name === 'Parry' || name === 'Riposte') && bonus) out.passives.parry = { bonus: Number(bonus[1]), ...(name === 'Riposte' ? { riposte: true } : {}) };
    else if (whirl) {
      const condition = whirl[3]?.toLowerCase();
      out.passives.whirl = { name, bonus: Number(whirl[1]), feet: Number(whirl[2]), ...(condition && isCondition(condition) ? { condition } : {}) };
    }
    else if (pursuit) out.passives.pursuit = { name, feet: Number(pursuit[1]), within: Number(pursuit[2]) };
    // Protective Magic: the engine casts these two by itself when their trigger comes (they are read with the monster's other spells).
    else if (!/^The [a-z -]+ casts (?:Counterspell|Shield)(?: or (?:Counterspell|Shield))* in response to the spell[’']s trigger/.test(text)) continue;
    out.played.add(`Reaction: ${reaction.name}`);
  }
  return out;
}

/* ------------------------------ spells ------------------------------ */

/** A stat block entry as the data file has it, for the entries that cast spells. */
interface RawCaster {
  name: string;
  usage?: { type: string; times?: number };
  spellcasting?: {
    ability: { index: string };
    dc?: number;
    modifier?: number;
    spells: Array<{ index: string; name: string; level: number; usage?: { type: string; times?: number } }>;
  };
}

/** "It can replace one attack with a use of Spellcasting to cast Scorching Ray (level 3 version)." */
const CAST_IN_MULTIATTACK = /Spellcasting to cast ([A-Z][A-Za-z' ]+?)(?= \(| or |[.,]|$)/g;

/**
 * The spells a monster casts, from its Spellcasting action and from the
 * entries that cast one spell each: a Bonus Action Misty Step, a Reaction
 * Shield, a Legendary Action that comes with numbers of its own. The engine plays those it has mechanics for and ignores the rest.
 * A count on the entry itself is shared by the spells under it.
 */
export function monsterSpellcasting(
  block: { actions: readonly RawCaster[]; bonusActions: readonly RawCaster[]; reactions: readonly RawCaster[]; legendaryActions: readonly RawCaster[]; multiattackText?: string },
  spellInfo: (index: string) => (SpellInfo & { damage?: unknown }) | undefined,
): MonsterSpellcasting | undefined {
  // "It can replace one attack with a use of Spellcasting to cast X", "... and it can use Spellcasting to cast X", or Spellcasting with no spell named.
  const routine = block.multiattackText ?? '';
  const named = [...routine.matchAll(CAST_IN_MULTIATTACK)].map((match) => match[1]!.toLowerCase());
  const how = /replace one attack with[^.]*Spellcasting/.test(routine) ? ('replaces' as const) : routine.includes('Spellcasting') ? ('adds' as const) : undefined;
  const spells: MonsterSpell[] = [];
  let numbers: Omit<MonsterSpellcasting, 'spells'> | undefined;
  // A spell is listed once for each moment it is cast at: on the monster's turn, as a Reaction, as a Legendary Action.
  const when = (time: MonsterSpell['time']): string => (time === 'reaction' || time === 'legendary' ? time : 'turn');
  const read = (entries: readonly RawCaster[], time?: MonsterSpell['time']): void => {
    for (const entry of entries) {
      const casting = entry.spellcasting;
      if (!casting) continue;
      const ability = asAbility(casting.ability.index);
      const dc = casting.dc ?? numbers?.dc ?? 10;
      numbers ??= { ability, dc, attackBonus: casting.modifier ?? dc - 8 };
      // "2/Day" on the entry, or a Recharge, which a fight seldom sees come back.
      const shared = entry.usage?.type === 'per day' ? (entry.usage.times ?? 1) : entry.usage ? 1 : undefined;
      for (const listed of casting.spells) {
        const info = spellInfo(listed.index);
        if (!info || spells.some((known) => known.spell.index === info.index && when(known.time) === when(time))) continue;
        const rolls = [...(info.attack ? (['attack'] as const) : []), ...(info.save ? (['save'] as const) : [])];
        const own = listed.usage?.type === 'per day' ? (listed.usage.times ?? 1) : undefined;
        spells.push({
          spell: {
            index: info.index,
            name: info.name,
            level: info.level,
            ability,
            source: 'class',
            school: info.school,
            castingTime: info.castingTime,
            concentration: info.concentration,
            ritual: info.ritual,
            ...(rolls.length > 0 ? { rolls } : {}),
            ...(info.damage ? { harms: true as const } : {}),
          },
          level: Math.max(info.level, listed.level),
          ...(own !== undefined ? { perDay: own } : shared !== undefined ? { perDay: shared, pool: entry.name } : {}),
          ...(time ? { time } : {}),
          ...(how && !time && (named.length === 0 || named.includes(info.name.toLowerCase())) ? { multiattack: how } : {}),
          ...(info.damage ? { damages: true } : {}),
        });
      }
    }
  };
  read(block.actions);
  read(block.bonusActions, 'bonus');
  read(block.reactions, 'reaction');
  read(block.legendaryActions, 'legendary');
  return numbers && spells.length > 0 ? { ...numbers, spells } : undefined;
}

/* ------------------------------ Legendary Actions ------------------------------ */

/** Legendary Actions a monster has between two of its turns. Stat blocks give 3, and one more in the monster's lair. */
const LEGENDARY_USES = 3;

const LEGENDARY_ATTACK = /makes one ([A-Z][\w’' ]+?)(?: or ([A-Z][\w’' ]+?))? attack/;
const LEGENDARY_CAST = /(?:uses Spellcasting to cast|casts) ([A-Z][\w’' ]+?)(?= \(|,|\.| on )/;
const LEGENDARY_USE = /\buses ([A-Z][\w’' ]+?)(?=[.,]| and )/;
/** The index the data files give a spell of that name. */
const spellIndex = (name: string): string => name.toLowerCase().replace(/[’']/g, '').replace(/\s+/g, '-');

/**
 * The Legendary Actions the engine plays: one attack, with or without a move
 * before it; a spell; a saving-throw effect; a special action of the stat
 * block by name. The others stay in the notes.
 */
export function monsterLegendary(block: {
  legendaryActions: readonly MonsterAbility[];
  attacks: ReadonlyArray<{ name: string }>;
  actions: readonly MonsterAction[];
  spells: readonly MonsterSpell[];
}): MonsterLegendary | undefined {
  const has = (list: ReadonlyArray<{ name: string }>, name: string | undefined): name is string => name !== undefined && list.some((entry) => entry.name === name);
  const actions: LegendaryAction[] = [];
  for (const ability of block.legendaryActions) {
    const text = ability.description;
    const once = /can[’']t take this action again/.test(text);
    const save = saveAction(ability, 'action');
    const attack = LEGENDARY_ATTACK.exec(text);
    const cast = LEGENDARY_CAST.exec(text);
    const used = LEGENDARY_USE.exec(text)?.[1];
    const leap = LEAP.exec(text);
    const hop = leapAction(ability, 'action');
    const wave = shockWave(ability);
    let option: Omit<LegendaryAction, 'name' | 'once'> | undefined;
    if (save) {
      // Its limit is the Legendary Action itself, not a Recharge or a count for the day.
      const { recharge: _recharge, perDay: _perDay, ...special } = save;
      // "The solar teleports up to 60 feet ... each creature in a 10-foot Emanation originating from the solar at its destination space."
      option = { special: { ...special, ...(leap ? { leap: { feet: Number(leap[1]), strikes: 'after' as const } } : {}) } };
    } else if (attack && has(block.attacks, attack[1]) && (attack[2] === undefined || has(block.attacks, attack[2]))) {
      const before = text.slice(0, attack.index);
      // "The dragon moves up to half its Speed, and it makes one Rend attack."
      const moves = /\b(?:moves?|fl(?:y|ies))\b/.test(before) ? (/\bhalf its (?:[A-Z][a-z]+ )?Speed/.test(before) ? ('half' as const) : true) : undefined;
      option = { attack: [attack[1]!, ...(attack[2] ? [attack[2]] : [])], ...(leap && leap.index < attack.index ? { leap: Number(leap[1]) } : moves ? { moves } : {}) };
    } else if (hop) {
      option = { special: hop };
    } else if (wave) {
      option = { special: wave, ...(/moves up to its Speed/.test(text) ? { moves: true } : {}) };
    } else if (cast && block.spells.some((entry) => entry.spell.index === spellIndex(cast[1]!))) {
      // "... to cast Invisibility on itself, and it can fly up to half its Fly Speed."
      const own = /on itself/.test(text);
      const flies = /can fly up to half its Fly Speed/.test(text);
      option = { spell: spellIndex(cast[1]!), ...(own ? { own } : {}), ...(own && flies ? { moves: 'half' as const } : {}) };
    } else if (has(block.attacks, used)) {
      option = { attack: [used] };
    } else if (has(block.actions, used)) {
      option = { uses: used };
    }
    if (option) actions.push({ name: ability.name, ...(once ? { once } : {}), ...option });
  }
  return actions.length > 0 ? { uses: LEGENDARY_USES, actions } : undefined;
}
