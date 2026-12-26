import { readFileSync } from 'node:fs';
import { z } from 'zod';
import type { Scenario } from './schema.ts';
import { formerScenarioId } from './renamed.ts';

const FLOORS = ['grass', 'swamp', 'sand', 'snow', 'stone', 'wood', 'city', 'lava', 'sea', 'deep'] as const;
const TRAITS = ['high', 'slow', 'water', 'chasm', 'trees', 'clutter', 'hall', 'bridge', 'pillars'] as const;
const LIGHTS = ['dim', 'dark'] as const;

const MapSchema = z.strictObject({
  /** What most of the ground is made of. */
  theme: z.enum(FLOORS),
  /** Left out where the place is brightly lit. */
  light: z.enum(LIGHTS).optional(),
  /** Only where the fight itself is in the water: not on a deck above it, nor in a dry cabin on the sea floor. */
  underwater: z.literal(true).optional(),
  /** Only where a monster whose stat block has a lair is met at home, not where it came to fight. */
  lair: z.literal(true).optional(),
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
  /** Fought under water, by the rules for it. Not in the seed either. */
  underwater?: true;
  /** Fought in the lair of the monsters that have one. Not in the seed either. */
  lair?: true;
  zones: Array<{ floor: Floor; traits: Trait[] }>;
}

const isFloor = (word: Floor | Trait): word is Floor => (FLOORS as readonly string[]).includes(word);

let maps: z.infer<typeof EncounterMapsSchema> | undefined;

/** Every map written by hand, as in data/maps.json. */
export function encounterMaps(): z.infer<typeof EncounterMapsSchema> {
  maps ??= EncounterMapsSchema.parse(JSON.parse(readFileSync(new URL('../data/maps.json', import.meta.url), 'utf8')));
  return maps;
}

/** Every map on this kind of ground: for a fight that belongs to no scenario. */
export const encounterMapsOn = (theme: Floor): EncounterMap[] =>
  Object.entries(encounterMaps()).flatMap(([scenario, maps]) => Object.entries(maps).flatMap(([id, map]) => (map.theme === theme ? [drawn(map, `${formerScenarioId(scenario)}/${id}`)] : [])));

/** What the battle map of an encounter is made of. It has no words in it, so it is the same in every language. */
export function encounterMap(scenario: Scenario, encounterId: string): EncounterMap | undefined {
  const map = encounterMaps()[scenario.id]?.[encounterId];
  const place = scenario.encounters.find((encounter) => encounter.id === encounterId)?.location;
  return map && drawn(map, `${formerScenarioId(scenario.id)}/${place}`);
}

/** `place` starts with the scenario's former id: the seed decides where things lie, and these maps were checked by eye under it. */
function drawn(map: z.infer<typeof MapSchema>, place: string): EncounterMap {
  return {
    seed: `${place} ${map.theme} ${map.zones.map((words) => words.join(' ')).join('|')}`,
    theme: map.theme,
    ...(map.light && { light: map.light }),
    ...(map.underwater && { underwater: map.underwater }),
    ...(map.lair && { lair: map.lair }),
    zones: map.zones.map((words) => ({ floor: words.find(isFloor) ?? map.theme, traits: words.filter((word): word is Trait => !isFloor(word)) })),
  };
}
