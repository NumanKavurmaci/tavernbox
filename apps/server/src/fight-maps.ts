import { makeBoard, seededRng, type Board } from '@dnd/rules-engine';
import type { EncounterMap } from '@dnd/scenarios';

/**
 * The maps a player in the Game Master's seat picks from for a fight that no scenario has written: the ground near
 * the party first, then the far one. Each looks the same every time, so the small picture shows the very map.
 */
const MAPS = {
  meadow: { theme: 'grass', zones: [[], ['clutter']] },
  forest: { theme: 'grass', zones: [['trees'], ['trees', 'slow']] },
  hill: { theme: 'grass', zones: [['trees'], ['high']] },
  river: { theme: 'grass', zones: [['bridge'], ['trees']] },
  swamp: { theme: 'swamp', zones: [['slow'], ['water', 'trees']] },
  beach: { theme: 'sand', zones: [['water'], ['clutter']] },
  snow: { theme: 'snow', zones: [['trees'], ['high']] },
  street: { theme: 'city', zones: [['clutter'], ['clutter']] },
  house: { theme: 'wood', zones: [['hall', 'clutter'], ['hall', 'clutter']] },
  dungeon: { theme: 'stone', zones: [['hall', 'clutter'], ['hall', 'pillars']] },
  cave: { theme: 'stone', zones: [['slow'], ['chasm']] },
  ruins: { theme: 'stone', zones: [['pillars'], ['clutter', 'high']] },
  deck: { theme: 'wood', zones: [['clutter'], ['clutter', 'high']] },
  lava: { theme: 'lava', zones: [['pillars'], ['water']] },
} as const satisfies Record<string, { theme: EncounterMap['theme']; zones: ReadonlyArray<EncounterMap['zones'][number]['traits']> }>;

export type FightMapId = keyof typeof MAPS;
export const FIGHT_MAPS = Object.keys(MAPS) as [FightMapId, ...FightMapId[]];

export function fightMap(id: FightMapId): EncounterMap {
  const { theme, zones } = MAPS[id];
  return { seed: `fight-map/${id}`, theme, zones: zones.map((traits) => ({ floor: theme, traits: [...traits] })) };
}

/** A number out of a text, the same every time. */
export function seedOf(text: string): number {
  let hash = 2166136261;
  for (const letter of text) hash = Math.imul(hash ^ letter.codePointAt(0)!, 16777619);
  return hash >>> 0;
}

let boards: Array<{ id: FightMapId; board: Board }> | undefined;
/** Every one of them as it will be fought on. */
export const fightMapBoards = (): Array<{ id: FightMapId; board: Board }> =>
  (boards ??= FIGHT_MAPS.map((id) => {
    const map = fightMap(id);
    return { id, board: makeBoard({ zones: map.zones.map((zone, index) => ({ id: `z${index + 1}`, name: '', ...zone })), theme: map.theme }, seededRng(seedOf(map.seed))) };
  }));
