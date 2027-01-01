import { airless, armorClassOf, breathTurns, currentId, distanceFeet, homeSide, isActive, lastingAreas, lightRows, mayStepIn, neighbours, outOfSight, placedLights, turnOptions, type Combatant, type ConditionState, type EffectState, type Encounter } from '@dnd/rules-engine';
import type { CombatView, CombatantView, Health, StateView } from '@dnd/shared';

function health(c: Combatant): Health {
  if (c.dead) return 'dead';
  // At 0 Hit Points, or knocked out and spared.
  if (!isActive(c)) return 'down';
  if (c.hp >= c.hpMax) return 'healthy';
  return c.hp * 2 > c.hpMax ? 'wounded' : 'bloodied';
}

/** An enemy that nobody of the party sees: the players learn that it is there, and not where. */
export const lostToParty = (encounter: Encounter, c: Combatant | undefined): boolean => c !== undefined && c.side === 'enemy' && !c.dead && outOfSight(encounter, c);

/** Where what lies on a creature comes from and when it ends. No numbers: a save's DC and a Stealth total are for the players to find out. */
function states(c: Combatant, encounter: Encounter): StateView[] {
  const known = (id: string | undefined): id is string => id !== undefined && encounter.combatants[id] !== undefined && !lostToParty(encounter, encounter.combatants[id]);
  return [...c.conditions, ...c.effects].flatMap((state: ConditionState | EffectState) => {
    const by = state.sourceId ?? state.concentrationOf;
    const told = {
      ...(by !== c.id && known(by) ? { by } : {}),
      ...(state.until && known(state.until.of) ? { until: { ...state.until } } : {}),
      ...(state.concentrationOf ? { concentration: true as const } : {}),
      ...(state.save ? { save: state.save.ability } : {}),
      ...(state.id === 'starry-form' && state.choice ? { choice: state.choice } : {}),
    };
    return Object.keys(told).length > 0 ? [{ id: state.id, ...told }] : [];
  });
}

/** What the people of the scenario look like, by name. */
type Looks = ReadonlyMap<string, string>;

function view(c: Combatant, encounter: Encounter, actor: Combatant | undefined, looks: Looks, shadows: boolean, behind: boolean): CombatantView {
  // Nothing is lost to the Game Master.
  const lost = !behind && lostToParty(encounter, c);
  /** Where it stands is told: the party sees it, or the table shows what it does not see as a shadow. */
  const placed = !lost || shadows;
  const known = states(c, encounter);
  const ahead = (encounter.extraTurns ?? []).filter((turn) => turn.id === c.id).length;
  return {
    id: c.id,
    name: c.name,
    side: c.side,
    kind: c.kind,
    ref: c.ref,
    zone: c.zone,
    engaged: placed ? neighbours(encounter, c).map((other) => other.id) : [],
    ...(c.at && placed ? { at: { ...c.at } } : {}),
    ...(lost ? { unseen: true as const } : {}),
    size: c.size,
    ...(c.kind === 'monster' && looks.has(c.name) ? { look: looks.get(c.name)! } : {}),
    ...(c.masterId ? { masterId: c.masterId } : {}),
    ...(c.riding ? { riding: c.riding.on } : {}),
    ...(c.inside && !c.dead ? { inside: c.inside.on } : {}),
    ...(c.swayed ? { swayedBy: c.swayed.by } : {}),
    ...(actor && placed && Number.isFinite(distanceFeet(encounter, actor, c)) ? { feet: distanceFeet(encounter, actor, c) } : {}),
    initiative: encounter.initiative[c.id] ?? 0,
    conditions: [...new Set(c.conditions.map((state) => state.id))],
    // Whoever stands in an Antimagic Field shows it, as its bearer does.
    effects: [...new Set([...c.effects.map((state) => state.id), ...(c.nulled ? (['antimagic-field'] as const) : [])])],
    ...(known.length > 0 ? { states: known } : {}),
    health: health(c),
    ...(c.concentration ? { concentration: c.concentration } : {}),
    ...(c.readied ? { readied: { when: c.readied.when, name: c.readied.name } } : {}),
    ...(c.form ? { form: { index: c.form.index, name: c.form.name } } : {}),
    ...(ahead > 0 ? { turnsAhead: ahead } : {}),
    // The players see their own numbers; an enemy shows only how hurt it looks.
    ...(behind || homeSide(c) === 'party' ? { hp: c.hp, hpMax: c.hpMax, tempHp: c.tempHp, ...((c.resources?.['arcane-ward'] ?? 0) > 0 ? { ward: c.resources!['arcane-ward'] } : {}), deathSaves: { ...c.deathSaves }, ...(c.stable && c.hp <= 0 && !c.dead ? { stable: true as const } : {}) } : {}),
    ...(behind ? { armorClass: armorClassOf(c) } : {}),
    ...(homeSide(c) === 'party' && airless(encounter, c) ? { breath: Math.max(0, breathTurns(c) - (c.breath ?? 0)) } : {}),
  };
}

/**
 * What the players may see of a fight. Enemy Hit Points and stat blocks stay on the server. With `shadows`, the table is shown where the enemies it does not see are.
 * `behind` is the Game Master's side of the screen: every creature where it stands, with its Hit Points and Armor Class. It goes to the GM's connection alone.
 */
export function combatView(encounter: Encounter, looks: Looks = new Map(), shadows = false, behind = false, foes = false): CombatView {
  const current = currentId(encounter) ?? '';
  const actor = encounter.combatants[current];
  const lit = lightRows(encounter);
  const stepping = mayStepIn(encounter);
  const lights = placedLights(encounter);
  // A called creature that has left the fight is in nobody's way and on nobody's list.
  const order = encounter.order.filter((id) => !encounter.combatants[id]!.gone);
  return {
    round: encounter.round,
    currentId: current,
    order,
    ...(stepping.length > 0 ? { mayStepIn: stepping } : {}),
    combatants: order.map((id) => view(encounter.combatants[id]!, encounter, actor, looks, shadows, behind)),
    ...(encounter.board ? { board: encounter.board } : {}),
    ...(lastingAreas(encounter).length > 0 ? { areas: lastingAreas(encounter) } : {}),
    ...(encounter.underwater ? { underwater: true as const } : {}),
    ...(encounter.light && lit ? { light: encounter.light, lit } : {}),
    ...(lights.length > 0 ? { lights } : {}),
    zones: encounter.zones.map((zone) => ({ ...zone })),
    links: encounter.links.map(([a, b]) => [a, b]),
    canHide: encounter.canHide,
    // `foes`: the enemy that is up is the Game Master's to play, so its options go with the view from behind the screen.
    ...(actor && (actor.side === 'party' || foes) && !encounter.over ? { options: turnOptions(encounter, current, { risks: true }) } : {}),
  };
}
