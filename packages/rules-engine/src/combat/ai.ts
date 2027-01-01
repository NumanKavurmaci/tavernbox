import type { Decisions } from '../decisions.ts';
import type { Rng } from '../rng.ts';
import { applyCommand, averageDamage, escapesOf, pickTarget, shotRange, specialWorth } from './commands.ts';
import { all, bonusActions, effectiveSpeed, has, hostile, isActive, isIncapacitated, present, ready, profileOf, threats } from './core.ts';
import { sees, sought, stealthOf } from './sight.ts';
import { ANY_WAY, closeCost, longWayRound, reachOf, riderOf, routeInSight, routeToCover, within } from './space.ts';
import { bothHands } from './hands.ts';
import { leapSpot, planCast, specialReady, specialTargets, spellPlan, type SpellPlan } from './monsters.ts';
import { RuleError, currentId, type CombatCommand, type CombatEvent, type Combatant, type CommandResult, type Encounter } from './types.ts';

/**
 * A plain tactic for whoever's turn it is: get up, go for the nearest enemy,
 * hit it with the best attack, end the turn. Monsters use it so a fight never
 * waits for the GM; it can also play a character whose player is away.
 */

const hasRangedOption = (actor: Combatant): boolean => shotRange(actor) !== undefined;

function attackCommands(enc: Encounter, actor: Combatant, target: Combatant, sameZone: boolean): CombatCommand[] {
  // Monsters, and Druids in a Beast form.
  if (actor.attacks) {
    const byDamage = [...actor.attacks].sort(
      (a, b) => averageDamage(b.damage[0]?.dice ?? '0') - averageDamage(a.damage[0]?.dice ?? '0'),
    );
    const single = byDamage.map((attack): CombatCommand => ({ type: 'attack', actorId: actor.id, targetId: target.id, weapon: attack.name }));
    return actor.multiattack?.length ? [{ type: 'multiattack', actorId: actor.id, targetId: target.id }, ...single] : single;
  }
  const scored = (actor.weapons ?? [])
    .filter((w) => ready(actor, w) && (sameZone ? true : w.def.ranged || w.def.properties.includes('thrown')))
    // In melee range a bow shoots at Disadvantage, so prefer a blade there.
    .filter((w) => !(w.def.properties.includes('two-handed') && actor.hasShield))
    .map((w) => {
      const profile = profileOf(actor, w.def);
      const penalty = sameZone && w.def.ranged ? 4 : 0;
      return { def: w.def, score: averageDamage(profile.damageDice) + profile.damageModifier + profile.attackBonus - penalty };
    })
    .sort((a, b) => b.score - a.score);
  const commands = scored.map((w): CombatCommand => ({ type: 'attack', actorId: actor.id, targetId: target.id, weapon: w.def.index, ...(sameZone && bothHands(enc, actor, w.def) ? { twoHanded: true } : {}) }));
  if (sameZone) commands.push({ type: 'attack', actorId: actor.id, targetId: target.id, weapon: 'unarmed' });
  return commands;
}

/** What a round of plain attacks is worth to a monster: the average damage of its Multiattack, or of its best attack, at two hits in three. */
function attackWorth(actor: Combatant): number {
  const average = (name: string): number => {
    const attack = actor.attacks?.find((entry) => entry.name === name);
    return attack ? attack.damage.reduce((total, roll) => total + averageDamage(roll.dice), 0) : 0;
  };
  const best = Math.max(0, ...(actor.attacks ?? []).map((attack) => average(attack.name)));
  const routine = (actor.multiattack ?? []).reduce((total, entry) => total + entry.count * Math.max(0, ...entry.options.map(average)), 0);
  return (Math.max(best, routine) * 2) / 3;
}

/**
 * The special actions worth this turn's action or Bonus Action, best first.
 * One with a Recharge or a daily limit is used as soon as it catches someone;
 * one the monster can repeat at will has to beat its attacks. Those that are
 * part of Multiattack are left to it.
 */
function specialCommands(enc: Encounter, actor: Combatant, time: 'action' | 'bonus'): CombatCommand[] {
  const plain = attackWorth(actor);
  return (actor.actions ?? [])
    .filter((action) => action.time === time && specialReady(actor, action) && !(action.multiattack && actor.multiattack?.length))
    .map((action) => {
      const targets = specialTargets(enc, actor, action);
      const scarce = action.recharge !== undefined || action.perDay !== undefined;
      return { action, targets, worth: specialWorth(enc, actor, action, targets) + (scarce || time === 'bonus' ? 1000 : 0) };
    })
    .filter((entry) => entry.targets.length > 0 && entry.worth > (time === 'bonus' ? 0 : plain))
    .sort((a, b) => b.worth - a.worth)
    .map((entry): CombatCommand => ({ type: 'special', actorId: actor.id, action: entry.action.name, targets: entry.targets.map((c) => c.id) }));
}

/**
 * A spell with a count for the day is cast as soon as it has someone to be
 * cast at, and so is one that mends a friend. One the monster casts at will
 * goes first only when it deals damage and its area catches more than one
 * enemy; the rest wait until its attacks reach nobody. Spells that Multiattack works in are left to it.
 */
function eager(actor: Combatant, plan: SpellPlan): boolean {
  if (plan.entry.multiattack && actor.multiattack?.length) return false;
  return plan.mends || plan.entry.perDay !== undefined || (plan.area && plan.caught > 1 && plan.entry.damages === true);
}

/** The spells worth this turn's action or Bonus Action, highest level first. With `fallback`, those kept for when nothing else works. */
function spellCommands(enc: Encounter, actor: Combatant, time: 'action' | 'bonus', fallback = false): CombatCommand[] {
  return (actor.spellcasting?.spells ?? [])
    .map((entry) => (entry.time === 'legendary' ? undefined : spellPlan(enc, actor, entry)))
    .filter((plan): plan is SpellPlan => plan !== undefined && plan.time === time && (time === 'bonus' || eager(actor, plan) !== fallback))
    .sort((a, b) => b.entry.level - a.entry.level)
    .map((plan): CombatCommand => planCast(actor, plan));
}

/**
 * Nothing it does gets a creature to this enemy, this turn or a later one:
 * it cannot move (a Forcecage around it, a grapple), it is Frightened of that
 * one, or no way leads there (a wall across the room, the enemy held in the air).
 */
function cutOff(enc: Encounter, actor: Combatant, target: Combatant): boolean {
  if (!enc.board) return false;
  if (effectiveSpeed(actor) <= 0 || actor.conditions.some((state) => state.id === 'frightened' && state.sourceId === target.id)) return true;
  return closeCost(enc, actor, target, reachOf(actor), ANY_WAY) === Infinity;
}

/** How far a Ranger's beast lets its master get before it follows. */
const HEEL_FEET = 30;

/** Plays the current combatant's whole turn. Does nothing if the fight is over. */
export function autoTurn(encounter: Encounter, rng: Rng, decisions?: Decisions): CommandResult {
  let enc = encounter;
  const events: CombatEvent[] = [];
  const id = currentId(enc);
  if (enc.over || enc.mode !== 'combat' || id === undefined) return { encounter: enc, events };

  const attempt = (command: CombatCommand): boolean => {
    try {
      const result = applyCommand(enc, command, rng, decisions);
      enc = result.encounter;
      events.push(...result.events);
      return true;
    } catch (error) {
      if (error instanceof RuleError) return false;
      throw error;
    }
  };
  const me = (): Combatant => enc.combatants[id]!;
  const myTurn = (): boolean => !enc.over && currentId(enc) === id && !isIncapacitated(me());
  const startRound = enc.round;
  const stillThisTurn = (): boolean => myTurn() && enc.round === startRound;

  if (has(me(), 'prone')) attempt({ type: 'stand', actorId: id });
  // A creature caught in a net or by a spell spends its action trying to get out of it.
  const caught = escapesOf(me()).find((from) => from === 'net' || from === 'bonds');
  if (caught) attempt({ type: 'escape', actorId: id, from: caught });
  const special = (time: 'action' | 'bonus'): boolean =>
    stillThisTurn() && (specialCommands(enc, me(), time).some(attempt) || spellCommands(enc, me(), time).some(attempt));

  /** On a battle map: one walk a turn to a square its shots reach the target from. */
  let repositioned = false;
  const takeAim = (target: Combatant): boolean => {
    const range = shotRange(me());
    if (repositioned || !enc.board || !range) return false;
    repositioned = true;
    // Rather within normal range than at the edge of the long one.
    const way = routeInSight(enc, me(), target, range.normal) ?? routeInSight(enc, me(), target, range.long);
    const end = way?.[way.length - 1];
    return end !== undefined && attempt({ type: 'move', actorId: id, to: { x: end.x, y: end.y } });
  };

  /** On a battle map: one walk a turn up to its mark for a breath that is ready and catches nobody from where it stands. */
  let closed = false;
  const closeFor = (target: Combatant): boolean => {
    const ready = (me().actions ?? []).some((action) => action.time === 'action' && (action.recharge !== undefined || action.perDay !== undefined) && specialReady(me(), action));
    if (closed || !enc.board || !ready || hasRangedOption(me())) return false;
    closed = true;
    return attempt({ type: 'move', actorId: id, toward: target.id }) && stillThisTurn() && special('action');
  };

  /**
   * A goblin's Nimble Escape, a spy's Cunning Action: a monster with its Bonus Action still to spend and nobody on it
   * hides where it stands, or a few steps off behind cover, and has Advantage on its next attack from there.
   */
  const lurk = (): void => {
    if (!stillThisTurn() || me().sheet || me().turn.bonusUsed || !bonusActions(me()).includes('hide') || stealthOf(me()) !== undefined || threats(enc, me()).length > 0) return;
    const hide: CombatCommand = { type: 'action', actorId: id, action: 'hide', bonus: true };
    if (attempt(hide)) return;
    const way = routeToCover(enc, me(), all(enc).filter((c) => hostile(me(), c) && isActive(c) && present(c)));
    const end = way?.[way.length - 1];
    if (end && attempt({ type: 'move', actorId: id, to: { x: end.x, y: end.y } }) && stillThisTurn()) attempt(hide);
  };

  /** A teleport of its stat block, for this turn's action or Bonus Action, that sets it down within reach of a target it cannot walk up to. */
  const leapTo = (target: Combatant, time: 'action' | 'bonus'): boolean => {
    if (!enc.board || (time === 'bonus' ? me().turn.bonusUsed : me().turn.actions < 1)) return false;
    return (me().actions ?? []).some((action) => {
      if (action.time !== time || !action.leap || !specialReady(me(), action)) return false;
      const at = leapSpot(enc, me(), action, target);
      return at !== undefined && attempt({ type: 'special', actorId: id, action: action.name, targets: [], at });
    });
  };

  // A mount that is ridden goes where its rider takes it, and of its own does no more than keep its guard up.
  const ridden = riderOf(enc, me()) !== undefined;
  if (ridden && stillThisTurn() && me().turn.actions > 0) attempt({ type: 'action', actorId: id, action: 'dodge' });

  for (let guard = 0; guard < 12 && !ridden && stillThisTurn() && (me().turn.actions > 0 || me().turn.attacksLeft > 0); guard++) {
    // It sees none of its enemies and one of them is hiding: it looks for that one first.
    if (me().turn.actions > 0 && sought(enc, me()).length > 0 && !all(enc).some((c) => hostile(me(), c) && isActive(c) && present(c) && sees(enc, me(), c)) && attempt({ type: 'action', actorId: id, action: 'search' })) continue;
    // A Ranger's beast goes at an enemy only at its master's word: left to itself it keeps near its master and its
    // guard up. With its master unable to give that word, it fights as it sees fit.
    const master = me().companion === 'primal' ? enc.combatants[me().masterId ?? ''] : undefined;
    if (master && present(master) && isActive(master) && !isIncapacitated(master)) {
      if (!within(enc, me(), master, HEEL_FEET)) attempt({ type: 'move', actorId: id, toward: master.id });
      if (stillThisTurn() && me().turn.actions > 0) attempt({ type: 'action', actorId: id, action: 'dodge' });
      break;
    }
    const target = pickTarget(enc, me());
    if (!target) {
      // Enemies stand before it and it may harm none of them (Charmed by each): it keeps its guard up.
      if (me().turn.actions > 0 && all(enc).some((c) => hostile(me(), c) && isActive(c) && present(c))) attempt({ type: 'action', actorId: id, action: 'dodge' });
      break;
    }
    // A breath or a gaze that already reaches someone goes first.
    if (me().turn.actions > 0 && special('action')) continue;
    if (me().turn.actions > 0 && closeFor(target)) continue;
    /** Near enough to step up to the target as part of an attack, and not only through a Wall of Fire that it can walk around in a turn more. */
    const inStep = (): boolean => closeCost(enc, me(), target, reachOf(me())) < Infinity && !longWayRound(enc, me(), target, reachOf(me()));
    let sameZone = inStep();
    // A balor, a marilith: out of reach of its feet, the target is not out of reach of its Teleport.
    if (!sameZone && !hasRangedOption(me()) && leapTo(target, 'bonus')) sameZone = stillThisTurn() && inStep();
    // Creatures without a ranged attack walk up; the others hold their ground and shoot.
    while (!sameZone && !hasRangedOption(me()) && stillThisTurn()) {
      if (!attempt({ type: 'move', actorId: id, toward: target.id })) break;
      sameZone = stillThisTurn() && inStep();
    }
    if (!stillThisTurn()) break;
    if (me().turn.actions > 0 && special('action')) continue;
    if (attackCommands(enc, me(), target, sameZone).some(attempt)) continue;
    // A creature that cannot attack (a familiar) distracts the enemy it came up to, for whoever strikes next;
    // one that flies by untouched goes back to its master's side afterwards.
    if (me().turn.actions > 0 && me().companion === 'familiar') {
      attempt({ type: 'move', actorId: id, toward: target.id });
      if (stillThisTurn() && attempt({ type: 'help', actorId: id, targetId: target.id })) {
        if (me().passives?.flyby && me().masterId) attempt({ type: 'move', actorId: id, toward: me().masterId! });
        continue;
      }
    }
    // Nothing between an archer and its mark, and the mark in range: it looks for the spot before it gives up the shot.
    if (takeAim(target)) continue;
    // Out of reach of its attacks: a spell it would otherwise not spend the turn on.
    if (me().turn.actions > 0 && spellCommands(enc, me(), 'action', true).some(attempt)) continue;
    // A nalfeshnee's Teleport takes its action, and where a Dash would go only part of the way it goes all of it.
    if (leapTo(target, 'action')) continue;
    if (me().turn.actions < 1) break;
    // Nothing reaches, and nothing will however far it runs: it keeps its guard up rather than Dash on the spot.
    if (cutOff(enc, me(), target)) {
      attempt({ type: 'action', actorId: id, action: 'dodge' });
      break;
    }
    // Nothing reaches: close the distance instead. Attacks still owed by Extra Attack are lost.
    if (!attempt({ type: 'action', actorId: id, action: 'dash' })) break;
    attempt({ type: 'move', actorId: id, toward: target.id });
  }

  if (!ridden && !me().turn.bonusUsed) special('bonus');
  if (!ridden) lurk();
  if (stillThisTurn()) attempt({ type: 'end_turn', actorId: id });
  return { encounter: enc, events };
}
