import { SKILLS } from '@dnd/srd-data';
import { z } from 'zod';
import { text } from './translate.ts';

/**
 * The shape of a scenario file. A scenario describes a situation, not a
 * script: who wants what, where things are, and what happens if nobody acts.
 * The GM decides how scenes play out; the players decide how it ends.
 *
 * Prose is Turkish with D&D terms left in English; translate.ts adds the other
 * languages. Declare a field as `text` when it is prose. Keys, ids and SRD indexes
 * are English. Every id is a lower-case slug that is unique within its list.
 */

const id = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'must be a lower-case slug such as "old-mill"');
const levels = z.strictObject({ min: z.int().min(1).max(20), max: z.int().min(1).max(20) });
/** A value for each party size: [1 player, 2 players, 3 players, 4 players]. */
const perPartySize = z.tuple([z.int().min(0), z.int().min(0), z.int().min(0), z.int().min(0)]);

export const SkillCheckSchema = z.strictObject({
  /** What the characters are trying to do. */
  purpose: text,
  skill: z.enum(SKILLS),
  /** Other skills that fit as well; the GM picks the one that matches the approach. */
  alternatives: z.array(z.enum(SKILLS)).optional(),
  dc: z.int().min(5).max(30),
  onSuccess: text,
  /** A failure moves the story on at a cost; it never just stops it. */
  onFailure: text,
});

export const FactionSchema = z.strictObject({
  id,
  name: text,
  /** What the faction wants, in one or two sentences. */
  goal: text,
  /** How it goes about getting it. */
  methods: text,
  /** What it would accept, give up or trade. */
  leverage: text.optional(),
});

export const NpcSchema = z.strictObject({
  id,
  name: text,
  /** One line: who this is to the players. */
  role: text,
  /** Only what anyone sees by looking: the map's card shows it to players. What is hidden goes to `secret` or `knows`. */
  appearance: text,
  /** How the NPC talks, so the GM can give it a voice. */
  voice: text,
  /** One line in that voice. It shows the GM the rhythm; it gives nothing away and is not a script. */
  line: text,
  wants: text,
  fears: text.optional(),
  /** GM only. */
  secret: text.optional(),
  /** Things the NPC can tell the party when asked the right way. */
  knows: z.array(text).default([]),
  faction: id.optional(),
  /** Where the NPC is when the scenario starts. */
  location: id.optional(),
  /** SRD monster index to use if a fight or a contest breaks out. */
  statBlock: id.optional(),
});

export const ExitSchema = z.strictObject({
  to: id,
  /** How the way looks from here. */
  description: text,
  /** What stands in the way, if anything. */
  obstacle: text.optional(),
});

export const FeatureSchema = z.strictObject({
  id,
  name: text,
  /** What the characters notice. */
  description: text,
  /** What looking closer reveals. GM only until the characters find it. */
  hidden: text.optional(),
  check: SkillCheckSchema.optional(),
});

/**
 * What kind of place a location looks like. The UI maps each tag to one background image, so the
 * list is closed: add a tag here before using it in a scenario.
 */
export const SCENE_TAGS = [
  'coastal-village',
  'lighthouse',
  'cliff-path',
  'sea-cave',
  'shipwreck',
  'open-sea',
  'underwater',
  'sunken-ruin',
  'village-square',
  'watermill',
  'forest-edge',
  'forest-glade',
  'fey-court',
  'swamp-hut',
  'mountain-gate',
  'mountain-pass',
  'mountain-inn',
  'ice-cave',
  'ruined-tower',
  'forge-hall',
  'tunnel',
  'vault',
  'lava-cavern',
  'dwarf-hall',
  'city-square',
  'mansion',
  'cellar',
  'crypt',
  'archive',
  'storm-coast',
  'sky-castle',
  'drowned-city',
  'abyss',
  'dragon-lair',
  'giant-throne',
  'hell',
  'heaven-gate',
  'astral-void',
  'elemental-plane',
  'dead-city',
  'battlefield',
] as const;
export type SceneTag = (typeof SCENE_TAGS)[number];

export const LocationSchema = z.strictObject({
  id,
  name: text,
  /** Background image tag for the UI. Says nothing about the plot. */
  scene: z.enum(SCENE_TAGS),
  /** What the characters see, hear and smell on arrival. Safe to paraphrase to players. */
  description: text,
  /** GM only: what is really going on here. */
  gmNotes: text.optional(),
  features: z.array(FeatureSchema).default([]),
  exits: z.array(ExitSchema).default([]),
});

export const ClueSchema = z.strictObject({
  id,
  /** What the characters learn. */
  text: text,
  /** The conclusion the clue points to. GM only. */
  pointsTo: text,
  /** Locations and NPCs where the clue can turn up. Give more than one where it matters. */
  foundAt: z.array(id).min(1),
});

export const CreatureGroupSchema = z.strictObject({
  /** SRD monster index. */
  monster: id,
  /** The party levels that meet this group; every level when left out. Lets one encounter suit any party. */
  levels: levels.optional(),
  /** The team it belongs to, in an encounter that comes `again`: the game sends one team at a time, in turn. A group without one is there every time. */
  team: z.int().min(1).optional(),
  /** In-story name for these creatures, when it differs from the stat block. */
  name: text.optional(),
  /** How many take part, by party size. */
  count: perPartySize,
  /** Index into the encounter's zones where the group starts. */
  zone: z.int().min(0).optional(),
  notes: text.optional(),
});

export const ENCOUNTER_KINDS = ['combat', 'social', 'hazard', 'exploration'] as const;

export const EncounterSchema = z.strictObject({
  id,
  name: text,
  kind: z.enum(ENCOUNTER_KINDS),
  location: id,
  /** The levels it is built for, when they differ from its region's, such as a finale back where the story began. */
  levels: levels.optional(),
  /** What sets it off. */
  trigger: text,
  /** Stands ready again after it was won, as in an arena, and grows harder with every win in a row. */
  again: z.boolean().optional(),
  /** Light creatures, lightest first, that come along when the next win would otherwise bring nothing harder. */
  reserve: z.array(z.strictObject({ monster: id, zone: z.int().min(0).optional() })).optional(),
  /** Lines for the players, shown word for word when the fight starts and when it was won or lost. One of each is enough; more take turns. */
  told: z.strictObject({ start: z.array(text).min(1), won: z.array(text).min(1), lost: z.array(text).min(1) }).optional(),
  /** What is at stake and what the other side wants. */
  situation: text,
  /** Named areas of the scene, for the engine's zone-based combat. */
  zones: z.array(text).optional(),
  creatures: z.array(CreatureGroupSchema).default([]),
  /** How the creatures fight and when they give up. */
  tactics: text.optional(),
  /** Ways through that are not a fight. */
  otherWays: z.array(text).default([]),
  checks: z.array(SkillCheckSchema).default([]),
  /** What changes afterwards, whichever way it went. */
  aftermath: text.optional(),
});

export const ClockSchema = z.strictObject({
  id,
  name: text,
  /** What makes the clock advance one step. */
  advancesWhen: text,
  /** What happens at each step, in order. The last one is the clock running out. */
  steps: z.array(text).min(2).max(8),
});

export const FlagSchema = z.strictObject({
  id,
  /** The fact to record when it becomes true, so later scenes and scenarios can build on it. */
  description: text,
  /** Recorded by the game alone, once the party has won this many different encounters of those marked `again`. */
  wins: z.int().min(1).optional(),
});

/**
 * SRD equipment or a magic item by index. `base` is the plain weapon or armor a
 * magic item such as `weapon-1` is made from; without it the item is of the
 * kind that the character who takes it already uses.
 */
const ItemSchema = z.strictObject({ index: id, count: z.int().min(1).default(1), base: id.optional() });

/**
 * A part of the story that holds other items in every game. The game settles
 * which when the scenario starts (draws.ts), and the GM never sees the rest.
 */
export const DrawSchema = z.strictObject({
  id,
  /** What the items are in the story, such as "what lies in the display case". */
  name: text,
  /** How many of them turn up. */
  count: perPartySize,
  /** The items it can hold. `note` says what this one means here: whose it was, what it changes, which way through it opens. */
  from: z.array(ItemSchema.extend({ note: text })).min(2),
});

export const RewardSchema = z.strictObject({
  id,
  when: text,
  /**
   * What gives the reward by itself: any of these flags being recorded, or the
   * party arriving at this location. Written only where that is all `when`
   * asks for; every other reward is the GM's to give.
   */
  follows: z
    .strictObject({ flags: z.array(id).min(1).optional(), location: id.optional() })
    .refine(({ flags, location }) => flags !== undefined || location !== undefined, 'names neither a flag nor a location')
    .optional(),
  description: text,
  /** Experience Points for each character. */
  xp: z.int().min(0).optional(),
  gp: z.int().min(0).optional(),
  /** The region this belongs to; the GM sees it only while the party is there. */
  region: id.optional(),
  items: z.array(ItemSchema).default([]),
  /** Draws whose items belong to it as well. A draw no reward names is the GM's to hand out. */
  draws: z.array(id).default([]),
});

export const EndingSchema = z.strictObject({
  id,
  title: text,
  /** What the party did to end up here. */
  when: text,
  outcome: text,
  /** Flags this ending sets. */
  sets: z.array(id).default([]),
  /** Where the story could go next. */
  followUp: text.optional(),
});

/**
 * A part of a long scenario with a situation of its own. The party visits
 * regions in any order. The GM's notes carry the details of the region the
 * party is in and only the situation of the others.
 */
export const RegionSchema = z.strictObject({
  id,
  name: text,
  /** The levels its fights are built for. A guide for the GM, not a gate for the players. */
  levels,
  /** GM only: what is going on here, and what becomes of it while the party is elsewhere. */
  situation: text,
  /** Every location belongs to exactly one region. */
  locations: z.array(id).min(1),
});

export const REST_KINDS = ['short', 'long'] as const;

/** A place that lets the party rest, in a scenario where the rest of the map does not. */
export const RestSchema = z.strictObject({
  location: id,
  /** A place for a Long Rest is good for a Short Rest as well. */
  kind: z.enum(REST_KINDS),
  /** The flag that makes the place safe; safe from the start when left out. */
  flag: id.optional(),
});

/**
 * How the GM makes new parts of the world during play. A scenario with this
 * is an open world: its own places are where the story starts, not all there is.
 */
export const OpenWorldSchema = z.strictObject({
  /** Why new places appear in this story, and how they answer what the players did. */
  premise: text,
  principles: z.array(text).min(1),
  /** Questions to answer when making a place, with a few answers to start from. */
  steps: z.array(z.strictObject({ question: text, examples: z.array(text).min(2) })).min(1),
  /** Creatures that fit a kind of place, by SRD monster index. */
  palettes: z.array(z.strictObject({ name: text, levels, monsters: z.array(id).min(2) })).min(1),
});

/**
 * What kind of evening a scenario offers. Players see and filter by these, so
 * none may give away what the teaser does not. The list is closed: the UI
 * names each one in every language. Add one there before using it.
 */
export const SCENARIO_KINDS = [
  'combat',
  'action',
  'adventure',
  'mystery',
  'horror',
  'survival',
  'family',
  'intrigue',
  'exploration',
  'comedy',
  'drama',
  'open-world',
  'beginner',
] as const;
export type ScenarioKind = (typeof SCENARIO_KINDS)[number];

export const ScenarioSchema = z.strictObject({
  id,
  title: text,
  /** Spoiler-free pitch shown to players when they pick a scenario. */
  teaser: text,
  levels,
  estimatedMinutes: z.int().min(15),
  /** What it is most of all comes first. */
  kinds: z.array(z.enum(SCENARIO_KINDS)).max(4).default([]),
  tags: z.array(text).default([]),
  /** True when the story brings its own setting: the GM's notes then leave the shared world out. */
  standalone: z.boolean().default(false),
  /** GM only: what is really going on, in a paragraph. */
  premise: text,
  /** How to run it: tone, pacing, what to emphasise. */
  guidance: z.array(text).default([]),
  start: z.strictObject({
    location: id,
    /** The opening scene, written to be narrated more or less as is. */
    opening: text,
    /** Why the characters are here; the GM picks or adapts one per character. */
    hooks: z.array(text).min(1),
  }),
  regions: z.array(RegionSchema).default([]),
  openWorld: OpenWorldSchema.optional(),
  /** When any are named, the party rests in these places and nowhere else. */
  rests: z.array(RestSchema).default([]),
  factions: z.array(FactionSchema).default([]),
  npcs: z.array(NpcSchema).default([]),
  locations: z.array(LocationSchema).min(1),
  clues: z.array(ClueSchema).default([]),
  encounters: z.array(EncounterSchema).default([]),
  clocks: z.array(ClockSchema).default([]),
  flags: z.array(FlagSchema).default([]),
  draws: z.array(DrawSchema).default([]),
  rewards: z.array(RewardSchema).default([]),
  endings: z.array(EndingSchema).min(2),
});

export type SkillCheck = z.infer<typeof SkillCheckSchema>;
export type Faction = z.infer<typeof FactionSchema>;
export type Npc = z.infer<typeof NpcSchema>;
export type Exit = z.infer<typeof ExitSchema>;
export type Feature = z.infer<typeof FeatureSchema>;
export type Location = z.infer<typeof LocationSchema>;
export type Clue = z.infer<typeof ClueSchema>;
export type CreatureGroup = z.infer<typeof CreatureGroupSchema>;
export type EncounterKind = (typeof ENCOUNTER_KINDS)[number];
export type Encounter = z.infer<typeof EncounterSchema>;
export type Clock = z.infer<typeof ClockSchema>;
export type Flag = z.infer<typeof FlagSchema>;
export type Draw = z.infer<typeof DrawSchema>;
export type Reward = z.infer<typeof RewardSchema>;
export type Ending = z.infer<typeof EndingSchema>;
export type Region = z.infer<typeof RegionSchema>;
export type RestKind = (typeof REST_KINDS)[number];
export type Rest = z.infer<typeof RestSchema>;
export type OpenWorld = z.infer<typeof OpenWorldSchema>;
export type Scenario = z.infer<typeof ScenarioSchema>;
/** A scenario as written in a data file, before defaults are filled in. */
export type ScenarioInput = z.input<typeof ScenarioSchema>;

export const PARTY_SIZES = [1, 2, 3, 4] as const;
export type PartySize = (typeof PARTY_SIZES)[number];
