import { CELL_FEET, COVER_NAMES, CURSES, PRISMATIC_COLORS, homeSide, type CombatEvent, type D20Detail, type DamageAdjustment, type Encounter } from '@dnd/rules-engine';
import type { SeenCombatEvent } from '@dnd/shared';
import { findSpell, ruleText, wildMagicSurge } from '@dnd/srd-data';
import { lostToParty } from './combat-view.ts';
import { DEFAULT_LANGUAGE, PHRASES, title, type Language, type Phrases } from './phrases.ts';

export { withSuffix } from './phrases.ts';

/**
 * Says what the rules engine did, one line per event. The lines go into the
 * game log for the players and into the GM's prompt: the sentences are in the
 * language of the game (see phrases.ts), names stay in English, and every
 * number comes from the engine.
 *
 * An enemy's numbers are not told, in the lines or in the events the log
 * keeps: its Armor Class, its Hit Points, and what it adds to a d20. The die it
 * rolled and how the roll ended are. Nor is the way an enemy went that
 * nobody of the party sees once it has gone.
 */

/** One of the enemy's own: a monster that fights for the party under a charm keeps its numbers to itself all the same. */
const isEnemy = (encounter: Encounter, id: string | undefined): boolean => id !== undefined && encounter.combatants[id] !== undefined && homeSide(encounter.combatants[id]) === 'enemy';

type Without<T, K extends PropertyKey> = T extends unknown ? Omit<T, K & keyof T> : never;

function without<T extends object, K extends keyof T>(value: T, ...keys: K[]): Without<T, K> {
  const copy: Partial<T> = { ...value };
  for (const key of keys) delete copy[key];
  return copy as unknown as Without<T, K>;
}

/** The events as the table may see them, for the game log. With `shadows`, where an unseen enemy walks is told. */
export function seenEvents(events: readonly CombatEvent[], encounter: Encounter, shadows = false): SeenCombatEvent[] {
  const enemy = (id: string | undefined): boolean => isEnemy(encounter, id);
  return events.map((event): SeenCombatEvent => {
    switch (event.type) {
      case 'damage':
      case 'heal':
        return enemy(event.targetId) ? without(event, 'hp', 'hpMax') : event;
      case 'attack': {
        const seen = enemy(event.attackerId) ? without(event, 'roll') : event;
        return enemy(event.targetId) ? without(seen, 'armorClass') : seen;
      }
      case 'save':
      case 'check':
        return enemy(event.combatantId) ? without(event, 'roll') : event;
      case 'move':
        return !shadows && lostToParty(encounter, encounter.combatants[event.combatantId]) ? without(event, 'at', 'path') : event;
      default:
        return event;
    }
  });
}

const signed = (n: number): string => (n >= 0 ? `+ ${n}` : `- ${Math.abs(n)}`);
/** Effects whose index does not read as the name players know. */
const EFFECT_NAMES: Readonly<Record<string, string>> = {
  reckless: 'Reckless Attack',
  'poison-ward': 'Protection from Poison',
  enlarged: 'Enlarge',
  reduced: 'Reduce',
  'heroes-feast': "Heroes' Feast",
  'crusaders-mantle': "Crusader's Mantle",
  'yolandes-regal-presence': "Yolande's Regal Presence",
  hamstrung: 'Hamstring Blow',
  reeling: 'Staggering Blow',
  sundered: 'Sundering Blow',
  studied: 'Studied Attacks',
  vexed: 'Vex',
  sapped: 'Sap',
  dazed: 'Daze',
  'smite-of-protection': 'Smite of Protection',
  'hunters-defense': "Superior Hunter's Defense",
  'natures-sanctuary': "Nature's Sanctuary",
  'unbreakable-majesty': 'Unbreakable Majesty',
  'dragon-wings': 'Dragon Wings',
  'trance-of-order': 'Trance of Order',
  'arcane-sword': 'Arcane Sword',
  'delayed-blast-fireball': 'Delayed Blast Fireball',
  forcecage: 'Forcecage',
  'reverse-gravity': 'Reverse Gravity',
  'prismatic-spray': 'Prismatic Spray',
  regenerate: 'Regenerate',
  'antimagic-field': 'Antimagic Field',
  befuddled: 'Befuddlement',
  'holy-aura': 'Holy Aura',
  'mind-blank': 'Mind Blank',
  foresight: 'Foresight',
  'storm-of-vengeance': 'Storm of Vengeance',
  'time-stop': 'Time Stop',
  'time-stopped': 'Time Stop',
  staggered: 'Stunning Strike',
  marked: 'Guiding Bolt',
  commanded: 'Command',
  guarded: 'Multiattack Defense',
  abjured: 'Abjure Foes',
  'hunters-mark': "Hunter's Mark",
  'protection-from-evil': 'Protection from Evil and Good',
  inspired: 'Bardic Inspiration',
  mocked: 'Vicious Mockery',
  lit: 'Starry Wisp',
  enfeebled: 'Ray of Enfeeblement',
  weakened: 'Weakening Breath',
  haunted: 'Phantasmal Killer',
  dancing: "Otto's Irresistible Dance",
  heated: 'Heat Metal (Disadvantage)',
  cursed: 'Bestow Curse',
  confused: 'Confusion',
  'dragons-breath': "Dragon's Breath",
  'minor-elementals': 'Conjure Minor Elementals',
  halted: 'Speed 0',
  protected: 'Protection',
  parrying: 'Defensive Duelist',
  hobbled: 'Slasher (Hamstring)',
  oiled: 'Oil',
  helped: 'Help',
  assisted: 'Help',
  coated: 'Poison, Basic',
  invulnerable: 'Potion of Invulnerability',
  slasher: 'Slasher (Enhanced Critical)',
  crusher: 'Crusher (Enhanced Critical)',
  'roving-aim': 'Steady Aim',
  'woodland-beings': 'Conjure Woodland Beings',
  alacrity: 'Aura of Alacrity',
  'psi-leap': 'Psi-Powered Leap',
};
const FEATURE_NAMES: Readonly<Record<string, string>> = {
  'hunters-prey': "Hunter's Prey",
  'monks-focus': "Monk's Focus",
  'paladins-smite': "Paladin's Smite",
  'dragons-breath': "Dragon's Breath",
  'lands-aid': "Land's Aid",
  'natures-wrath': "Nature's Wrath",
  'natures-veil': "Nature's Veil",
  'natures-sanctuary': "Nature's Sanctuary",
  'superior-hunters-defense': "Superior Hunter's Defense",
  'war-gods-blessing': "War God's Blessing",
  'commanders-strike': "Commander's Strike",
  'beasts-strike': "Beast's Strike",
  'hills-tumble': "Hill's Tumble",
  'psi-guarded-mind': 'Guarded Mind',
  'psi-powered-leap': 'Psi-Powered Leap',
  'travel-along-the-tree': 'Travel along the Tree',
};

/** Where a condition comes from that needs no telling: the rules themselves, or what the line before has just said. */
const PLAIN_SOURCES: ReadonlySet<string> = new Set(['hidden', 'trait', 'dying', 'grapple', 'shove', 'fall', 'Knocking Out']);

/** What a save is against or a condition comes from, by the name players know: a spell, a feature, a monster's attack. */
const sourceName = (source: string): string => FEATURE_NAMES[source] ?? findSpell(source)?.name ?? (/^[a-z0-9-]+$/.test(source) ? title(source) : source);

/* ------------------------------ lines ------------------------------ */

/** Dice the party puts on an enemy's d20: it rolled them or named the spell, so they are told where the enemy's own bonus is not. */
const PARTY_DICE: ReadonlySet<string> = new Set(['Cutting Words', 'Bend Luck', 'Cosmic Omen', 'Improve Fate', 'Mind Sliver', 'Synaptic Static', 'Bane']);

/** A d20 as it is told, with what gave it Advantage or Disadvantage. `bare`: the die alone, for a creature whose bonus is not the table's to know. */
function d20(roll: D20Detail, say: Phrases, bare = false): string {
  const why = roll.mode === 'normal' ? [] : [...new Set(roll[roll.mode])].map((reason) => (say.circumstances as Readonly<Record<string, string>>)[reason] ?? say.word(sourceName(reason)));
  const die = roll.rolls.length > 1 ? `d20 ${roll.rolls.join('/')} (${say.term(roll.mode)}${why.length > 0 ? `: ${why.join(', ')}` : ''})` : `d20 ${roll.natural}`;
  const told = (entries: D20Detail['extra']): string => entries.map((entry) => ` ${signed(entry.value)} ${say.word(entry.label)}`).join('');
  if (bare) return `${die}${told(roll.extra.filter((entry) => PARTY_DICE.has(entry.label)))}${say.hidden}`;
  const extra = told(roll.extra);
  return `${die} ${signed(roll.modifier)}${extra} = ${roll.total}`;
}

/** How damage was changed, where the rules have a name for it; the rest is in the language's own words. */
const ADJUSTMENT_TERMS: Readonly<Partial<Record<DamageAdjustment, string>>> = {
  resistance: 'Resistance',
  vulnerability: 'Vulnerability',
  immunity: 'Immunity',
  evaded: 'Evasion',
};

/**
 * What dealt the damage, as it stands in brackets: the weapon or spell, then
 * every feature that had a part in it. "Greatsword + Rage + Sneak Attack" is a
 * hit; "Greatsword, Graze" is damage the feature deals on its own.
 */
function dealtBy({ source, parts, boosts = [] }: Extract<CombatEvent, { type: 'damage' }>, say: Phrases): string {
  const own = sourceName(source);
  const labels = parts.map((part) => sourceName(part.label));
  const others = [...new Set([...boosts, ...labels])].filter((label) => label !== own);
  return [own, ...others].map(say.word).join(labels.includes(own) ? ' + ' : ', ');
}

export function describeCombatEvents(events: readonly CombatEvent[], encounter: Encounter, language: Language = DEFAULT_LANGUAGE): string[] {
  const say = PHRASES[language];
  const adjustments: Readonly<Partial<Record<DamageAdjustment, string>>> = { ...Object.fromEntries(Object.entries(ADJUSTMENT_TERMS).map(([id, term]) => [id, say.word(term)])), ...say.adjustments };
  const effects: Readonly<Record<string, string>> = { ...EFFECT_NAMES, ...say.effectNames };
  const name = (id: string | undefined): string => (id ? (encounter.combatants[id]?.name ?? id) : say.someone);
  const at = (targets: readonly string[]): string => (targets.length > 0 ? say.targets(targets.map(name).join(', ')) : '');
  const zone = (id: string): string => encounter.zones.find((entry) => entry.id === id)?.name ?? id;
  const enemy = (id: string | undefined): boolean => isEnemy(encounter, id);
  const die = (roll: D20Detail, of: string): string => d20(roll, say, enemy(of));
  const reasonOf = (reason: string): string => (say.checkReasons as Readonly<Record<string, string>>)[reason] ?? sourceName(reason);
  const lines: string[] = [];
  for (const [index, event] of events.entries()) {
    switch (event.type) {
      case 'combat_start':
        lines.push(say.order(event.order.map((entry) => `${entry.name} ${entry.initiative}`).join(', ')));
        break;
      case 'round_start':
        if (event.round > 1) lines.push(say.round(event.round));
        break;
      case 'turn_start':
      case 'turn_end':
        break;
      case 'move': {
        // Pushed or pulled across the map: how far, whatever part of it that ends in.
        if (event.how === 'push' || event.how === 'pull') {
          lines.push(say.shift(name(event.combatantId), event.feet ?? (event.path?.length ?? 1) * CELL_FEET, event.how === 'pull', event.by));
          break;
        }
        if (event.from !== event.to || !event.at) {
          lines.push(say.move(name(event.combatantId), zone(event.to), event.how === 'teleport'));
          break;
        }
        // A walk inside one part of the map: said once, and not at all when the next line says where it led.
        const next = events[index + 1];
        const told = next !== undefined && (next.type === 'move' || next.type === 'engage' || next.type === 'withdraw') && next.combatantId === event.combatantId;
        if (event.how === 'teleport') lines.push(say.blink(name(event.combatantId)));
        else if (!told) lines.push(say.step(name(event.combatantId)));
        break;
      }
      case 'fall':
        lines.push(say.fall(name(event.combatantId), event.feet));
        break;
      case 'engage':
        lines.push(say.engage(name(event.combatantId), name(event.targetId)));
        break;
      case 'withdraw':
        lines.push(say.withdraw(name(event.combatantId), event.forced === true));
        break;
      case 'action':
        lines.push(
          event.action === 'stand'
            ? say.stand(name(event.combatantId))
            : event.action === 'escape'
              ? say.escape(name(event.combatantId))
              : say.action(name(event.combatantId), say.term(event.action), event.bonus === true),
        );
        break;
      case 'attack':
        lines.push(
          `${event.opportunity ? say.opportunity : ''}${say.attack(name(event.attackerId), name(event.targetId), event.attack, die(event.roll, event.attackerId), enemy(event.targetId) ? undefined : event.armorClass, event.critical ? 'critical' : event.hit ? 'hit' : 'miss', event.cover ? say.word(COVER_NAMES[event.cover]) : '')}`,
        );
        break;
      case 'check':
        lines.push(say.check(name(event.combatantId), say.term(event.check), reasonOf(event.reason), die(event.roll, event.combatantId), event.dc, say.outcome(event.success)));
        break;
      case 'save':
        lines.push(
          event.roll
            ? say.save(name(event.combatantId), say.ability(event.ability), say.word(sourceName(event.source)), say.outcome(event.success), die(event.roll, event.combatantId), event.dc)
            : say.save(name(event.combatantId), say.ability(event.ability), say.word(sourceName(event.source)), say.automatic(event.success)),
        );
        break;
      case 'damage': {
        const types = [...new Set(event.parts.map((part) => say.term(part.type)))].join(say.and);
        const notes = event.adjustments.map((adjustment) => `, ${adjustments[adjustment]}${adjustment === 'reduced' && event.soaks ? `: ${event.soaks.map(say.word).join(', ')}` : ''}`).join('');
        // An attack that deals no damage of its own (a Tentacle that only holds) has none to tell.
        if (types === '' && event.amount === 0) break;
        lines.push(say.damage(name(event.targetId), event.amount, types, `${dealtBy(event, say)}${notes}`));
        break;
      }
      case 'heal':
        lines.push(event.amount > 0 ? say.heal(name(event.targetId), event.amount, say.word(event.source)) : say.unhurt(name(event.targetId), say.word(event.source)));
        break;
      case 'unaffected':
        if (event.by === 'spell') lines.push(say.unreached(name(event.targetId), say.word(sourceName(event.source))));
        else lines.push(event.by === 'healing' ? say.unhealed(name(event.targetId), say.word(event.source)) : say.immune(name(event.targetId), say.term(event.by), PLAIN_SOURCES.has(event.source) ? undefined : say.word(sourceName(event.source))));
        break;
      case 'temp_hp':
        lines.push(say.tempHp(name(event.targetId), event.tempHp, say.word(event.source)));
        break;
      case 'condition':
        lines.push(say.condition(name(event.targetId), say.term(event.condition), event.added, event.added && event.source && !PLAIN_SOURCES.has(event.source) ? say.word(sourceName(event.source)) : undefined));
        break;
      case 'effect':
        lines.push(say.effect(name(event.targetId), effects[event.effect] ?? title(event.effect), event.added));
        break;
      case 'death_save':
        lines.push(say.deathSave(name(event.combatantId), event.natural, event.result, event.successes, event.failures, event.modifier));
        break;
      case 'down':
        lines.push(say.down(name(event.combatantId)));
        break;
      case 'stabilized':
        lines.push(say.stabilized(name(event.combatantId)));
        break;
      case 'knocked_out':
        lines.push(say.knockedOut(name(event.combatantId)));
        break;
      case 'death':
        lines.push(say.death(name(event.combatantId)));
        break;
      case 'summon':
        lines.push(say.summoned(name(event.combatantId), name(event.creatureId)));
        break;
      case 'vanish':
        lines.push(say.vanished(name(event.combatantId)));
        break;
      case 'mount':
        lines.push(say.mounted(name(event.combatantId), name(event.mountId)));
        break;
      case 'dismount':
        lines.push(say.dismounted(name(event.combatantId), name(event.mountId), event.fell === true));
        break;
      case 'dominate':
        lines.push(say.dominated(name(event.combatantId), name(event.targetId)));
        break;
      case 'free':
        lines.push(say.freed(name(event.combatantId)));
        break;
      case 'swallow':
        lines.push(say.swallowed(name(event.combatantId), name(event.targetId)));
        break;
      case 'disgorge':
        lines.push(say.disgorged(name(event.targetId), name(event.combatantId)));
        break;
      case 'curse':
        lines.push(say.cursed(name(event.combatantId), CURSES[event.curse].name, event.source));
        break;
      case 'uncurse':
        lines.push(say.uncursed(name(event.combatantId), event.lifted.join(', ')));
        break;
      case 'scroll':
        lines.push(say.scrollFizzled(name(event.combatantId), event.item));
        break;
      case 'exhaustion':
        lines.push(say.exhaustion(name(event.combatantId), event.level, event.from ? say.suffocating : undefined));
        break;
      case 'spell': {
        if (event.into) {
          lines.push(say.spellStored(name(event.casterId), event.name, event.slotLevel, event.into.name, event.into.holder === event.casterId ? undefined : name(event.into.holder)));
          break;
        }
        if (event.burst) {
          lines.push(`${say.spellBursts(name(event.casterId), event.name)}${at(event.targets)}`);
          break;
        }
        const meta = event.metamagic?.length ? ` Metamagic: ${event.metamagic.map(title).join(', ')}.` : '';
        lines.push(`${say.spell(name(event.casterId), event.name, event.slotLevel, event.ritual, event.item)}${meta}${at(event.targets)}${event.choice !== undefined ? say.chosen(say.term(event.choice)) : ''}${event.narrative ? say.narrativeSpell : ''}`);
        break;
      }
      case 'feature': {
        if ((event.feature === 'wild-magic-surge' || event.feature === 'tamed-surge') && event.roll !== undefined) {
          // The table's row in the game's language; the engine plays out some rows, the rest is the Game Master's to tell.
          // A Tamed Surge names its row instead of rolling for it.
          const row = wildMagicSurge(event.roll);
          const text = ruleText('wild-magic-surge', row.index, language) ?? row.description;
          lines.push(event.feature === 'tamed-surge' ? say.tamedSurge(name(event.combatantId), text) : say.wildMagic(name(event.combatantId), event.roll, text));
          break;
        }
        // A layer of a Prismatic Wall is down: `roll` counts those that are.
        if (event.feature === 'prismatic-wall' && event.roll !== undefined) {
          lines.push(say.prismaticLayer(name(event.combatantId), event.roll, event.roll >= PRISMATIC_COLORS.length));
          break;
        }
        // A Wish through Divine Intervention: `roll` is how many Long Rests the prayer stays away.
        if (event.feature === 'greater-divine-intervention' && event.roll !== undefined) {
          lines.push(say.prayerAway(name(event.combatantId), event.roll));
          break;
        }
        // A Rage that begins comes with its effect; without it the Bonus Action keeps going one that is on.
        if (event.feature === 'rage' && !events.some((other) => other.type === 'effect' && other.effect === 'rage' && other.added && other.targetId === event.combatantId)) {
          lines.push(say.keepsRage(name(event.combatantId)));
          break;
        }
        // Command: what the creature does on its turn, instead of anything of its own.
        const order = /^obeys-(.+)$/.exec(event.feature)?.[1];
        if (order !== undefined) {
          lines.push(say.obeys(name(event.combatantId), order));
          break;
        }
        // The ward does this, not the creature it is on.
        if (event.feature === 'sanctuary') {
          lines.push(say.sanctuary(name(event.combatantId), name(event.targets[0])));
          break;
        }
        if (event.feature === 'noticed') {
          lines.push(say.noticed(name(event.combatantId), name(event.targets[0])));
          break;
        }
        if (event.feature === 'counterspell') {
          lines.push(say.countered(name(event.combatantId), name(event.targets[0])));
          break;
        }
        const foretold = event.feature === 'portent' && event.roll !== undefined ? say.foretold(event.roll) : '';
        lines.push(`${say.feature(name(event.combatantId), FEATURE_NAMES[event.feature] ?? title(event.feature))}${at(event.targets)}${foretold}`);
        break;
      }
      case 'item':
        if (event.lit !== undefined) {
          lines.push(say.lamp(name(event.combatantId), event.name, event.lit));
          break;
        }
        lines.push(`${say.feature(name(event.combatantId), event.name)}${at(event.targets)}${event.detail ? ` (${title(event.detail)})` : ''}`);
        break;
      case 'help':
        lines.push(say.help(name(event.combatantId), name(event.targetId), event.how, event.success === true));
        break;
      case 'ready':
        lines.push(say.readied(name(event.combatantId), event.name, event.stage, event.when, name(event.targetId ?? '')));
        break;
      case 'concentration':
        lines.push(say.concentration(name(event.combatantId), findSpell(event.spell)?.name ?? title(event.spell), event.kept, event.dropped === true));
        break;
      case 'combat_end':
        lines.push(say.combatEnd(event.winner, event.xp));
        if (event.spared) lines.push(say.spared(event.spared.map(name).join(', ')));
        if (event.swayed) lines.push(say.stillCharmed(event.swayed.map(name).join(', ')));
        break;
    }
  }
  return lines;
}
