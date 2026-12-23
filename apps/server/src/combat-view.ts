import { currentId, distanceFeet, isActive, lastingAreas, neighbours, turnOptions, type Combatant, type Encounter } from '@dnd/rules-engine';
import type { CombatView, CombatantView, Health } from '@dnd/shared';

function health(c: Combatant): Health {
  if (c.dead) return 'dead';
  // At 0 Hit Points, or knocked out and spared.
  if (!isActive(c)) return 'down';
  if (c.hp >= c.hpMax) return 'healthy';
  return c.hp * 2 > c.hpMax ? 'wounded' : 'bloodied';
}

function view(c: Combatant, encounter: Encounter, actor: Combatant | undefined): CombatantView {
  return {
    id: c.id,
    name: c.name,
    side: c.side,
    kind: c.kind,
    ref: c.ref,
    zone: c.zone,
    engaged: neighbours(encounter, c).map((other) => other.id),
    ...(c.at ? { at: { ...c.at } } : {}),
    size: c.size,
    ...(actor && Number.isFinite(distanceFeet(encounter, actor, c)) ? { feet: distanceFeet(encounter, actor, c) } : {}),
    initiative: encounter.initiative[c.id] ?? 0,
    conditions: [...new Set(c.conditions.map((state) => state.id))],
    effects: [...new Set(c.effects.map((state) => state.id))],
    health: health(c),
    ...(c.concentration ? { concentration: c.concentration } : {}),
    ...(c.form ? { form: { index: c.form.index, name: c.form.name } } : {}),
    // The players see their own numbers; an enemy shows only how hurt it looks.
    ...(c.side === 'party' ? { hp: c.hp, hpMax: c.hpMax, tempHp: c.tempHp, deathSaves: { ...c.deathSaves } } : {}),
  };
}

/** What the players may see of a fight. Enemy Hit Points and stat blocks stay on the server. */
export function combatView(encounter: Encounter): CombatView {
  const current = currentId(encounter) ?? '';
  const actor = encounter.combatants[current];
  return {
    round: encounter.round,
    currentId: current,
    order: [...encounter.order],
    combatants: encounter.order.map((id) => view(encounter.combatants[id]!, encounter, actor)),
    ...(encounter.board ? { board: encounter.board } : {}),
    ...(lastingAreas(encounter).length > 0 ? { areas: lastingAreas(encounter) } : {}),
    zones: encounter.zones.map((zone) => ({ ...zone })),
    links: encounter.links.map(([a, b]) => [a, b]),
    canHide: encounter.canHide,
    ...(actor && actor.side === 'party' && !encounter.over ? { options: turnOptions(encounter, current) } : {}),
  };
}
