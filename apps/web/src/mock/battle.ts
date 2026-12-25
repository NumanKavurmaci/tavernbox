import type { CombatView } from '@dnd/shared';
import type { PlayerCommand } from '../model.ts';
import data from './battle.json';

/** `?mock=harita` opens the demo table in the middle of this fight, to look at the battle map without a server. */
export const isMockBattle = (): boolean => new URLSearchParams(window.location.search).get('mock') === 'harita';

type Combatant = CombatView['combatants'][number];

const STATES: Record<string, Partial<Combatant>> = {
  lira: { side: 'party', kind: 'character', hp: 5, hpMax: 12, health: 'bloodied', engaged: ['g1'], conditions: ['grappled'], effects: ['bless', 'shield'], states: [{ id: 'grappled', by: 'g1' }, { id: 'bless', by: 'mira', concentration: true, until: { at: 'start', of: 'mira', turns: 8 } }, { id: 'shield', until: { at: 'start', of: 'lira', turns: 1 } }] },
  doran: { side: 'party', kind: 'character', hp: 8, hpMax: 9, health: 'wounded' },
  mira: { side: 'party', kind: 'character', hp: 7, hpMax: 10, health: 'wounded', concentration: 'bless' },
  g1: { ref: 'goblin-warrior', health: 'bloodied', conditions: ['prone', 'poisoned'], effects: ['hunters-mark'], states: [{ id: 'poisoned', by: 'mira', until: { at: 'start', of: 'mira', turns: 7 }, save: 'con' }, { id: 'hunters-mark', by: 'doran', concentration: true }], engaged: ['lira'] },
  g2: { ref: 'goblin-warrior' },
  ogre: { ref: 'ogre', health: 'wounded' },
};

/** Why the bow rolls as it does: the goblin on the ground is harder to hit from afar and half hidden, the others stand on the ledge. */
const AIM: Record<string, object> = {
  g1: { mode: 'disadvantage', disadvantage: ['target Prone'], cover: 'half' },
  ogre: { mode: 'disadvantage', disadvantage: ['low ground'] },
  g2: { mode: 'disadvantage', disadvantage: ['low ground'] },
};

const spell = (index: string, name: string, level: number, area: object, damage?: string, type?: string) => ({
  spell: index, name, level, time: 'action', slotLevels: level > 0 ? [level] : [], free: false, narrative: false, concentration: false, targets: [],
  target: { type: 'area', max: 9, range: 150 }, area, rolls: { [level]: { save: { ability: 'dex', dc: 14, half: damage !== undefined }, ...(damage ? { damage: [{ dice: damage, type }] } : {}) } },
});

const weapon = (index: string, name: string, damage: string, reach: object, targets: string[]) => ({
  ...reach,
  weapon: index, name, attackBonus: 5, damage, damageType: 'piercing', extra: false, haste: false, cost: 'action',
  targets: targets.map((id) => ({ id, how: 'ranged', longRange: false, ...AIM[id] })),
});

const order = Object.keys(data.places);
const ZONES: Readonly<Record<string, string>> = { mira: 'z1', ogre: 'z3', g2: 'z3' };

export const MOCK_BATTLE = {
  round: 2,
  currentId: 'doran',
  order,
  zones: data.board.regions.map(({ id, name }) => ({ id, name })),
  links: [['z1', 'z2'], ['z2', 'z3']],
  canHide: true,
  board: data.board,
  combatants: Object.entries(data.places).map(([id, place]) => ({
    id, ref: id, side: 'enemy', kind: 'monster', zone: ZONES[id] ?? 'z2', engaged: [], conditions: [], effects: [], health: 'healthy', ...STATES[id], ...place,
  })),
  options: {
    combatantId: 'doran', canAct: true, actions: 1, bonusAction: true, reaction: true, movement: 30, movementMax: 30, attacksLeft: 0, hasteAction: false,
    // Cunning Action lets a Rogue take three of them for a Bonus Action too.
    standardActions: [
      ...['dash', 'disengage', 'dodge', 'hide'].map((action) => ({ action, bonus: false })),
      ...['dash', 'disengage', 'hide'].map((action) => ({ action, bonus: true })),
    ],
    canEscape: false, canStand: false, features: [{ feature: 'innate-sorcery', cost: 'bonus', uses: 1 }],
    // One spell of each shape, so that all of them can be tried on the map.
    spells: [
      spell('fireball', 'Fireball', 3, { shape: { kind: 'sphere', feet: 20 }, range: 150, origin: 'point', who: 'all' }, '8d6', 'fire'),
      spell('burning-hands', 'Burning Hands', 1, { shape: { kind: 'cone', feet: 15 }, range: 0, origin: 'self', who: 'all' }, '3d6', 'fire'),
      spell('lightning-bolt', 'Lightning Bolt', 3, { shape: { kind: 'line', feet: 100, width: 5, own: true }, range: 0, origin: 'self', who: 'all' }, '8d6', 'lightning'),
      spell('web', 'Web', 2, { shape: { kind: 'cube', feet: 20 }, range: 60, origin: 'point', who: 'all' }),
    ],
    attacks: [weapon('shortbow', 'Shortbow', '1d6+3', { range: { normal: 80, long: 320 } }, ['g1', 'ogre', 'g2']), weapon('shortsword', 'Shortsword', '1d6+3', { reach: 5 }, [])],
    items: [
      { item: 'potion-of-healing', name: 'Potion of Healing', count: 2, cost: 'bonus', targets: ['doran'], range: 5, rolls: { healing: '2d4+2' } },
      { item: 'alchemists-fire', name: 'Alchemist’s Fire', count: 1, cost: 'attack', targets: ['g1'], range: 20, rolls: { save: { ability: 'dex', dc: 13 }, damage: [{ dice: '1d4', type: 'fire' }] } },
      { item: 'antitoxin', name: 'Antitoxin', count: 1, cost: 'bonus' },
    ],
    help: [{ id: 'g1', how: 'distract' }],
    steps: data.steps,
    // The far squares draw an Opportunity Attack, so that the warning can be looked at.
    risks: data.steps.filter(([, , cost]) => (cost ?? 0) >= 20).map(([x, y]) => [x, y, ['g1']]),
  },
} as unknown as CombatView;

/** The demo knows one move: walking, once. Everything else needs the rules engine. */
export function mockCommand(combat: CombatView, command: PlayerCommand): CombatView {
  const to = (command as { to?: { x: number; y: number } }).to;
  if (command.type !== 'move' || !to || !combat.options) return combat;
  const cost = data.steps.find(([x, y]) => x === to.x && y === to.y)?.[2] ?? 0;
  return {
    ...combat,
    combatants: combat.combatants.map((one) => (one.id === command.actorId ? { ...one, at: to } : one)),
    options: { ...combat.options, movement: combat.options.movement - cost, steps: [] } as unknown as NonNullable<CombatView['options']>,
  };
}
