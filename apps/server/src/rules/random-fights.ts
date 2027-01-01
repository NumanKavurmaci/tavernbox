import { createHash } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import {
  READY_TRIGGERS,
  JOINING_METAMAGIC,
  COMPONENT_ITEMS,
  COMPONENT_POUCH,
  RuleError,
  aimOf,
  autoTurn,
  canStand,
  cellsOf,
  companionBodies,
  characterCombatant,
  currentId,
  feetBetween,
  flying,
  forCasting,
  footprint,
  isActive,
  landings,
  makeBoard,
  pointFeet,
  regionAt,
  seededRng,
  shapeOrigin,
  startEncounter,
  turnOptions,
  type Aim,
  type AreaOption,
  type BrutalStrike,
  type Cell,
  type Character,
  type CombatCommand,
  type Combatant,
  type Encounter,
  type Leap,
  type Light,
  type MetamagicId,
  type Rng,
} from '@dnd/rules-engine';
import { expect } from 'vitest';
import { ZONES, act, content, hero, monster, pc, type HeroId } from './helpers.ts';

/** Fights in which the party picks at random among what the options offer, for tests of whole fights. */

/**
 * FIGHT_DIGEST=/tmp/fights.txt writes a fingerprint of how every fight ended.
 * Run it before and after a change that must leave these fights alone, and
 * compare the two files: the dice are seeded, so one changed number shows.
 * FIGHT_DIGEST_DROP=shape,distance leaves those keys out, and the same
 * words out of every list, for a change that only adds data the old fights
 * never read.
 */
const dropped = new Set((process.env.FIGHT_DIGEST_DROP ?? '').split(',').filter(Boolean));
const fingerprint = (label: string, encounter: Encounter): void => {
  if (!process.env.FIGHT_DIGEST) return;
  const state = JSON.stringify(encounter, (key, value: unknown) => (dropped.has(key) ? undefined : Array.isArray(value) ? value.filter((entry) => !(typeof entry === 'string' && dropped.has(entry))) : value));
  appendFileSync(process.env.FIGHT_DIGEST, `${label}: ${createHash('sha1').update(state).digest('hex')}\n`);
};

/** Zone names that give the map high ground, water, mud, trees and clutter in turn. */
const BOARD_NAMES = ['Open ground', 'Rock terrace', 'Lake shore', 'Muddy field', 'Oak grove', 'Storeroom with crates', 'Upper landing'];

/** On a board everyone stands on squares of its own, inside the map, in the zone its square lies in. A rider is on its mount's squares, and a swallowed creature on those of what swallowed it. */
function standsWell(encounter: Encounter, when: string): void {
  const board = encounter.board!;
  const taken = new Map<string, string>();
  for (const c of Object.values(encounter.combatants)) {
    if (!c.at) expect.fail(`${c.id} has no square ${when}`);
    const mount = c.riding ? encounter.combatants[c.riding.on] : undefined;
    expect(regionAt(board, c.at, footprint((c.riding ?? c.inside)?.size ?? c.size)).id, `${c.id} ${when}`).toBe(c.zone);
    // A banished creature and a ghost that is in a body are nowhere on the map.
    if (c.dead || c.effects.some((state) => state.id === 'banished' || state.id === 'possessing')) continue;
    if (c.inside) {
      const host = encounter.combatants[c.inside.on];
      expect(host?.dead, `${c.id} is inside a dead creature ${when}`).toBe(false);
      expect(c.at, `${c.id} is not where the creature that swallowed it is ${when}`).toEqual(host!.at);
      continue;
    }
    if (c.riding) {
      expect(mount?.dead, `${c.id} rides a dead mount ${when}`).toBe(false);
      expect(c.at, `${c.id} is not where its mount is ${when}`).toEqual(mount!.at);
      continue;
    }
    expect(canStand(board, c.at, footprint(c.size), flying(c) ? { fly: true } : {}), `${c.id} cannot stand on ${c.at.x},${c.at.y} ${when}`).toBe(true);
    for (const { x, y } of cellsOf(c.at, footprint(c.size))) {
      const other = taken.get(`${x},${y}`);
      if (other) expect.fail(`${c.id} and ${other} share ${x},${y} ${when}`);
      taken.set(`${x},${y}`, c.id);
    }
    expect(c.turn.movement, `${c.id} movement ${when}`).toBeGreaterThanOrEqual(0);
  }
}

/** At a table with the spell components rule: with every component there is in the pack, or with none and no focus. */
const withRule = (character: Character, bag: 'full' | 'bare'): Combatant => {
  const kept = character.inventory.filter((item) => bag === 'full' || !forCasting(item));
  const inventory = bag === 'full' ? [...kept, { index: COMPONENT_POUCH, count: 1 }, ...Object.keys(COMPONENT_ITEMS).map((index) => ({ index, count: 20 }))] : kept;
  return characterCombatant({ ...character, inventory }, content, 'near', 'party', { spellComponents: true });
};

/** Plays a fight in which the party picks at random among what `turnOptions` offers. */
export function runFight(seed: number, level: number, enemies: readonly string[], members: ReadonlyArray<HeroId | Character>, light?: Light, components?: 'full' | 'bare', readyAction = false): { encounter: Encounter; refused: string[] } {
  const rng: Rng = seededRng(seed);
  const pick = <T>(list: readonly T[]): T => list[rng.die(Math.max(2, list.length)) % list.length]!;
  const coin = (): boolean => rng.die(2) === 1;
  /** From level 17 a spell on creatures names any of them, and as many as it takes: below that it names the first, as it always did. */
  const wide = level >= 17;
  const among = (list: readonly string[], count: number): string[] => {
    const from = rng.die(list.length) - 1;
    return [...list.slice(from), ...list.slice(0, from)].slice(0, count);
  };
  /** A Brutal Strike effect, and from level 17 a second one that differs. */
  const brutalEffects = (effects: readonly BrutalStrike[], two: boolean): { brutal: BrutalStrike; brutalAlso?: BrutalStrike } => {
    const brutal = pick(effects);
    return { brutal, ...(two ? { brutalAlso: pick(effects.filter((effect) => effect !== brutal)) } : {}) };
  };
  const party = members.flatMap((who) => {
    const character = typeof who === 'string' ? hero(who, level) : who;
    const member = components ? withRule(character, components) : pc(character);
    return [member, ...companionBodies(member, content)];
  });
  const foes = enemies.map((index, n) => monster(index, `e${n + 1}`, n % 2 === 0 ? 'near' : 'far'));
  // The map has dice of its own, so that it does not shift those of the fight.
  const board = makeBoard({ zones: [{ id: 'near', name: BOARD_NAMES[seed % BOARD_NAMES.length]! }, { id: 'far', name: BOARD_NAMES[(seed + 3) % BOARD_NAMES.length]! }] }, seededRng(seed + 1000));
  // In the lit fights the scene is full of cover; in the others the place decides who can hide.
  let encounter = startEncounter({ zones: ZONES, combatants: [...party, ...foes], board, ...(light ? { light } : { canHide: true }), ...(readyAction ? { readyAction } : {}) }, rng).encounter;
  const refused: string[] = [];
  standsWell(encounter, 'at the start');
  for (let turns = 0; !encounter.over && turns < 400; turns += 1) {
    const id = currentId(encounter)!;
    if (encounter.combatants[id]!.side === 'enemy') {
      encounter = autoTurn(encounter, rng).encounter;
      continue;
    }
    for (let step = 0; step < 6 && !encounter.over && currentId(encounter) === id; step += 1) {
      const options = turnOptions(encounter, id);
      const commands: CombatCommand[] = [];
      const focus = encounter.combatants[id]!.resources?.['focus'] ?? 0;
      for (const attack of options.attacks) {
        for (const target of attack.targets) {
          // The riders an attack option offers, each taken half of the time.
          const flurry = attack.flurry === true && coin();
          const stunning = attack.stunning === true && focus >= (flurry ? 2 : 1) && coin();
          const harm = attack.harm === true && coin();
          const spells = (attack.onHit ?? []).filter((spell) => !spell.melee || target.how === 'melee');
          const spell = spells.length > 0 && coin() ? pick(spells) : undefined;
          const brutal = attack.brutal !== undefined && attack.brutalTargets!.includes(target.id) && coin();
          // A maneuver, with the second creature Sweeping Attack needs and Maneuvering Attack can take.
          const sweep = attack.sweepTargets?.[target.id];
          const rides = (attack.maneuvers ?? []).filter((maneuver) => maneuver !== 'sweeping-attack' || sweep !== undefined);
          const maneuver = rides.length > 0 && coin() ? pick(rides) : undefined;
          const allies = Object.values(encounter.combatants).filter((c) => c.side === 'party' && c.id !== id && isActive(c)).map((c) => c.id);
          const second = maneuver === 'sweeping-attack' ? pick(sweep!) : maneuver === 'maneuvering-attack' && allies.length > 0 ? pick(allies) : undefined;
          // Which attack of the turn this entry is.
          const kind = {
            extra: attack.extra,
            haste: attack.haste,
            ...(attack.bonus ? { bonus: true } : {}),
            ...(attack.horde ? { horde: true } : {}),
            ...(attack.sudden ? { sudden: true } : {}),
            ...(attack.hew ? { hew: true } : {}),
            ...(attack.pole ? { pole: true } : {}),
          };
          commands.push({
            type: 'attack',
            actorId: id,
            targetId: target.id,
            weapon: attack.weapon,
            ...kind,
            ...(options.cunning && options.cunning.effects.length > 0 ? { cunning: [pick(options.cunning.effects)] } : {}),
            // A magic weapon that spends charges on a hit: some of the time, as many as it takes.
            ...(attack.charges && coin() ? { charges: 1 + (rng.die(attack.charges.most) % attack.charges.most) } : {}),
            ...(attack.dreadful && coin() ? { dreadful: pick(attack.dreadful) } : {}),
            ...(attack.smite && coin() ? { smite: true } : {}),
            ...(maneuver ? { maneuver } : {}),
            ...(second ? { maneuverTarget: second } : {}),
            ...(attack.inspired && coin() ? { inspired: true } : {}),
            ...(attack.elemental && coin() ? { elemental: pick(attack.elemental) } : {}),
            ...(flurry ? { flurry: true } : {}),
            ...(stunning ? { stunning: true } : {}),
            ...(harm ? { harm: true } : {}),
            ...(attack.quivering && coin() ? { quivering: true } : {}),
            ...(attack.rend && coin() ? { rend: true } : {}),
            ...(attack.push && coin() ? { push: true } : {}),
            ...(attack.bash && coin() ? { bash: pick(attack.bash) } : {}),
            ...(attack.techniques && (flurry || !attack.flurry) && coin() ? { technique: pick(attack.techniques) } : {}),
            ...(attack.reckless && (brutal || coin()) ? { reckless: true } : {}),
            ...(brutal ? brutalEffects(attack.brutal!, attack.brutalTwo === true) : {}),
            ...(spell ? { onHit: spell.free && coin() ? { spell: spell.spell, free: true } : spell.slotLevels.length > 0 ? { spell: spell.spell, slotLevel: pick(spell.slotLevels) } : { spell: spell.spell, free: true } } : {}),
          });
          if (attack.wrestleTargets?.includes(target.id)) commands.push({ type: 'attack', actorId: id, targetId: target.id, weapon: attack.weapon, haste: attack.haste, unarmed: pick(attack.unarmedModes!) });
          if (attack.masteries) commands.push({ type: 'attack', actorId: id, targetId: target.id, weapon: attack.weapon, ...kind, mastery: pick(attack.masteries) });
        }
      }
      /** An aim for an area: at this creature, or along the map from where the actor stands. */
      const aimAt = (area: AreaOption, target?: string): Aim => {
        const from = encounter.combatants[target ?? id]!.at!;
        const how = aimOf(area.shape);
        const toward = target ? { x: from.x + 0.5, y: from.y + 0.5 } : { x: from.x + 3.5, y: from.y + 1.5 };
        return { ...(how.at ? { at: from } : {}), ...(how.toward ? { toward: how.at && target ? { x: from.x + 3.5, y: from.y + 0.5 } : toward } : {}) };
      };
      /** Behind a wall a creature's own square is no point to set an area down on: the aim is then left to the rules. */
      const walled = (area: AreaOption, target?: string): boolean => {
        const origin = target !== undefined ? shapeOrigin(area.shape, { at: encounter.combatants[target]!.at! }) : undefined;
        return origin !== undefined && typeof area.range === 'number' && pointFeet(encounter, encounter.combatants[id]!, origin, area.range) > area.range;
      };
      /** On a board a teleport lands on a square: one of those it can, `beside` this creature when it ends in a strike. */
      const landing = (leap: Leap | undefined, beside?: string): { at?: Cell } | undefined => {
        if (!leap) return {};
        const me = encounter.combatants[id]!;
        const others = Object.values(encounter.combatants).filter((c) => c.id !== id && c.at && !c.dead);
        const near = beside ? encounter.combatants[beside]! : undefined;
        const open = landings(encounter.board!, me.at!, footprint(me.size), leap, others.flatMap((c) => cellsOf(c.at!, footprint(c.size)))).filter(
          (cell) => !near || feetBetween(encounter.board!, cell, footprint(me.size), near.at!, footprint(near.size)) <= 5,
        );
        return open.length > 0 ? { at: pick(open) } : undefined;
      };
      // What a magic item casts is cast like any other spell, and names the item.
      for (const spell of [...options.spells, ...(options.itemSpells ?? [])]) {
        if (spell.narrative) continue;
        const hostile = spell.targets.filter((target) => encounter.combatants[target]!.side === 'enemy');
        const friendly = spell.targets.filter((target) => encounter.combatants[target]!.side === 'party');
        const wanted = spell.target?.type === 'creatures' && spell.target.who !== 'enemy' && friendly.length > 0 && hostile.length === 0 ? friendly : hostile.length > 0 ? hostile : friendly;
        const zone = wanted[0] ? encounter.combatants[wanted[0]]!.zone : undefined;
        // On a board an area is aimed: at one of those it could catch, or at nobody.
        const targets =
          spell.target?.type === 'area' && !spell.area
            ? wanted.filter((target) => encounter.combatants[target]!.zone === zone).slice(0, spell.target.max)
            : wide && spell.target?.type === 'creatures' && wanted.length > 1
              ? among(wanted, coin() ? spell.target.count : 1)
              : wanted.slice(0, 1);
        const aim = spell.area && (targets.length === 0 || coin()) && !walled(spell.area, targets[0]) ? aimAt(spell.area, targets[0]) : {};
        if (spell.target?.type !== 'self' && targets.length === 0 && (!spell.area || spell.area.choose)) continue;
        // Metamagic: as many options as one spell takes, those that join any other on top, while the points last.
        const metamagic: MetamagicId[] = [];
        let points = options.metamagic?.points ?? 0;
        let room = options.metamagic?.limit ?? 0;
        for (const option of spell.metamagic ?? []) {
          const cost = options.metamagic!.costs[option]!;
          const must = option === 'quickened-spell' && spell.quickenedOnly === true;
          const joins = JOINING_METAMAGIC.includes(option);
          if (cost > points || (!joins && room === 0) || (!must && !coin())) continue;
          metamagic.push(option);
          points -= cost;
          if (!joins) room -= 1;
        }
        if (spell.quickenedOnly && !metamagic.includes('quickened-spell')) continue;
        const land = landing(spell.teleport);
        if (!land) continue;
        commands.push({
          type: 'cast',
          actorId: id,
          spell: spell.spell,
          ...(spell.from
            ? { from: spell.from.key, ...(spell.slotLevels.length > 0 ? { slotLevel: pick(spell.slotLevels) } : spell.from.stored ? { slotLevel: spell.from.level } : {}) }
            : spell.divine || spell.wish ? { ...(spell.divine ? { divine: true } : {}), ...(spell.wish ? { wish: true } : {}) } : spell.slotLevels.length > 0 ? { slotLevel: pick(spell.slotLevels) } : spell.free ? { free: true } : {}),
          ...(spell.target?.type !== 'self' ? { targets } : {}),
          ...aim,
          ...(spell.choices ? { choice: pick(spell.choices) } : {}),
          ...land,
          ...(metamagic.length > 0 ? { metamagic } : {}),
          ...(metamagic.includes('transmuted-spell') ? { transmute: pick(options.metamagic!.transmute) } : {}),
        });
        // Overchannel: the same spell with its dice at their highest, from a slot of level 5 or lower.
        if (spell.overchannel) {
          commands.push({ type: 'cast', actorId: id, spell: spell.spell, slotLevel: pick(spell.slotLevels.filter((level) => level <= 5)), overchannel: true, ...(spell.target?.type !== 'self' ? { targets } : {}), ...aim, ...(spell.choices ? { choice: pick(spell.choices) } : {}), ...land });
        }
        // Tamed Surge: the same spell from a slot, with the surge its caster calls.
        if (spell.surge && !spell.quickenedOnly && coin()) {
          commands.push({ type: 'cast', actorId: id, spell: spell.spell, slotLevel: pick(spell.slotLevels), surge: pick(options.surges!), ...(spell.target?.type !== 'self' ? { targets } : {}), ...aim, ...(spell.choices ? { choice: pick(spell.choices) } : {}), ...land });
        }
      }
      // What else a magic item does: on its user, on those it picks, or over an area it aims.
      for (const power of options.powers ?? []) {
        const targets = power.area ? undefined : power.targets ? [pick(power.targets)] : undefined;
        commands.push({ type: 'item', actorId: id, item: power.item, power: power.power, ...(targets ? { targets } : {}), ...(power.area ? aimAt(power.area, power.targets?.[0]) : {}) });
      }
      // A special action of the form it is in: on one of those it reaches, or over an area it aims.
      for (const special of options.specials ?? []) {
        // A Teleport of the form lands on one of the squares it can.
        if (special.teleport) {
          const land = landing(special.teleport);
          if (land) commands.push({ type: 'special', actorId: id, action: special.action, targets: [], ...land });
          continue;
        }
        commands.push({ type: 'special', actorId: id, action: special.action, targets: special.area ? [] : [pick(special.targets)], ...(special.area ? aimAt(special.area, special.targets[0]) : {}) });
      }
      // A spell of its own cast into an item that holds spells, with a slot the item has room for.
      for (const store of options.storing ?? []) {
        const fitting = options.spells.filter((spell) => spell.level >= 1 && !spell.again && !spell.quickenedOnly && spell.slotLevels.some((level) => store.levels.includes(level)));
        if (fitting.length === 0) continue;
        const spell = pick(fitting);
        commands.push({ type: 'cast', actorId: id, spell: spell.spell, slotLevel: pick(spell.slotLevels.filter((level) => store.levels.includes(level))), into: { key: store.key, holder: store.holder } });
      }
      for (const feature of options.features) {
        // The dice are asked in this order: the targets, then the choice.
        const targets = feature.targets?.length ? { targets: [...(feature.ally ? [feature.ally] : []), ...(feature.maxTargets ? feature.targets.slice(0, feature.maxTargets) : [pick(feature.targets)])] } : {};
        const choice = feature.choices ? pick(feature.choices) : undefined;
        const area = feature.area ?? feature.areas?.[choice ?? ''];
        const land = landing(feature.teleport, feature.targets?.[0]);
        if (!land) continue;
        commands.push({
          type: 'feature',
          actorId: id,
          feature: feature.feature,
          ...(feature.maneuver ? { maneuver: feature.maneuver } : {}),
          ...targets,
          // An area on a board is aimed: at the one named of those it could catch, or at nobody.
          ...(area && !walled(area, targets.targets?.[0]) ? aimAt(area, targets.targets?.[0]) : {}),
          ...(choice !== undefined ? { choice } : {}),
          ...land,
        });
      }
      // A few of the squares in reach.
      for (let n = 0; n < 3 && options.steps?.length; n += 1) {
        const [x, y] = pick(options.steps);
        commands.push({ type: 'move', actorId: id, to: { x, y } });
      }
      for (const standard of options.standardActions) commands.push({ type: 'action', actorId: id, ...standard });
      if (options.canEscape) commands.push({ type: 'escape', actorId: id });
      if (options.canStand) commands.push({ type: 'stand', actorId: id });
      // Getting on a mount twice, so that it happens; then its three actions, and getting off.
      for (const mount of options.mounts ?? []) commands.push({ type: 'mount', actorId: id, targetId: mount }, { type: 'mount', actorId: id, targetId: mount });
      for (const action of options.riding?.actions ?? []) commands.push({ type: 'action', actorId: id, action, mount: true });
      if (options.riding?.dismount) commands.push({ type: 'dismount', actorId: id });
      // Letting go of a spell whose end does something: the bead bursts, what hung in the air falls, the prison opens.
      if (options.drops && ENDED_AT_WILL.includes(options.drops)) commands.push({ type: 'drop_concentration', actorId: id });
      if (commands.length === 0) break;
      // The Ready action, half of the time it is there.
      const held = options.ready && coin() ? pick(options.ready) : undefined;
      const command: CombatCommand = held
        ? {
            type: 'ready',
            actorId: id,
            when: pick(READY_TRIGGERS),
            ...(held.kind === 'attack'
              ? { weapon: held.weapon, ...(held.thrown ? { thrown: true } : {}) }
              : { spell: held.spell, ...(held.slotLevels.length > 0 ? { slotLevel: pick(held.slotLevels) } : {}), ...(held.choices ? { choice: pick(held.choices) } : {}) }),
          }
        : pick(commands);
      if (held) commands.push(command);
      try {
        encounter = act(encounter, command, rng).encounter;
      } catch (error) {
        if (!(error instanceof RuleError)) throw error;
        refused.push(`${id} ${JSON.stringify(command)}: ${error.code}`);
      }
      standsWell(encounter, `after ${JSON.stringify(command)}`);
    }
    if (!encounter.over && currentId(encounter) === id) encounter = act(encounter, { type: 'end_turn', actorId: id }, rng).encounter;
  }
  return { encounter, refused };
}

const ENDED_AT_WILL = ['delayed-blast-fireball', 'reverse-gravity', 'forcecage'];

/** Where everyone stood, for a fight that did not end: the stalemate can be read off the failure. */
export const standing = (encounter: Encounter): string =>
  Object.values(encounter.combatants)
    .map((c) => `${c.id} ${c.hp}/${c.hpMax} ${c.at?.x},${c.at?.y} [${c.conditions.map((state) => state.id).join(' ')}] ${c.concentration ?? ''}`)
    .join('; ');

/** What every fight must leave behind, however it went. */
export function endedWell(where: string, encounter: Encounter, refused: string[]): void {
  fingerprint(where, encounter);
  if (!encounter.over) expect.fail(`${where} did not end: ${standing(encounter)}`);
  expect(refused.join('\n'), where).toBe('');
  for (const c of Object.values(encounter.combatants)) {
    expect(c.hp, `${c.name}, ${where}`).toBeGreaterThanOrEqual(0);
    expect(c.hp, `${c.name}, ${where}`).toBeLessThanOrEqual(c.hpMax);
    for (const left of c.slots ?? []) expect(left, `${c.name} slots, ${where}`).toBeGreaterThanOrEqual(0);
    for (const [resource, left] of Object.entries(c.resources ?? {})) expect(left, `${c.name} ${resource}, ${where}`).toBeGreaterThanOrEqual(0);
  }
}

