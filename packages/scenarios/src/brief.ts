import { formatChallenge, getMonster, type Language } from '@dnd/srd-data';
import { chroniclePlace, type ChronicleEntry } from './chronicle.ts';
import { XP_BUDGET_PER_CHARACTER, creatureCount, creaturesAt, growCreatures, milestoneXp, ofTeam, rateEncounter, teamsOf, type EncounterRating } from './difficulty.ts';
import type { Encounter, Location, Npc, OpenWorld, PartySize, Region, Rest, Reward, Scenario, SkillCheck } from './schema.ts';
import { renderWorldPrimer } from './world.ts';

/**
 * Text for the GM's prompt. The labels are English, like the rest of the
 * prompt; the content is the scenario's own Turkish prose. Everything these
 * functions return is for the GM only: it contains the secrets.
 */

export interface BriefOptions {
  partySize: PartySize;
  /** The party's level; defaults to the lowest level the place is built for. */
  level?: number;
  /** Which of an encounter's teams it is about; the first when left out. */
  team?: number;
  /** How many fights in a row the party has won: an encounter that comes again is as hard as that makes it. The counts as written when left out. */
  wins?: number;
}

export interface PlaceOptions extends BriefOptions {
  /** Where the party is. In a scenario with regions, the notes on the other regions are cut short. */
  locationId?: string;
  /** What the GM has added to the world, when the party may be in one of those places. */
  chronicle?: readonly ChronicleEntry[];
}

export interface ResolvedCreatures {
  /** SRD monster index. */
  monster: string;
  /** Name to use in the story. */
  name: string;
  count: number;
  /** Index into the encounter's zones. */
  zone?: number;
  notes?: string;
}

export interface ResolvedEncounter {
  id: string;
  name: string;
  kind: Encounter['kind'];
  zones: string[];
  creatures: ResolvedCreatures[];
  /** How hard a straight fight would be; left out when there is nothing to fight. */
  rating?: EncounterRating;
}

export class ScenarioLookupError extends Error {}

export function getLocation(scenario: Scenario, locationId: string): Location {
  const location = scenario.locations.find((entry) => entry.id === locationId);
  if (!location) {
    throw new ScenarioLookupError(
      `"${locationId}" is not a location of "${scenario.id}". Known: ${scenario.locations.map((entry) => entry.id).join(', ')}`,
    );
  }
  return location;
}

export function getEncounter(scenario: Scenario, encounterId: string): Encounter {
  const encounter = scenario.encounters.find((entry) => entry.id === encounterId);
  if (!encounter) {
    throw new ScenarioLookupError(
      `"${encounterId}" is not an encounter of "${scenario.id}". Known: ${scenario.encounters.map((entry) => entry.id).join(', ')}`,
    );
  }
  return encounter;
}

export function regionOf(scenario: Scenario, locationId: string | undefined): Region | undefined {
  return scenario.regions.find((region) => locationId !== undefined && region.locations.includes(locationId));
}

/** The levels a place is built for: its region's, or the whole scenario's. */
export function levelsAt(scenario: Scenario, locationId: string): Region['levels'] {
  return (regionOf(scenario, locationId) ?? scenario).levels;
}

/** The levels an encounter is built for: its own, or those of the place. */
export function encounterLevels(scenario: Scenario, encounter: Encounter): Region['levels'] {
  return encounter.levels ?? levelsAt(scenario, encounter.location);
}

const partyLevel = (scenario: Scenario, encounter: Encounter, options: BriefOptions): number =>
  options.level ?? encounterLevels(scenario, encounter).min;

/** The creatures of an encounter for this party: what the server hands to the rules engine. */
export function resolveEncounter(scenario: Scenario, encounterId: string, options: BriefOptions): ResolvedEncounter {
  const encounter = getEncounter(scenario, encounterId);
  const level = partyLevel(scenario, encounter, options);
  const written = ofTeam(creaturesAt(encounter.creatures, level), options.team);
  const groups = encounter.again && options.wins !== undefined ? growCreatures(written, encounter.reserve ?? [], options.partySize, options.wins) : written;
  const creatures: ResolvedCreatures[] = [];
  for (const group of groups) {
    const count = creatureCount(group, options.partySize);
    if (count === 0) continue;
    creatures.push({
      monster: group.monster,
      name: group.name ?? getMonster(group.monster).name,
      count,
      ...(group.zone !== undefined ? { zone: group.zone } : {}),
      ...(group.notes ? { notes: group.notes } : {}),
    });
  }
  return {
    id: encounter.id,
    name: encounter.name,
    kind: encounter.kind,
    zones: [...(encounter.zones ?? [])],
    creatures,
    ...(creatures.length > 0 && XP_BUDGET_PER_CHARACTER[level]
      ? { rating: rateEncounter(groups, options.partySize, level) }
      : {}),
  };
}

/**
 * The team that comes out the next time an encounter is started: the one after
 * `last`, so that every team is met before one returns. A first visit starts
 * anywhere in the round. Undefined for an encounter without teams.
 */
export function nextTeam(scenario: Scenario, encounterId: string, options: BriefOptions, last: number | undefined, random: () => number): number | undefined {
  const encounter = getEncounter(scenario, encounterId);
  const teams = teamsOf(creaturesAt(encounter.creatures, partyLevel(scenario, encounter, options)));
  if (teams.length === 0) return undefined;
  const turn = last === undefined ? Math.floor(random() * teams.length) : teams.indexOf(last) + 1;
  return teams[turn % teams.length];
}

const bullet = (lines: readonly string[]): string => lines.map((line) => `- ${line}`).join('\n');

/** The name of a location or an NPC, whichever the id belongs to. */
function placeName(scenario: Scenario, id: string): string {
  return scenario.locations.find((entry) => entry.id === id)?.name ?? scenario.npcs.find((entry) => entry.id === id)?.name ?? id;
}

function renderCheck(check: SkillCheck): string {
  const skills = [check.skill, ...(check.alternatives ?? [])].join(' or ');
  return `${check.purpose}: ${skills} DC ${check.dc}. Success: ${check.onSuccess} Failure: ${check.onFailure}`;
}

function renderNpc(npc: Npc, scenario: Scenario): string {
  const faction = scenario.factions.find((entry) => entry.id === npc.faction);
  const lines = [
    `${npc.name} (${npc.id}): ${npc.role}${faction ? ` Faction: ${faction.name}.` : ''}`,
    `  Looks: ${npc.appearance}`,
    `  Voice: ${npc.voice} Sounds like: ${npc.line}`,
    `  Wants: ${npc.wants}`,
  ];
  if (npc.fears) lines.push(`  Fears: ${npc.fears}`);
  if (npc.secret) lines.push(`  Secret: ${npc.secret}`);
  for (const fact of npc.knows) lines.push(`  Knows: ${fact}`);
  if (npc.statBlock) {
    const monster = getMonster(npc.statBlock);
    lines.push(`  Stat block if needed: ${monster.name} (${monster.index}, CR ${formatChallenge(monster.challengeRating)})`);
  }
  return lines.join('\n');
}

const RATING_ADVICE: Record<EncounterRating['difficulty'], string> = {
  low: 'low difficulty',
  moderate: 'moderate difficulty',
  high: 'high difficulty, could kill a character',
  over: 'beyond a High encounter for this party: a straight fight is likely lethal, so keep the other ways open',
};

function renderEncounter(scenario: Scenario, encounter: Encounter, options: BriefOptions): string {
  const level = partyLevel(scenario, encounter, options);
  const resolved = resolveEncounter(scenario, encounter.id, options);
  const lines = [`${encounter.name} (${encounter.id}, ${encounter.kind})`, `  Trigger: ${encounter.trigger}`, `  Situation: ${encounter.situation}`];
  if (resolved.zones.length > 0) lines.push(`  Zones: ${resolved.zones.map((zone, index) => `${index}: ${zone}`).join('; ')}`);
  if (encounter.again) lines.push('  Who comes and how many: the game decides, another team each time and harder after every win. Nobody knows before start_encounter has answered, so name no enemy until then.');
  for (const group of encounter.again ? [] : resolved.creatures) {
    const monster = getMonster(group.monster);
    const where = group.zone !== undefined ? `, starts in zone ${group.zone}` : '';
    lines.push(
      `  Creatures: ${group.count} x ${group.name} [${monster.index}, CR ${formatChallenge(monster.challengeRating)}]${where}${group.notes ? `. ${group.notes}` : ''}`,
    );
  }
  if (encounter.levels) lines.push(`  Built for levels ${encounter.levels.min}-${encounter.levels.max}.`);
  if (resolved.rating && !encounter.again) {
    lines.push(`  As a fight for ${options.partySize} at level ${level}: ${resolved.rating.xp} XP, ${RATING_ADVICE[resolved.rating.difficulty]}.`);
  }
  if (encounter.tactics) lines.push(`  Tactics: ${encounter.tactics}`);
  for (const way of encounter.otherWays) lines.push(`  Another way: ${way}`);
  for (const check of encounter.checks) lines.push(`  Check: ${renderCheck(check)}`);
  if (encounter.aftermath) lines.push(`  Afterwards: ${encounter.aftermath}`);
  return lines.join('\n');
}

/**
 * How to call for rolls when several characters share the table, for any game
 * with or without a scenario. Four characters who each roll for the same thing
 * almost never fail. Empty for a lone character.
 */
export function partyRollAdvice(partySize: PartySize): string[] {
  if (partySize === 1) return [];
  const advice = [
    'One attempt is one roll. The character who acts rolls; a companion who helps gives Advantage and does not roll as well.',
    'When the whole party does the same thing together, such as sneaking or climbing, everyone rolls and it works if at least half succeed.',
    'A failed roll changes the situation. Another character cannot roll again for the same thing in the same way.',
  ];
  if (partySize >= 3) advice.push('Put two things at stake at once when the scene allows it, so the party has to divide its attention.');
  return advice;
}

/** The roll advice, plus what the scenario's own creature counts and clocks need. */
function partySizeAdvice(partySize: PartySize): string[] {
  return [
    `The creature counts below are already set for ${partySize} player${partySize === 1 ? '' : 's'}: do not add or remove creatures because of the party's size.`,
    ...partyRollAdvice(partySize),
    ...(partySize > 1 ? ['A clock advances once for the party, not once per character.'] : []),
  ];
}

function renderRegions(scenario: Scenario, here: Region | undefined): string {
  const lines = scenario.regions.map((region) => {
    const places = region.locations.map((id) => `${getLocation(scenario, id).name} (${id})`).join(', ');
    return `${region.name} (${region.id}), levels ${region.levels.min}-${region.levels.max}${region === here ? ', THE PARTY IS HERE' : ''}. ${region.situation} Places: ${places}.`;
  });
  return `Regions. The party goes where it likes, in any order, and may leave one half done. The levels say what its fights are built for: let the players see signs of a danger above their level before they walk into it. More notes on a region come when the party gets there:\n${bullet(lines)}`;
}

const restTerms = (rest: Rest): string =>
  `${rest.kind === 'long' ? 'Short Rest and Long Rest' : 'Short Rest only'}${rest.flag ? `, once ${rest.flag} is recorded` : ''}`;

function renderRests(scenario: Scenario): string {
  const lines = scenario.rests.map((rest) => `${getLocation(scenario, rest.location).name} (${rest.location}): ${restTerms(rest)}`);
  return `Resting. The party finishes a rest in these places and nowhere else, not in a place you make either; say so before the players settle down:\n${bullet(lines)}`;
}

function renderOpenWorld(world: OpenWorld, level: number): string {
  const xp = milestoneXp(level);
  const near = world.palettes.filter((palette) => palette.levels.min <= level && level <= palette.levels.max);
  return [
    `Open world. The places in these notes are only the beginning: make the rest of the world during play, in answer to what the players do.\n${world.premise}`,
    `How to make it:\n${bullet(world.principles)}`,
    `Settle these before the party arrives somewhere new. The examples show the kind of answer wanted; make your own from what this party did:\n${bullet(
      world.steps.map((step) => `${step.question} For example: ${step.examples.join(' / ')}`),
    )}`,
    `Creatures that suit this party's level, by SRD index. Give them a want before you give them a fight:\n${bullet(
      near.map((palette) => `${palette.name}: ${palette.monsters.join(', ')}`),
    )}`,
    `Experience for goals reached in places you made, per character at level ${level}: ${xp.minor} for a step forward, ${xp.major} for settling a place's trouble, ${xp.great} for changing the course of the story. award_xp divides its total among the living characters, so multiply first.`,
  ].join('\n\n');
}

const itemName = (item: Reward['items'][number]): string => `${item.count} x ${item.index}${item.base ? ` (${item.base})` : ''}`;

/**
 * The whole situation at a glance: the truth, the sides, the people, the map,
 * the clocks and the ways it can end. Meant to stay in the GM's prompt. In a
 * scenario with regions it changes only when the party enters another region.
 */
export function renderOverview(scenario: Scenario, options: PlaceOptions): string {
  const here = regionOf(scenario, options.locationId);
  // Without regions, or without a place, everything is near. In a place the GM made, no region is.
  const everything = scenario.regions.length === 0 || options.locationId === undefined;
  const near = (locationId: string | undefined): boolean => everything || locationId === undefined || (here?.locations.includes(locationId) ?? false);
  const nearNpcs = scenario.npcs.filter((npc) => near(npc.location));
  const farNpcs = scenario.npcs.filter((npc) => !near(npc.location));

  const parts: string[] = [
    `SCENARIO: ${scenario.title} (${scenario.id}), levels ${scenario.levels.min}-${scenario.levels.max}, about ${scenario.estimatedMinutes} minutes, ${options.partySize} player${options.partySize === 1 ? '' : 's'}.`,
    `What is really going on (never tell the players outright; let them find out):\n${scenario.premise}`,
  ];
  if (scenario.guidance.length > 0) parts.push(`How to run it:\n${bullet(scenario.guidance)}`);
  parts.push(`Party of ${options.partySize}:\n${bullet(partySizeAdvice(options.partySize))}`);
  if (near(scenario.start.location)) {
    parts.push(`Opening scene, at ${getLocation(scenario, scenario.start.location).name}:\n${scenario.start.opening}`);
    parts.push(`Reasons the characters are here (pick or adapt one for each):\n${bullet(scenario.start.hooks)}`);
  }
  if (scenario.regions.length > 0) parts.push(renderRegions(scenario, here));
  if (scenario.rests.length > 0) parts.push(renderRests(scenario));
  if (scenario.openWorld) parts.push(renderOpenWorld(scenario.openWorld, options.level ?? scenario.levels.min));
  if (scenario.factions.length > 0) {
    parts.push(
      `Sides:\n${bullet(
        scenario.factions.map(
          (faction) => `${faction.name} (${faction.id}). Goal: ${faction.goal} Methods: ${faction.methods}${faction.leverage ? ` Leverage: ${faction.leverage}` : ''}`,
        ),
      )}`,
    );
  }
  const whereIs = (npc: Npc): string => (npc.location ? ` At ${getLocation(scenario, npc.location).name}.` : '');
  if (nearNpcs.length > 0) {
    parts.push(
      `People:\n${bullet(
        nearNpcs.map((npc) => `${npc.name} (${npc.id}): ${npc.role}${whereIs(npc)} Wants: ${npc.wants}${npc.secret ? ` Secret: ${npc.secret}` : ''}`),
      )}`,
    );
  }
  if (farNpcs.length > 0) parts.push(`People elsewhere:\n${bullet(farNpcs.map((npc) => `${npc.name} (${npc.id}): ${npc.role}${whereIs(npc)}`))}`);
  const places = scenario.locations.filter((location) => near(location.id));
  if (places.length > 0) {
    parts.push(
      `Places:\n${bullet(
        places.map((location) => {
          const exits = location.exits.map((exit) => exit.to).join(', ');
          return `${location.name} (${location.id})${exits ? `, leads to: ${exits}` : ''}`;
        }),
      )}`,
    );
  }
  const clues = scenario.clues.filter((clue) =>
    clue.foundAt.some((id) => places.some((location) => location.id === id) || nearNpcs.some((npc) => npc.id === id)),
  );
  if (clues.length > 0) {
    parts.push(
      `Clues (each can turn up in several places; if the players look somewhere sensible, let them find one):\n${bullet(
        clues.map((clue) => `${clue.id}: ${clue.text} Points to: ${clue.pointsTo} Found at: ${clue.foundAt.map((place) => placeName(scenario, place)).join(', ')}.`),
      )}`,
    );
  }
  if (scenario.draws.length > 0) {
    parts.push(
      `Magic items of this game. Elsewhere in these notes they are called by what they are to the story; use these and no others, and build scenes on what they can do:\n${bullet(
        scenario.draws.map((draw) => `${draw.name} (${draw.id}):\n${draw.from.map((item) => `  - ${itemName(item)}. ${item.note}`).join('\n')}`),
      )}`,
    );
  }
  for (const clock of scenario.clocks) {
    parts.push(
      `Clock "${clock.name}" (${clock.id}). Advances when: ${clock.advancesWhen}\n${clock.steps.map((step, index) => `  ${index + 1}. ${step}`).join('\n')}`,
    );
  }
  if (scenario.flags.length > 0) {
    parts.push(`Facts to record when they become true:\n${bullet(scenario.flags.map((flag) => `${flag.id}: ${flag.description}${flag.wins ? ' [by itself: the game counts the fights that were won]' : ''}`))}`);
  }
  const rewards = scenario.rewards.filter((reward) => everything || !reward.region || reward.region === here?.id);
  if (rewards.length > 0) {
    parts.push(
      `Rewards (the game gives one marked "by itself" when that flag is recorded or the party arrives there; if it is earned another way, grant it):\n${bullet(
        rewards.map((reward) => {
          const gains = [
            reward.xp ? `${reward.xp} XP each` : '',
            reward.gp ? `${reward.gp} GP` : '',
            ...reward.items.map(itemName),
          ].filter(Boolean);
          const { flags = [], location } = reward.follows ?? {};
          const causes = [...flags, ...(location ? [`arriving at ${location}`] : [])];
          return `${reward.id}. ${reward.when}: ${reward.description}${gains.length > 0 ? ` (${gains.join(', ')})` : ''}${causes.length > 0 ? ` [by itself: ${causes.join(' or ')}]` : ''}`;
        }),
      )}`,
    );
  }
  parts.push(
    `Ways it can end (none is the right one; the players decide):\n${bullet(
      scenario.endings.map(
        (ending) => `${ending.title} (${ending.id}). When: ${ending.when} Outcome: ${ending.outcome}${ending.followUp ? ` Next: ${ending.followUp}` : ''}`,
      ),
    )}`,
  );
  return parts.join('\n\n');
}

/** Everything about one place: what is there, who is there, and what can happen. */
export function renderLocation(scenario: Scenario, locationId: string, options: BriefOptions): string {
  const location = getLocation(scenario, locationId);
  const parts: string[] = [`CURRENT PLACE: ${location.name} (${location.id})\n${location.description}`];
  if (location.gmNotes) parts.push(`GM notes: ${location.gmNotes}`);
  if (scenario.rests.length > 0) {
    const rests = scenario.rests.filter((rest) => rest.location === location.id);
    parts.push(`Rest here: ${rests.map(restTerms).join('; ') || 'none, neither short nor long'}.`);
  }
  if (location.features.length > 0) {
    parts.push(
      `Things here:\n${bullet(
        location.features.map((feature) => {
          const hidden = feature.hidden ? ` Hidden: ${feature.hidden}` : '';
          const check = feature.check ? ` Check: ${renderCheck(feature.check)}` : '';
          return `${feature.name}: ${feature.description}${hidden}${check}`;
        }),
      )}`,
    );
  }
  if (location.exits.length > 0) {
    parts.push(
      `Ways out:\n${bullet(
        location.exits.map((exit) => {
          const obstacle = exit.obstacle ? ` Obstacle: ${exit.obstacle}` : '';
          return `To ${getLocation(scenario, exit.to).name} (${exit.to}): ${exit.description}${obstacle}`;
        }),
      )}`,
    );
  }
  const people = scenario.npcs.filter((npc) => npc.location === location.id);
  if (people.length > 0) parts.push(`People who start here:\n${people.map((npc) => renderNpc(npc, scenario)).join('\n')}`);
  const clues = scenario.clues.filter(
    (clue) => clue.foundAt.includes(location.id) || people.some((npc) => clue.foundAt.includes(npc.id)),
  );
  if (clues.length > 0) parts.push(`Clues that can turn up here:\n${bullet(clues.map((clue) => `${clue.id}: ${clue.text} Points to: ${clue.pointsTo}`))}`);
  const encounters = scenario.encounters.filter((encounter) => encounter.location === location.id);
  if (encounters.length > 0) {
    parts.push(`What can happen here:\n${encounters.map((encounter) => renderEncounter(scenario, encounter, options)).join('\n')}`);
  }
  return parts.join('\n\n');
}

/** The overview, followed by the place the party is in when one is given. */
export function renderGmBrief(scenario: Scenario, options: PlaceOptions): string {
  const { locationId, chronicle = [] } = options;
  const overview = renderOverview(scenario, options);
  if (locationId === undefined) return overview;
  const made = chroniclePlace(chronicle, locationId);
  const place = made
    ? `CURRENT PLACE: ${made.name} (${made.id}). You made this place during play; what you recorded about it comes with each turn.`
    : renderLocation(scenario, locationId, options);
  return `${overview}\n\n${place}`;
}

/** All the GM reads about a scenario: the shared world, unless the scenario brings its own setting, and the brief. */
export function renderGmNotes(scenario: Scenario, options: PlaceOptions & { language?: Language }): string {
  const brief = renderGmBrief(scenario, options);
  return scenario.standalone ? brief : `${renderWorldPrimer({ secrets: true, language: options.language })}\n\n${brief}`;
}
