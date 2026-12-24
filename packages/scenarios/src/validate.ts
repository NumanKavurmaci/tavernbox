import { findEquipment, findMagicItem, findMonster, findSrd } from '@dnd/srd-data';
import type { Reward, Scenario } from './schema.ts';

export interface ScenarioIssue {
  /** Where in the scenario the problem is, such as "encounters.ambush.creatures[0]". */
  path: string;
  message: string;
}

function duplicates(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  const twice = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) twice.add(id);
    seen.add(id);
  }
  return [...twice];
}

/**
 * Checks what the schema cannot: that every reference inside the scenario
 * leads somewhere, that SRD indexes exist, and that the map hangs together.
 * An empty list means the scenario is ready to load.
 */
export function validateScenario(scenario: Scenario): ScenarioIssue[] {
  const issues: ScenarioIssue[] = [];
  const issue = (path: string, message: string) => issues.push({ path, message });

  const lists = {
    factions: scenario.factions,
    npcs: scenario.npcs,
    regions: scenario.regions,
    locations: scenario.locations,
    clues: scenario.clues,
    encounters: scenario.encounters,
    clocks: scenario.clocks,
    flags: scenario.flags,
    draws: scenario.draws,
    rewards: scenario.rewards,
    endings: scenario.endings,
  };
  for (const [name, entries] of Object.entries(lists)) {
    for (const id of duplicates(entries.map((entry) => entry.id))) issue(name, `"${id}" is used more than once`);
  }

  const locations = new Set(scenario.locations.map((location) => location.id));
  const npcs = new Set(scenario.npcs.map((npc) => npc.id));
  const factions = new Set(scenario.factions.map((faction) => faction.id));
  const flags = new Set(scenario.flags.map((flag) => flag.id));

  const again = scenario.encounters.filter((encounter) => encounter.again).length;
  for (const flag of scenario.flags) {
    if (flag.wins && flag.wins > again) issue(`flags.${flag.id}.wins`, `only ${again} encounters are marked "again"`);
  }

  if (scenario.levels.min > scenario.levels.max) issue('levels', 'min is above max');
  if (!locations.has(scenario.start.location)) {
    issue('start.location', `"${scenario.start.location}" is not a location`);
  }

  for (const npc of scenario.npcs) {
    const path = `npcs.${npc.id}`;
    if (npc.faction && !factions.has(npc.faction)) issue(`${path}.faction`, `"${npc.faction}" is not a faction`);
    if (npc.location && !locations.has(npc.location)) issue(`${path}.location`, `"${npc.location}" is not a location`);
    if (npc.statBlock && !findMonster(npc.statBlock)) issue(`${path}.statBlock`, `"${npc.statBlock}" is not an SRD monster`);
  }

  for (const location of scenario.locations) {
    const path = `locations.${location.id}`;
    for (const id of duplicates(location.features.map((feature) => feature.id))) {
      issue(`${path}.features`, `"${id}" is used more than once`);
    }
    for (const exit of location.exits) {
      if (!locations.has(exit.to)) issue(`${path}.exits`, `"${exit.to}" is not a location`);
      if (exit.to === location.id) issue(`${path}.exits`, 'an exit leads back to the same location');
    }
  }

  if (scenario.regions.length > 0) {
    const placed = scenario.regions.flatMap((region) => region.locations);
    for (const id of duplicates(placed)) issue('regions', `"${id}" is in more than one region`);
    for (const id of locations) if (!placed.includes(id)) issue('regions', `"${id}" is in no region`);
  }
  for (const region of scenario.regions) {
    const path = `regions.${region.id}`;
    for (const id of region.locations) if (!locations.has(id)) issue(`${path}.locations`, `"${id}" is not a location`);
    if (region.levels.min > region.levels.max) issue(`${path}.levels`, 'min is above max');
    if (region.levels.min < scenario.levels.min || region.levels.max > scenario.levels.max) issue(`${path}.levels`, "outside the scenario's levels");
  }

  scenario.rests.forEach((rest, index) => {
    if (!locations.has(rest.location)) issue(`rests[${index}].location`, `"${rest.location}" is not a location`);
    if (rest.flag && !flags.has(rest.flag)) issue(`rests[${index}].flag`, `"${rest.flag}" is not a flag`);
  });

  scenario.openWorld?.palettes.forEach((palette, index) => {
    for (const monster of palette.monsters) {
      if (!findMonster(monster)) issue(`openWorld.palettes[${index}]`, `"${monster}" is not an SRD monster`);
    }
  });

  // Every location can be reached from the start.
  const reached = new Set<string>([scenario.start.location]);
  const queue = [scenario.start.location];
  while (queue.length > 0) {
    const current = queue.pop();
    const here = scenario.locations.find((location) => location.id === current);
    for (const exit of here?.exits ?? []) {
      if (!reached.has(exit.to)) {
        reached.add(exit.to);
        queue.push(exit.to);
      }
    }
  }
  for (const location of scenario.locations) {
    if (!reached.has(location.id)) issue(`locations.${location.id}`, 'cannot be reached from the start location');
  }

  for (const clue of scenario.clues) {
    for (const place of clue.foundAt) {
      if (!locations.has(place) && !npcs.has(place)) {
        issue(`clues.${clue.id}.foundAt`, `"${place}" is neither a location nor an NPC`);
      }
    }
  }

  for (const encounter of scenario.encounters) {
    const path = `encounters.${encounter.id}`;
    if (!locations.has(encounter.location)) issue(`${path}.location`, `"${encounter.location}" is not a location`);
    if (encounter.kind === 'combat' && encounter.creatures.length === 0) issue(`${path}.creatures`, 'a combat encounter needs creatures');
    encounter.creatures.forEach((group, index) => {
      if (!findMonster(group.monster)) issue(`${path}.creatures[${index}]`, `"${group.monster}" is not an SRD monster`);
      if (group.zone !== undefined && group.zone >= (encounter.zones?.length ?? 0)) {
        issue(`${path}.creatures[${index}].zone`, `zone ${group.zone} does not exist; the encounter has ${encounter.zones?.length ?? 0} zones`);
      }
      if (group.count.every((count) => count === 0)) issue(`${path}.creatures[${index}].count`, 'never takes part');
      if (group.levels && group.levels.min > group.levels.max) issue(`${path}.creatures[${index}].levels`, 'min is above max');
    });
    for (const { monster } of encounter.reserve ?? []) if (!findMonster(monster)) issue(`${path}.reserve`, `"${monster}" is not an SRD monster`);
    if (!encounter.again && encounter.reserve) issue(`${path}.reserve`, 'a reserve comes only to an encounter that comes "again"');
    if (!encounter.again && encounter.creatures.some(({ team }) => team !== undefined)) issue(`${path}.creatures`, 'teams take turns only in an encounter that comes "again"');
    const { min, max } = encounter.levels ?? scenario.regions.find((region) => region.locations.includes(encounter.location))?.levels ?? scenario.levels;
    for (let level = min; encounter.creatures.length > 0 && level <= max; level++) {
      const meets = encounter.creatures.some(({ levels }) => !levels || (levels.min <= level && level <= levels.max));
      if (!meets) issue(`${path}.creatures`, `nobody to meet at level ${level}`);
    }
  }

  const checkItem = (path: string, item: Reward['items'][number]) => {
    const magic = findMagicItem(item.index);
    if (!findEquipment(item.index) && !magic) {
      const kinds = (findSrd('magic-items', item.index)?.variants as { index: string }[] | undefined)?.map((kind) => kind.index);
      const problem = kinds ? `comes in several kinds; name one of ${kinds.join(', ')}` : 'is neither SRD equipment nor an SRD magic item';
      issue(path, `"${item.index}" ${problem}`);
    }
    if (item.base) {
      const bases = magic?.bases ?? [];
      if (bases.length < 2) issue(`${path}.base`, `"${item.index}" leaves no choice of what it is made from`);
      else if (!bases.includes(item.base)) issue(`${path}.base`, `"${item.index}" cannot be made from "${item.base}"`);
    }
  };

  for (const reward of scenario.rewards) {
    if (reward.region && !scenario.regions.some((region) => region.id === reward.region)) {
      issue(`rewards.${reward.id}.region`, `"${reward.region}" is not a region`);
    }
    for (const flag of reward.follows?.flags ?? []) {
      if (!flags.has(flag)) issue(`rewards.${reward.id}.follows`, `"${flag}" is not a flag`);
    }
    const arrival = reward.follows?.location;
    if (arrival && !locations.has(arrival)) issue(`rewards.${reward.id}.follows`, `"${arrival}" is not a location`);
    if (arrival === scenario.start.location) issue(`rewards.${reward.id}.follows`, `the party starts at "${arrival}", so it never arrives there`);
    reward.items.forEach((item, index) => checkItem(`rewards.${reward.id}.items[${index}]`, item));
    for (const draw of reward.draws) {
      if (!scenario.draws.some(({ id }) => id === draw)) issue(`rewards.${reward.id}.draws`, `"${draw}" is not a draw`);
    }
  }

  for (const draw of scenario.draws) {
    const path = `draws.${draw.id}`;
    draw.from.forEach((item, index) => checkItem(`${path}.from[${index}]`, item));
    for (const index of duplicates(draw.from.map((item) => item.index))) issue(`${path}.from`, `"${index}" is listed more than once`);
    if (Math.max(...draw.count) >= draw.from.length) issue(`${path}.count`, 'takes everything there is, so no two games would differ');
  }

  for (const ending of scenario.endings) {
    for (const flag of ending.sets) {
      if (!flags.has(flag)) issue(`endings.${ending.id}.sets`, `"${flag}" is not a flag`);
    }
  }
  return issues;
}
