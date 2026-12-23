import { readFileSync } from 'node:fs';
import { z } from 'zod';
import type { Scenario } from './schema.ts';

const FLOORS = ['grass', 'swamp', 'sand', 'snow', 'stone', 'wood', 'city', 'lava', 'sea', 'deep'] as const;
const TRAITS = ['high', 'slow', 'water', 'chasm', 'trees', 'clutter', 'hall', 'bridge', 'pillars'] as const;
const LIGHTS = ['dim', 'dark'] as const;

const MapSchema = z.strictObject({
  /** What most of the ground is made of. */
  theme: z.enum(FLOORS),
  /** Left out where the place is brightly lit. */
  light: z.enum(LIGHTS).optional(),
  /** One entry per zone of the encounter, in the same order: its own floor where it has one, then what is there. */
  zones: z.array(z.array(z.enum([...FLOORS, ...TRAITS]))),
});
/** By scenario id, then by encounter id. */
export const EncounterMapsSchema = z.record(z.string(), z.record(z.string(), MapSchema));

type Floor = (typeof FLOORS)[number];
type Trait = (typeof TRAITS)[number];
type Light = (typeof LIGHTS)[number];

export interface EncounterMap {
  /** What to seed the map's dice with: two fights in one place, described alike, get the same ground. */
  seed: string;
  theme: Floor;
  /** Bright Light when absent. Not in the seed: the same place by night keeps its ground. */
  light?: Light;
  zones: Array<{ floor: Floor; traits: Trait[] }>;
}

const isFloor = (word: Floor | Trait): word is Floor => (FLOORS as readonly string[]).includes(word);

let maps: z.infer<typeof EncounterMapsSchema> | undefined;

/** Every map written by hand, as in data/maps.json. */
export function encounterMaps(): z.infer<typeof EncounterMapsSchema> {
  maps ??= EncounterMapsSchema.parse(JSON.parse(readFileSync(new URL('../data/maps.json', import.meta.url), 'utf8')));
  return maps;
}

/** What the battle map of an encounter is made of. It has no words in it, so it is the same in every language. */
export function encounterMap(scenario: Scenario, encounterId: string): EncounterMap | undefined {
  const map = encounterMaps()[scenario.id]?.[encounterId];
  const place = scenario.encounters.find((encounter) => encounter.id === encounterId)?.location;
  return map && {
    seed: `${scenario.id}/${place} ${map.theme} ${map.zones.map((words) => words.join(' ')).join('|')}`,
    theme: map.theme,
    ...(map.light && { light: map.light }),
    zones: map.zones.map((words) => ({ floor: words.find(isFloor) ?? map.theme, traits: words.filter((word): word is Trait => !isFloor(word)) })),
  };
}
