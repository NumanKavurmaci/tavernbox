import {
  GM_HAND,
  DEFAULT_TABLE_RULES,
  ROLL_AIDS,
  RollExchange,
  RuleError,
  applyCombatant,
  handIn,
  PLAYER_ROLLS,
  applyCommand,
  bleedOut,
  adjustFight,
  afflict,
  spanOf,
  strikeArea,
  planCast,
  spellPlan,
  arrive,
  autoTurn,
  beforeInitiative,
  companionBodies,
  companionViews,
  controllerOf,
  followersOf,
  MAX_LEVEL,
  XP_FOR_LEVEL,
  canLevelUp,
  changePreparedSpells,
  changeRestChoices,
  fastCraft,
  sharedRestBenefits,
  characterCheck,
  characterCombatant,
  characterSave,
  characterView,
  createCharacter,
  currentId,
  sheetOf,
  endEncounter,
  equip,
  hitPointMaximum,
  cannotAct,
  hurt,
  lieInWait,
  inspiredOnce,
  classLine,
  classesOf,
  hitDiceOf,
  levelUp,
  levelUpClasses,
  slotRecoveryBudget,
  spellChanges,
  longRest,
  longRestMinutes,
  BETWEEN_LONG_RESTS,
  FIRST_MINUTE,
  SHORT_REST_MINUTES,
  clocked,
  midnightsBetween,
  timeOfDay,
  timePasses,
  turnOfDay,
  type FightAdjustment,
  type LingeringSave,
  type CheckGiven,
  type WentWithout,
  mend,
  CURSES,
  bears,
  liftCurses,
  raiseDead,
  monsterCombatant,
  relieve,
  TOOLS,
  title,
  rollDice,
  shortRest,
  spellRule,
  makeBoard,
  seededRng,
  startEncounter,
  themeOfScene,
  alreadyCast,
  castingMinutes,
  lapsed,
  runningSpell,
  shedForms,
  slotRecoveryOf,
  suggestSlotRecovery,
  SLOT_RECOVERY_MAX_LEVEL,
  type ShortRestChoices,
  withRunning,
  addItems,
  asCarried,
  SPELL_SCROLL,
  heldApart,
  copyScroll,
  copyingScroll,
  scrollOf,
  attune,
  type Ability,
  type Character,
  type InventoryItem,
  type CharacterBuild,
  type CharacterSettings,
  type CharacterView,
  type CombatCommand,
  type CombatEvent,
  type Combatant,
  type DamageType,
  type ConditionId,
  type Content,
  type Decisions,
  type Encounter,
  type FightSetup,
  type ExchangeOutcome,
  type Gloom,
  type MonsterDef,
  type PoisonDef,
  type RestChoice,
  type Rng,
  type RollMode,
  type PlayerRoll,
  type RollAid,
  type RollHelp,
  type RollRequest,
  type SaveConsequence,
  type SheetCheckResult,
  type SheetSaveResult,
  type Side,
  type Skill,
  type TableRules,
  itemIndex,
  itemKey,
  itemRef,
  itemTitle,
  carriedWeight,
  carryingCapacity,
  itemUse,
  passUses,
  settleGear,
  wear,
  partyAtRest,
  rollHelp,
  withComponentUses,
  withUsesOutside,
  withoutFocus,
  LEGENDARY_ACTIONS,
  coins,
  coinsText,
  type ClassId,
} from '@dnd/rules-engine';
import { tableSettings, type ShopKind, type ShopPrices, type ShopView, type AbilityCheckEvent, type CharacterEvent, type CombatView, type DiceRollEvent, type FoeView, type RestOffer, type RollRequestView, type SavingThrowEvent, type ScenarioView, type ShelvedScenarioView, type GameEvent, type GmInboxItem, type GmNote, type GmMonster, type ShownPicture, type GmFoundLine, type GmSearchKind, type GmScenario, type GmState, type TableSettings, type TableSettingsView, type TimeView } from '@dnd/shared';
import {
  ChronicleEntrySchema,
  ScenarioLookupError,
  drawItems,
  findPlace,
  encounterMap,
  loadScenario,
  getEncounter,
  restAt,
  partyBudget,
  partyRollAdvice,
  recordEntry,
  renderChronicle,
  renderGmNotes,
  nextTeam,
  resolveEncounter,
  runAfter,
  withDraws,
  type ChronicleEntry,
  type Drawn,
  type EncounterBudget,
  type EncounterMap,
  type PartySize,
  type RestKind,
  type Scenario,
} from '@dnd/scenarios';
import { allMonsters, allSpells, findEquipment, findMonster, findSrd, loadSrd, srdContent } from '@dnd/srd-data';
import { combatView, lostToParty } from './combat-view.ts';
import { describeCombatEvents, seenEvents } from './describe.ts';
import { EVENTS_KEPT, type EventLog, type StoryBounds } from './event-log.ts';
import { FIND_GEAR_GP, FIND_LIMITS, FIND_OFFERS, FIND_WAITS, FIND_WORTH, NO_FINDS, describeFind, findTier, luckyTier, placeKey, type Find, type Finds } from './finds.ts';
import { journalForGm, journalForPlayers, knowledge, meeting, rebuilt, written, type JournalEntry, type Met } from './journal.ts';
import { PHRASES, installLanguage, type Language, type Phrases } from './phrases.ts';
import type { SavedCharacter } from './party-save.ts';
import { SAMPLE_BUILDS } from './sample-party.ts';
import { endOf, type Shelf, type Shelved } from './shelf.ts';
import { pantry } from './gm/pantry.ts';
import { MAX_SUGGESTIONS } from './gm/suggestions.ts';
import { seedOf } from './fight-maps.ts';
import { NO_SHOPS, SHOPS_KEPT, SHOP_WAITS, briefShop, describeShop, drawCarried, drawSpecial, keptFromSale, paidFor, partyTier, sellerKey, shopView, waresOf, withWare, withoutWare, worthOf, type Shop, type Shops } from './shop.ts';
import type { GameStore } from './store.ts';

/** A request the game refuses. `code` is stable; the message is for the GM and for logs. */
export class GameError extends Error {
  constructor(
    message: string,
    /** `waivable`: a rule that holds the AI back and that a player in the Game Master's seat may set aside (`Game.waiving`). */
    readonly code: 'unknown-character' | 'in-combat' | 'not-in-combat' | 'no-roll' | 'waivable' | 'invalid' = 'invalid',
  ) {
    super(message);
    this.name = 'GameError';
  }
}

/** `gm`: what waits for a player in the Game Master's seat changed. */
export type GameChange = 'party' | 'combat' | 'suggestions' | 'scenario' | 'roll' | 'settings' | 'shop' | 'time' | 'gm' | 'rest';

interface CheckInput {
  characterId: string;
  ability?: Ability;
  skill?: Skill;
  /** The tool the check is made with, by its index or its English name. */
  tool?: string;
  dc: number;
  mode?: RollMode;
  given?: CheckGiven;
  reason?: string;
}

interface SaveInput {
  characterId: string;
  /** The ability and the DC: needed unless a ready poison brings its own. */
  ability?: Ability;
  dc?: number;
  mode?: RollMode;
  against?: ConditionId[];
  /** What a failure does. The rules apply it as soon as the save is rolled. */
  onFail?: SaveConsequence;
  /** The character saw it coming and has a moment before it: a friend may still cast Bless on the save. */
  foreseen?: boolean;
  /** A poison of the rules by name, in place of the ability, the DC and `onFail`. */
  poison?: string;
  reason?: string;
}

/** Where the party is in a scenario and what has happened in it so far. */
export interface ScenarioState {
  id: string;
  locationId: string;
  /** Ids of the scenario's flags that have become true. */
  flags: string[];
  /** Steps taken on each clock, by clock id. */
  clocks: Record<string, number>;
  /** Ids of the rewards already handed out. */
  rewards: string[];
  /** Places, people and promises the GM has added to the world during play. */
  chronicle: ChronicleEntry[];
  /** The items this game drew for the scenario's draws, by draw id. Settled once, when the scenario starts. */
  draws?: Drawn;
  /** What the party has done, in the order it happened. A game saved before it was kept has none: read it with `journal`. */
  journal?: JournalEntry[];
  /** People of the scenario the story has named. A game saved before they were kept has none: the first narration looks back over the recent log. */
  met?: Met[];
  /** Ids of the scenario's clues the party has found. */
  clues?: string[];
}

export interface CombatSetup {
  /** Monsters by SRD index or English name. */
  monsters: Array<{ monster: string; count?: number; zone?: number; name?: string }>;
  /** Zone names, nearest to the party first. Two zones when left out. */
  zones?: string[];
  /** What the scenario says the ground is like. Read off the zone names and the scene when left out. */
  map?: EncounterMap;
  /** Index of the zone the party starts in. */
  partyZone?: number;
  canHide?: boolean;
  /** The light of the place where it is not Bright Light. That of the scenario's map when left out. */
  light?: Gloom;
  /** The fight is under water. What the scenario's map says when left out. */
  underwater?: boolean;
  /** The fight is in the lair of the monsters that have one. What the scenario's map says when left out. */
  lair?: boolean;
  surprised?: Side;
}

/** How far back the log is read for whom the story has named already, in a game saved before that was kept. */
const LOOK_BACK = 200;

export interface CombatReport {
  /** What happened, in Turkish with the rules terms left in English. */
  lines: string[];
  /** Set when the fight ended. */
  over?: { winner: Side | 'none'; xp: number; /** Names of the enemies that were knocked out and lie alive. */ spared?: string[] };
  /** Outside a fight: a spell was cast that the rules engine applies nothing for, and the GM tells what comes of it. */
  story?: true;
}

/** Engine work that stopped for a player, and how it goes on. */
interface OwedRoll {
  exchange: Pick<RollExchange, 'answer'>;
  request: RollRequest;
  actor?: string;
  resume(): void;
  /** The report of the fight the roll belongs to; it fills up as the fight goes on. */
  report?: CombatReport;
  /** A roll that a friend's spell may still help: what was cast on it so far. `again` asks for the roll anew with it. */
  aid?: GivenAid[];
  again(): void;
  /** Outside a fight: gives the roll up, for whoever asked for it. */
  drop?(error: unknown): void;
  /** When it was asked, in milliseconds since 1970. */
  since: number;
  /** Its number: no two questions share one. */
  askId: number;
  /** It is one of several that are asked for at the same time, each of its own player. */
  together?: true;
}

/** Tells one roll of a character from another. */
const rollKey = (request: RollRequest): string => `${request.roll} ${request.characterId}`;

/** A Short Rest that waits for the players' choices. */
interface RestWait {
  offers: RestOffer[];
  chosen: Map<string, Required<ShortRestChoices>>;
  since: number;
  finish(chosen: ReadonlyMap<string, Required<ShortRestChoices>>): void;
  drop(error: unknown): void;
}

/** A spell cast on a roll that waits, and the die it adds. */
interface GivenAid extends RollAid {
  spell: string;
}

export const MAX_MONSTERS = 12;
const MAX_PARTY = 4;
const ENCOUNTER_KEY = 'encounter';
const SUGGESTIONS_KEY = 'suggestions';
/** Where a party's saved state keeps how its table plays. */
export const SETTINGS_KEY = 'settings';
/** Settings changed during a fight: they count once it is over. */
export const PENDING_SETTINGS_KEY = 'settings-pending';
/** `tableSettings` lays the fields out in one order, so the text of two settings tells whether they are the same. */
const sameSettings = (a: TableSettings, b: TableSettings): boolean => JSON.stringify(a) === JSON.stringify(b);
/** The d20s the players roll themselves, by what the table chose. */
const ROLLS_PLAYED: Readonly<Record<TableSettings['playerRolls'], readonly PlayerRoll[]>> = { all: PLAYER_ROLLS, 'saves-and-checks': ['save', 'check'], none: [] };
const SEEDED_KEY = 'seeded';
const SCENARIO_KEY = 'scenario';
const FINDS_KEY = 'finds';
/** The user in the Game Master's seat, at a table where a player is the GM. */
export const GM_SEAT_KEY = 'gm-seat';
/** How many moves of a fight are kept for the Game Master to take back. */
const UNDO_MOST = 10;
const GM_INBOX_KEY = 'gm-inbox';
/** What can wait for a Game Master at once; the oldest gives way. */
const GM_INBOX_MOST = 40;
const SHOPS_KEY = 'shops';
/** The scores each user has rolled for the character they are making, by user id. */
const ABILITY_ROLLS_KEY = 'ability-rolls';
const FOUGHT_KEY = 'fought';
/** The scenario encounters the party won, and the one being fought right now. */
const WON_KEY = 'won';
const FIGHTING_KEY = 'fighting';
/** The encounter started last, kept after the fight: an arena tells its end by it. */
const LAST_FOUGHT_KEY = 'last-fought';
/** The team each encounter with teams sent last, by scenario and encounter. */
const TEAMS_KEY = 'teams';
/** How many encounters that come again the party has won in a row: the next one is that much harder. */
const RUN_KEY = 'run';
/** The scenarios the party left, each as it left it. */
const SHELF_KEY = 'shelved';
/** Which part of the log is the story being played. */
const STORY_KEY = 'story';
/** The minute of the game's clock, and the minute the party's last Long Rest was over. */
const TIME_KEY = 'time';
const RESTED_KEY = 'rested';

/** A span of the game's clock in words: "5 h 30 min". */
const span = (minutes: number): string => [minutes >= 60 ? `${Math.floor(minutes / 60)} h` : '', minutes % 60 > 0 ? `${minutes % 60} min` : ''].filter(Boolean).join(' ') || '0 min';

/** A magic find offers a Spell Scroll once in this many times. */
const SCROLL_FIND_ODDS = 4;
/** The two Spell Scrolls of the equipment list: they name no spell, so nobody carries one. A scroll in a bag is the magic item with its spell. */
const BARE_SCROLLS: readonly string[] = ['spell-scroll-cantrip', 'spell-scroll-level-1'];
/** Whether the rule data, or the engine's own list of usable items, knows this index. */
const knownItem = (index: string): boolean => findEquipment(index) !== undefined || findSrd('magic-items', index) !== undefined || itemUse(index) !== undefined;
/** The kinds of a magic item that is no item itself but a family of them ("Ring of Resistance" for one ring to each damage type). */
const kindsOf = (index: string): string[] => (findEquipment(index) ? [] : ((findSrd('magic-items', index)?.variants as Array<{ index: string }> | undefined) ?? [])).map((kind) => kind.index);

/** The build choices a rest opens again, by the feature the player knows them as. */
const REST_CHOICE_NAMES: Record<RestChoice, string> = {
  landType: 'Circle of the Land',
  fiendishResilience: 'Fiendish Resilience',
  companion: 'Primal Companion',
  weaponMasteries: 'Weapon Mastery',
  energyResistances: 'Boon of Energy Resistance',
  spellMastery: 'Spell Mastery',
};
/** Open after every Long Rest for whoever has them: the screen offers them, the rest's log line leaves them out. */
const QUIET_REST_CHOICES: readonly RestChoice[] = ['weaponMasteries', 'energyResistances', 'spellMastery'];

/** What a rested character may choose again, for the rest's log line. */
const restChoiceLine = (character: Character, say: Phrases): string => {
  const told = (character.restChoices ?? []).filter((field) => !QUIET_REST_CHOICES.includes(field));
  return told.length > 0 ? say.mayChooseAgain(told.map((field) => REST_CHOICE_NAMES[field]).join(say.and)) : '';
};

/** A draw asks for a number from 0 up to 1; the game's dice give it one in so many steps. */
const DRAW_GRAIN = 1_000_000;

/**
 * Whether these words name the thing, and how: by its key, which names one
 * thing alone, by its index, or by what it is called ("Chain Mail").
 */
function saidOf(words: string, thing: { key: string; index: string; name: string }): 'key' | 'index' | 'name' | undefined {
  const said = words.trim().toLowerCase();
  if (said === thing.key) return 'key';
  if (itemIndex(said) === thing.index || itemIndex(said.replace(/\s+/g, '-')) === thing.index) return 'index';
  return said === thing.name.toLowerCase() ? 'name' : undefined;
}

const slug = (text: string): string =>
  text
    .toLowerCase()
    // Turkish dotless i has no decomposition; the other letters lose their marks below.
    .replace(/ı/g, 'i')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/**
 * The only code that changes the game. Players and the GM both go through
 * these methods: the rules engine decides the outcome, the result is stored
 * and logged, and listeners hear that something changed.
 */
const GM_NOTES_KEY = 'gm-notes';
const GM_SHOWN_KEY = 'gm-shown';
const GM_USE_KEY = 'gm-use';
const GM_SECRET_NOTES_KEY = 'gm-secret-notes';
/** The notes for one player's eyes a table keeps, newest last. */
const SECRET_NOTES_KEPT = 40;
/** How many lines one search of the Game Master's shows. */
const GM_FOUND_MOST = 60;

/** An event as one line of the Game Master's search. Numbers and rules terms need no translating. */
function foundLine(event: GameEvent): GmFoundLine {
  const base = { seq: event.seq, at: event.at };
  switch (event.type) {
    case 'narration':
      return { ...base, kind: 'story', text: event.text };
    case 'player_action':
      return { ...base, kind: 'players', text: `${event.actor}: ${event.text}` };
    case 'dice_roll':
      return { ...base, kind: 'dice', text: `${event.actor}: ${event.reason ? `${event.reason} ` : ''}${event.result.expression} = ${event.result.total}` };
    case 'ability_check':
    case 'saving_throw':
      return {
        ...base,
        kind: 'dice',
        text: `${event.characterName}: ${event.type === 'saving_throw' ? `${event.ability} save` : (event.skill ?? event.tool ?? event.ability)} ${event.total} / DC ${event.dc} ${event.success ? '✓' : '✗'}${event.reason ? ` (${event.reason})` : ''}`,
      };
    case 'combat':
      return { ...base, kind: 'fight', text: event.lines.join(' ') };
    case 'character':
      return { ...base, kind: 'characters', text: event.text };
  }
}

/** Said where the table rule `multiclass` is off. */
const ONE_CLASS = 'At this table a character stays with the class it has';

export class Game {
  readonly log: EventLog;
  readonly content: Content;
  private readonly rng: Rng;
  private readonly store: GameStore;
  private readonly characters = new Map<string, Character>();
  private encounter: Encounter | null;
  private nextSuggestions: string[];
  private scenarioState: ScenarioState | null;
  private loadedScenario: Scenario | undefined;
  private readonly listeners = new Set<(change: GameChange) => void>();
  /** What the table decided for itself, and what it decided during a fight for the time after it. */
  private settings: TableSettings;
  private pendingSettings: TableSettings | null;
  /** Rules fixed whatever the table chose: for tests and tools. */
  private readonly fixedRules: Partial<TableRules>;
  /** The language the game is played in: the log, the scenarios and the GM's prose. */
  readonly language: Language;
  private readonly say: Phrases;
  /** The rolls the game waits for: one, or one of each player where everybody rolls at the same time. */
  private owed: OwedRoll[] = [];
  private lastAsk = 0;
  /** While a fight is closed by hand: whether its Experience Points were written by a player who is the GM. */
  private xpByHand = false;
  /** The enemies' last attack rolls in full, for a player in the GM's seat: the table's log tells the die alone. */
  private foeRolls: string[] = [];
  private finds: Finds = structuredClone(NO_FINDS);
  /** The game's clock, in minutes: a game from before there was one wakes on the morning of its first day. */
  private time = FIRST_MINUTE;
  /** The sellers the party has met, and the one whose wares are laid out. */
  private shops: Shops = structuredClone(NO_SHOPS);
  /** The scenario encounters that were started, as "scenario:encounter". */
  private fought: string[] = [];
  /** A fight whose Initiative is still being rolled, and what waits for it to begin. */
  private starting: { begun: Promise<void>; done: () => void; foes: FoeView[] } | null = null;
  /** The rolls the GM asked for wait for their players one after the other. */
  private asked: Promise<unknown> = Promise.resolve();
  /** Counts the stopped turns: what one of them asked for and was still waiting its turn is not asked any more. */
  private askedIn = 0;
  /**
   * Says whether a player is at the table to roll for a character. The hub
   * knows; until it says so nobody is, and every roll is made at once.
   */
  attended: (characterId: string) => boolean = () => false;

  constructor(options: { log: EventLog; rng: Rng; store: GameStore; content?: Content; seedParty?: boolean; rules?: Partial<TableRules>; language?: Language }) {
    this.log = options.log;
    this.rng = options.rng;
    this.store = options.store;
    this.content = options.content ?? srdContent();
    this.fixedRules = options.rules ?? {};
    this.settings = tableSettings(this.store.get(SETTINGS_KEY));
    const pending = this.store.get(PENDING_SETTINGS_KEY);
    this.pendingSettings = pending ? tableSettings(pending) : null;
    this.language = options.language ?? installLanguage();
    this.say = PHRASES[this.language];
    for (const character of this.store.loadCharacters()) this.characters.set(character.id, character);
    this.encounter = this.store.get<Encounter>(ENCOUNTER_KEY) ?? null;
    this.nextSuggestions = this.store.get<string[]>(SUGGESTIONS_KEY) ?? [];
    this.finds = this.store.get<Finds>(FINDS_KEY) ?? structuredClone(NO_FINDS);
    this.time = this.store.get<number>(TIME_KEY) ?? FIRST_MINUTE;
    this.shops = this.store.get<Shops>(SHOPS_KEY) ?? structuredClone(NO_SHOPS);
    this.fought = this.store.get<string[]>(FOUGHT_KEY) ?? [];
    // Each telling of the GM's is a turn a find has waited through, and a seller has stood there unasked.
    this.log.subscribe((event) => {
      if (event.type === 'narration') this.meet(event.text);
      // A player who is the GM tells in as many short pieces as they like: there the GM puts a find or a seller away.
      if (event.type !== 'narration' || this.settings.gm === 'player') return;
      this.ageFinds();
      this.ageShop();
    });
    // A game saved before stories were kept apart has one story: the whole log.
    const story = this.store.get<StoryBounds>(STORY_KEY);
    if (story) this.log.follow(story);
    // A game saved before the chronicle existed has none.
    const saved = this.store.get<Omit<ScenarioState, 'chronicle'> & Partial<ScenarioState>>(SCENARIO_KEY);
    this.scenarioState = saved ? { ...saved, chronicle: saved.chronicle ?? [] } : null;
    if (options.seedParty && this.characters.size === 0 && !this.store.get<boolean>(SEEDED_KEY)) {
      // A new table starts empty: players make their own characters. `seedParty` fills it with four ready-made ones, for tests and demos.
      for (const [id, build] of Object.entries(SAMPLE_BUILDS)) this.put(createCharacter(id, build, this.content));
      this.store.set(SEEDED_KEY, true);
    }
    // A fight saved while an enemy's turn waited for a player's roll goes on from that turn.
    this.advance({ lines: [] });
    this.settleSettings();
  }

  /* ------------------------------ the table's settings ------------------------------ */

  /** The engine's rules as the table set them. */
  private get rules(): TableRules {
    return { ...DEFAULT_TABLE_RULES, heroicInspirationLimit: this.settings.heroicInspirationLimit, playerRolls: ROLLS_PLAYED[this.settings.playerRolls], provisions: this.settings.provisions, spellComponents: this.settings.spellComponents, ...this.fixedRules };
  }

  settingsView(): TableSettingsView {
    return { current: structuredClone(this.settings), pending: this.pendingSettings ? structuredClone(this.pendingSettings) : null };
  }

  /** The table's founder changes its settings. A fight is played out under those it began with. */
  changeSettings(wanted: TableSettings): TableSettingsView {
    // Who the GM is changes with the seat (`seatGm`), not with the settings form.
    const next = { ...tableSettings(wanted), gm: this.settings.gm };
    if (this.inCombat) this.pendingSettings = sameSettings(next, this.settings) ? null : next;
    else {
      const begins = next.spellComponents && !this.settings.spellComponents;
      this.settings = next;
      this.pendingSettings = null;
      this.store.set(SETTINGS_KEY, next);
      // Nobody is handed a focus: whoever lacks one is told, and finds or buys it.
      if (begins) for (const { id } of withoutFocus(Object.values(partyAtRest(this.party, this.content, undefined, this.rules).combatants))) this.note(this.character(id), 'items', this.say.withoutFocus(this.character(id).build.name));
    }
    this.store.set(PENDING_SETTINGS_KEY, this.pendingSettings);
    this.emit('settings');
    return this.settingsView();
  }

  /** The user who is the Game Master; null where the AI is, or where the seat stands empty. */
  get gmSeat(): string | null {
    return this.settings.gm === 'player' ? (this.store.get<string>(GM_SEAT_KEY) ?? null) : null;
  }

  /** Whether a player is the Game Master, and not the AI. */
  get humanGm(): boolean {
    return this.settings.gm === 'player';
  }

  /** Hands the Game Master's seat to a user, or with null to the AI. Not in a fight: it is played out by whoever began it. */
  seatGm(userId: string | null): void {
    this.outsideCombat('Changing the Game Master');
    this.store.set(GM_SEAT_KEY, userId);
    this.gmAway = false;
    this.settings = { ...this.settings, gm: userId === null ? 'ai' : 'player' };
    this.store.set(SETTINGS_KEY, this.settings);
    this.emit('settings');
  }

  /** The Game Master is no longer one of the party. The seat stands empty until somebody takes it; a fight goes on meanwhile, its enemies played by the game. */
  emptyGmSeat(): void {
    this.store.set(GM_SEAT_KEY, null);
    this.setGmAway(true);
    this.emit('settings');
  }

  /** Every monster a fight can be made of, by name, for a Game Master who picks from a list. */
  gmMonsters(): GmMonster[] {
    return allMonsters()
      .map(({ index, name, challengeRating, xp, type }) => ({ index, name, cr: challengeRating, xp, type }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  /** The picture the Game Master has put on the table, if any. */
  get shown(): ShownPicture | null {
    return this.store.get<ShownPicture>(GM_SHOWN_KEY) ?? null;
  }

  show(picture: ShownPicture | null): void {
    this.store.set(GM_SHOWN_KEY, picture);
  }

  /** The notes a GM wrote for one player's eyes, oldest first: the GM and that player can read them again. */
  get secretNotes(): Array<{ to: string; from: string; text: string }> {
    return structuredClone(this.store.get<Array<{ to: string; from: string; text: string }>>(GM_SECRET_NOTES_KEY) ?? []);
  }

  keepSecretNote(note: { to: string; from: string; text: string }): void {
    this.store.set(GM_SECRET_NOTES_KEY, [...this.secretNotes, note].slice(-SECRET_NOTES_KEPT));
  }

  /** What the AI in the Game Master's seat has used today, on this computer's calendar: its turns, and what they cost in US dollars by list prices. */
  get gmUse(): { day: string; turns: number; usd: number } {
    const day = new Date().toLocaleDateString('sv');
    const kept = this.store.get<{ day: string; turns: number; usd: number }>(GM_USE_KEY);
    return kept?.day === day ? { ...kept } : { day, turns: 0, usd: 0 };
  }

  countGmTurn(usd: number): void {
    const { day, turns, usd: before } = this.gmUse;
    this.store.set(GM_USE_KEY, { day, turns: turns + 1, usd: before + usd });
  }

  /** The Game Master's own notes. They stay with the table when the seat changes hands. */
  get gmNotes(): GmNote[] {
    return structuredClone(this.store.get<GmNote[]>(GM_NOTES_KEY) ?? []);
  }

  keepGmNotes(notes: readonly GmNote[]): void {
    this.store.set(GM_NOTES_KEY, notes.length > 0 ? notes : undefined);
  }

  /**
   * What has happened that has these words in it, newest first: what the table was told, never more. It goes back
   * to the first day of the table; `before` asks for what is older than the last line already shown.
   */
  async gmSearch(text: string, kind: GmSearchKind, before?: number): Promise<{ lines: GmFoundLine[]; more: boolean }> {
    const fold = (words: string): string => words.toLocaleLowerCase(this.language);
    const wanted = fold(text).split(/\s+/).filter(Boolean);
    const lines: GmFoundLine[] = [];
    for await (const page of this.log.history(before)) {
      for (const event of page) {
        const line = foundLine(event);
        if ((kind !== 'all' && line.kind !== kind) || !wanted.every((word) => fold(line.text).includes(word))) continue;
        if (lines.length === GM_FOUND_MOST) return { lines, more: true };
        lines.push(line);
      }
    }
    return { lines, more: false };
  }

  /** What waits for the player who is the Game Master, oldest first. */
  get gmInbox(): GmInboxItem[] {
    return structuredClone(this.store.get<GmInboxItem[]>(GM_INBOX_KEY) ?? []);
  }

  /** Something happened that the Game Master should answer. */
  noteForGm(item: Omit<GmInboxItem, 'id'>): void {
    const inbox = this.gmInbox;
    this.keepInbox([...inbox, { ...item, id: (inbox.at(-1)?.id ?? 0) + 1 }].slice(-GM_INBOX_MOST));
  }

  /** The Game Master has dealt with these entries; without ids, with every one of `kind`, or with all of them. */
  gmDone(ids?: readonly number[], kind?: GmInboxItem['kind']): void {
    const inbox = this.gmInbox;
    const left = inbox.filter((item) => (ids ? !ids.includes(item.id) : kind !== undefined && item.kind !== kind));
    if (left.length !== inbox.length) this.keepInbox(left);
  }

  private keepInbox(inbox: GmInboxItem[]): void {
    this.store.set(GM_INBOX_KEY, inbox);
    this.emit('gm');
  }

  /** Set while a player in the Game Master's seat goes through with what the game warned about. */
  private waived = false;

  /**
   * Runs what a Game Master asked for with the rules set aside that only hold the AI back: a fight above the
   * budget, a rest where it is not safe or too soon, an encounter already won, a load too heavy. What the game
   * cannot do at all is refused as ever. It holds until `run` returns: an action sets its refusals before it waits.
   */
  waiving<T>(run: () => T): T {
    this.waived = true;
    try {
      return run();
    } finally {
      this.waived = false;
    }
  }

  /** Whether the Game Master set the warnings aside for what runs now. */
  get waives(): boolean {
    return this.waived;
  }

  /** With no fight on, what was decided during the last one counts. */
  private settleSettings(): void {
    if (this.inCombat || !this.pendingSettings) return;
    this.changeSettings(this.pendingSettings);
  }

  /** A new character is made the way the table allows; one that exists already is taken as it is. */
  checkAbilityMethod(build: CharacterBuild, userId: string): void {
    if (!this.settings.abilityMethods.includes(build.abilityMethod)) {
      throw new GameError(`This table does not use the "${build.abilityMethod}" way of setting ability scores`);
    }
    if (build.abilityMethod !== 'rolled' || this.settings.abilityRolls === null) return;
    const line = (scores: readonly number[]) => [...scores].sort((a, b) => a - b).join();
    const chosen = line(Object.values(build.baseAbilities));
    if (!this.abilityRolls(userId).some((scores) => line(scores) === chosen)) throw new GameError('These ability scores are none of the ones rolled at this table');
  }

  /** The scores a player has rolled for the character they are making, oldest first. */
  abilityRolls(userId: string): number[][] {
    return this.store.get<Record<string, number[][]>>(ABILITY_ROLLS_KEY)?.[userId] ?? [];
  }

  /** Six more scores, each the best three of 4d6, as long as the table lets the player roll again. */
  rollAbilities(userId: string): void {
    const rolled = this.abilityRolls(userId);
    const { abilityRolls: most } = this.settings;
    if (most !== null && rolled.length >= most) throw new GameError(`This table allows ${most} rolls for ability scores`);
    const scores = Array.from({ length: 6 }, () => {
      const dice = [1, 2, 3, 4].map(() => this.rng.die(6)).sort((a, b) => b - a);
      return dice[0]! + dice[1]! + dice[2]!;
    });
    this.keepAbilityRolls(userId, [...rolled, scores]);
  }

  private keepAbilityRolls(userId: string, sets: number[][]): void {
    const { [userId]: _mine, ...others } = this.store.get<Record<string, number[][]>>(ABILITY_ROLLS_KEY) ?? {};
    this.store.set(ABILITY_ROLLS_KEY, sets.length > 0 ? { ...others, [userId]: sets } : others);
  }

  /** The Experience Points a new character starts with at this table. */
  private startingXp(): number {
    const { startingLevel } = this.settings;
    const level = startingLevel === 'scenario' ? (this.scenarioState ? this.activeScenario().scenario.levels.min : 1) : startingLevel;
    return XP_FOR_LEVEL[Math.min(MAX_LEVEL, level)] ?? 0;
  }

  /* ------------------------------ plumbing ------------------------------ */

  subscribe(listener: (change: GameChange) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(change: GameChange): void {
    for (const listener of this.listeners) listener(change);
    // What a seller pays for follows what the characters carry and have on.
    if (change === 'party' && this.shops.open !== null) this.emit('shop');
  }

  /* ------------------------------ rolls the players make ------------------------------ */

  /**
   * Runs engine work that may stop for a player: a saving throw or an ability
   * check its player rolls, Heroic Inspiration its player may spend. `done`
   * gets the result, now or once the players have answered. Only one roll is
   * owed at a time, apart from those asked for `together`; another one that
   * comes up meanwhile is made at once. `agreed`: the rolls their players
   * have said yes to already, which are made without asking again.
   */
  private exchange<T>(
    work: (rng: Rng, decisions: Decisions) => T,
    done: (value: T) => void,
    options: { report?: CombatReport; actor?: string; fail?: (error: unknown) => void; unattended?: boolean; aid?: GivenAid[]; together?: true; agreed?: ReadonlySet<string> } = {},
  ): void {
    let exchange = new RollExchange();
    let asked = false;
    let owed: OwedRoll | undefined;
    // A roll the table does not leave to its players is made at once, like one nobody is there for.
    const theirs = (request: RollRequest): boolean => request.kind === 'inspiration' || request.kind === 'reaction' || this.rules.playerRolls.includes(request.roll);
    const attended = (request: RollRequest): boolean => {
      if (options.unattended || !theirs(request) || options.agreed?.has(rollKey(request))) return false;
      if (options.together ? this.owed.some((owed) => !owed.together || owed.request.characterId === request.characterId) : this.owed.length > 0) return false;
      return this.answers(request.characterId);
    };
    const resume = (): void => {
      let outcome: ExchangeOutcome<T>;
      try {
        try {
          outcome = exchange.run(this.rng, attended, work, (id) => !options.unattended && this.gmPlays(id));
        } catch (error) {
          if (!asked) throw error;
          // What the roll waited on changed meanwhile and the dice no longer fit: it is made again, with nobody asked.
          exchange = new RollExchange();
          outcome = exchange.run(this.rng, () => false, work);
        }
      } catch (error) {
        if (!options.fail) throw error;
        return options.fail(error);
      }
      if (outcome.done) return done(outcome.value);
      asked = true;
      // What the fight looks like while it waits.
      if (options.report && this.encounter) this.fightMoved();
      owed = {
        exchange, request: outcome.request, resume, again, since: Date.now(), askId: (this.lastAsk += 1), ...(options.together ? { together: true as const } : {}), ...(options.report ? { report: options.report } : {}), ...(options.actor ? { actor: options.actor } : {}), ...(options.aid ? { aid: options.aid } : {}), ...(options.fail && !options.report ? { drop: options.fail } : {}),
      };
      this.owed.push(owed);
      this.emit('roll');
    };
    // What goes into the roll changed while it waited: it is asked for again from the start, and no die was rolled yet.
    const again = (): void => {
      exchange = new RollExchange();
      this.settled(owed);
      resume();
    };
    resume();
  }

  /** Starts a roll the GM asked for once the ones asked before it are made. */
  private inTurn<T>(start: (resolve: (value: T) => void, fail: (error: unknown) => void) => void): Promise<T> {
    const round = this.askedIn;
    const made = this.asked.then(() => {
      if (round !== this.askedIn) throw new GameError('The turn that asked for this roll was stopped');
      return new Promise<T>(start);
    });
    this.asked = made.catch(() => undefined);
    return made;
  }

  /** The turn of the AI that asked for rolls was stopped: nobody would tell what comes of them, so they are not made any more. */
  dropAsked(): void {
    this.askedIn += 1;
    const waiting = this.owed.filter(({ drop, request }) => drop && (request.kind === 'check' || request.kind === 'save'));
    if (waiting.length === 0 || this.inCombat) return;
    this.owed = this.owed.filter((owed) => !waiting.includes(owed));
    this.emit('roll');
    for (const { drop } of waiting) drop!(new GameError('The turn that asked for this roll was stopped'));
  }

  /** Whether somebody is there to answer for this creature: its player, or the Game Master for an enemy they play. */
  answers(id: string): boolean {
    return this.characters.has(id) ? this.attended(id) : this.gmPlays(id);
  }

  /**
   * Work that starts with a die of each player's: every one of them is asked for theirs at the same time, and the
   * work is done once the last has rolled. What it asks after that is asked as ever.
   */
  private allAtOnce<T>(work: (rng: Rng, decisions: Decisions) => T, start: (agreed: ReadonlySet<string>) => void, options: { report?: CombatReport }): void {
    const asked: RollRequest[] = [];
    // A dry run finds out who rolls: nothing of it is kept, and none of the game's own dice are used.
    work({ die: (sides) => Math.ceil(sides / 2) }, { ask: (request) => {
      asked.push(request);
      return request.fallback;
    } });
    const agreed = new Set<string>();
    const rolling = this.owed.length > 0 ? [] : asked.filter((request) => request.kind === request.roll && this.rules.playerRolls.includes(request.roll) && this.answers(request.characterId));
    if (rolling.length < 2) return start(agreed);
    for (const request of rolling) {
      const exchange = { answer: () => undefined };
      const resume = (): void => {
        agreed.add(rollKey(request));
        if (agreed.size === rolling.length) start(agreed);
      };
      this.owed.push({ exchange, request, resume, again: () => undefined, since: Date.now(), askId: (this.lastAsk += 1), together: true, ...(options.report ? { report: options.report } : {}) });
    }
    this.emit('roll');
  }

  /** The game waits for this roll no longer. */
  private settled(owed: OwedRoll | undefined): void {
    this.owed = this.owed.filter((other) => other !== owed);
  }

  private owedBy(characterId: string | undefined): OwedRoll | undefined {
    return characterId === undefined ? this.owed[0] : this.owed.find((owed) => owed.request.characterId === characterId);
  }

  /** The roll the game waits for, as the table sees it; of several, this character's. */
  rollRequest(characterId?: string): RollRequestView | null {
    const owed = this.owedBy(characterId);
    return owed ? this.asSeen(owed) : null;
  }

  /** Every roll the game waits for, and when each was asked. */
  rollRequests(): Array<{ request: RollRequestView; since: number }> {
    return this.owed.map((owed) => ({ request: this.asSeen(owed), since: owed.since }));
  }

  private asSeen({ request: { fallback: _fallback, by, ...request }, actor, askId }: OwedRoll): RollRequestView {
    const foes = request.roll === 'initiative' ? (this.starting?.foes ?? []) : [];
    const name = this.characters.get(request.characterId)?.build.name ?? this.encounter?.combatants[request.characterId]?.name ?? request.characterId;
    // A dragon's Legendary Action comes up in somebody else's turn: the save is the dragon's all the same.
    const whose = by ?? actor;
    return { ...request, characterName: name, askId, ...(whose ? { actor: whose } : {}), ...(foes.length > 0 ? { foes } : {}) };
  }

  /**
   * The player's answer to the roll the game waits for: roll it, or spend
   * Heroic Inspiration on the roll that failed (`accept`). Returns the report
   * of the fight the roll belonged to, if it did. An answer that names another
   * question (`askId`) comes too late for its own and changes nothing.
   */
  answerRoll(characterId: string, accept: boolean, askId?: number): CombatReport | undefined {
    const owed = this.owedBy(characterId);
    if (askId !== undefined && owed?.askId !== askId) return undefined;
    if (!owed) throw new GameError('No roll is waiting for this character', 'no-roll');
    this.settled(owed);
    const left = this.owed.length;
    // A saving throw or a check is rolled whatever the answer says; Heroic Inspiration and a Reaction can be declined.
    owed.exchange.answer(owed.request.kind === 'inspiration' || owed.request.kind === 'reaction' ? accept : true);
    try {
      owed.resume();
    } finally {
      // A question that followed has been told already.
      if (this.owed.length === left) this.emit('roll');
    }
    return owed.report;
  }

  /**
   * A player in the GM's seat takes back a check or a saving throw that waits for its player, before the die is
   * rolled: nothing comes of it, and the action that asked for it ends with the refusal. Of a roll for the whole
   * party, what nobody has rolled yet goes together.
   */
  gmWithdrawRoll(): string {
    const waiting = this.owed;
    if (waiting.length === 0) throw new GameError('No roll is waiting', 'no-roll');
    if (this.inCombat || waiting.some(({ drop, request }) => !drop || (request.kind !== 'check' && request.kind !== 'save'))) throw new GameError('This roll belongs to something already under way and cannot be taken back');
    const told = this.say.rollWithdrawn(waiting.map(({ request }) => this.characters.get(request.characterId)?.build.name ?? request.characterId).join(', '));
    this.owed = [];
    this.emit('roll');
    for (const { drop } of waiting) drop!(new GameError(told));
    return told;
  }

  /**
   * Makes the roll the game waits for as it would be made with nobody at the table; of several, this character's. A
   * Reaction or a feature its player was asked about and said nothing to is not used: nothing is spent without their word.
   */
  settleRoll(characterId?: string): CombatReport | undefined {
    const owed = this.owedBy(characterId);
    return owed ? this.answerRoll(owed.request.characterId, owed.request.kind !== 'reaction' && owed.request.fallback) : undefined;
  }

  private noRollOwed(): void {
    const request = this.rollRequest();
    if (request) throw new RuleError('waiting-roll', `The game waits for ${request.characterName} to roll`);
  }

  private put(character: Character): void {
    const kept = lapsed(character);
    this.characters.set(kept.id, kept);
    this.store.saveCharacter(kept);
  }

  /** Saves a character a roll may have changed, and tells the table if it did. */
  private keep(before: Character, after: Character): void {
    if (JSON.stringify(after) === JSON.stringify(before)) return;
    this.put(after);
    this.emit('party');
  }

  private setEncounter(encounter: Encounter | null): void {
    this.encounter = encounter;
    this.store.set(ENCOUNTER_KEY, encounter);
  }

  private note(character: Character, kind: CharacterEvent['kind'], text: string, amount?: number, by?: CharacterEvent['by']): void {
    this.log.append({
      type: 'character',
      kind,
      characterId: character.id,
      characterName: character.build.name,
      text,
      ...(amount !== undefined ? { amount } : {}),
      ...(by ? { by } : {}),
    });
  }

  outsideCombat(what: string): void {
    if (this.encounter || this.starting) throw new GameError(`${what} is not possible in the middle of a fight`, 'in-combat');
  }

  /* ------------------------------ the party ------------------------------ */

  get party(): Character[] {
    return [...this.characters.values()];
  }

  /**
   * A character with what it has left to spend right now. The record is
   * written when a fight ends; while one is on, what was spent in it is on
   * the combatant: spell slots, class resources and charges, Portent dice,
   * Heroic Inspiration, what was drunk or thrown from the pack, and how its
   * companions fare.
   */
  private live(character: Character): Character {
    const combatant = this.encounter?.combatants[character.id];
    if (!combatant?.sheet) return character;
    // The arrows that will be found again after the fight are not in the quiver yet.
    const { shot: _found, ...now } = combatant;
    const { slotsUsed, resourcesUsed, portent, heroicInspiration, inventory, stored, gp, companions, waits, running } = applyCombatant(character, now, followersOf(this.encounter!, combatant));
    const { portent: _stale, stored: _before, companions: _beside, waits: _waited, running: _going, ...rest } = character;
    return { ...rest, slotsUsed, resourcesUsed, heroicInspiration, inventory, gp, ...(portent ? { portent } : {}), ...(stored ? { stored } : {}), ...(companions ? { companions } : {}), ...(waits ? { waits } : {}), ...(running ? { running } : {}) };
  }

  /** What the player in the GM's seat reads of an action that writes nothing to the log, in the game's language. */
  private gmLines: string[] = [];

  private tellGm(...lines: string[]): void {
    if (this.humanGm) this.gmLines.push(...lines);
  }

  /** The lines said to the GM since the last time they were taken. */
  takeGmLines(): string[] {
    return this.gmLines.splice(0);
  }

  /** What the characters had left to spend when the players were last told. */
  private toldSpent = '';

  /** The fight moved on: the players are shown it, and what their characters have left when that changed. */
  private fightMoved(): void {
    const spent = JSON.stringify(
      this.party.map((character) => {
        const { slotsUsed, resourcesUsed, portent, heroicInspiration, inventory, stored, gp } = this.live(character);
        return [slotsUsed, resourcesUsed, portent, heroicInspiration, inventory.map((item) => item.count), stored, gp];
      }),
    );
    if (spent !== this.toldSpent) {
      this.toldSpent = spent;
      this.emit('party');
    }
    this.emit('combat');
  }

  views(): CharacterView[] {
    const party = this.party.map((character) => this.live(character));
    const views = party.map((live) => {
      const companions = companionViews(live, this.content);
      const load = this.settings.encumbrance ? { load: this.loadOf(live) } : {};
      const view = characterView(live, this.content, party);
      // Which class the next level can be in, where there is a choice; the table says whether a new one may be taken up.
      const next = view.canLevelUp && (this.settings.multiclass || live.build.classes?.length) ? levelUpClasses(live).filter((option) => this.settings.multiclass || option.level > 1) : [];
      const changes = live.build.classes?.length ? spellChanges(live) : [];
      return {
        ...view,
        ...(next.length > 0 ? { levelUpClasses: next } : {}),
        ...(changes.length > 0 ? { spellChanges: changes } : {}),
        ...(companions.length > 0 ? { companions } : {}),
        ...load,
      };
    });
    // Outside a fight the sheet says whom each potion would help and what each spell takes; in one, the turn's own options do.
    const shown = this.settings.spellComponents ? withComponentUses(views, this.content) : views;
    return this.inCombat ? shown : withUsesOutside(shown, this.party, this.content, this.rules);
  }

  /** What a character carries and the most it can, in pounds. */
  private loadOf(character: Character): { carried: number; capacity: number } {
    return { carried: carriedWeight(character, this.content), capacity: carryingCapacity(sheetOf(character, this.content)) + heldApart(character, this.content) };
  }

  /**
   * Where the table counts Carrying Capacity: throws when what a character is
   * about to take on makes its load heavier than it can carry. `after` is the
   * character as it would be; nothing is saved yet.
   */
  private mustCarry(after: Character): void {
    if (!this.settings.encumbrance || this.waived) return;
    const { carried, capacity } = this.loadOf(after);
    if (carried <= capacity || carried <= carriedWeight(this.character(after.id), this.content)) return;
    const name = after.build.name;
    throw new GameError(`${name} cannot carry that: the load would be ${carried} lb, and ${name} carries ${capacity} lb at most. Give it to someone else, or have ${name} hand over or sell something first.`, 'waivable');
  }

  character(idOrName: string): Character {
    const wanted = idOrName.trim().toLowerCase();
    const found = this.party.find((c) => c.id === wanted || c.build.name.toLowerCase() === wanted);
    if (!found) {
      throw new GameError(`Unknown character "${idOrName}". Known: ${this.party.map((c) => c.id).join(', ') || 'none'}`, 'unknown-character');
    }
    return found;
  }

  /** The user a character belongs to, or null when it belongs to nobody. */
  ownerOf(characterId: string): string | null {
    return this.store.ownerOf(characterId);
  }

  /** Who speaks for a creature of the fight in progress: itself, or the character whose spell or bond brought it there. */
  speakerFor(id: string): string {
    const c = this.encounter?.combatants[id];
    return c && this.encounter ? controllerOf(this.encounter, c).id : id;
  }

  /**
   * Throws when the party has no room for another character right now. A character that `replaces` a dead one needs
   * no free seat: it takes that one's, and the dead character is what comes back.
   */
  checkRoom(ownerId: string | null = null, replaces?: string): Character | null {
    this.outsideCombat('Adding a character');
    if (replaces !== undefined) return this.fallen(replaces, ownerId);
    if (this.characters.size >= MAX_PARTY) throw new GameError(`The party is full: ${MAX_PARTY} characters at most`);
    return null;
  }

  /** Whether a new character may take a dead one's place: the table plays it so, or nobody is left alive to bring anyone back. */
  get deadGiveWay(): boolean {
    return this.settings.fallen !== 'quest' || this.party.every((character) => character.dead);
  }

  /** The dead characters the story may still bring back, at a price the GM sets. */
  get raisable(): Character[] {
    return this.settings.fallen === 'new-character' ? [] : this.party.filter((character) => character.dead);
  }

  /** The dead character a new one of this player is to take the place of. Throws when the place is not free to take. */
  private fallen(id: string, ownerId: string | null): Character {
    const fallen = this.character(id);
    const owner = this.ownerOf(id);
    if (owner !== null && owner !== ownerId) throw new GameError(`${fallen.build.name} belongs to another player`);
    if (!fallen.dead) throw new GameError(`${fallen.build.name} is alive: only a dead character gives up its place`);
    if (!this.deadGiveWay) throw new GameError(`At this table ${fallen.build.name} waits for the story to bring it back: no new character takes its place`);
    return fallen;
  }

  /**
   * A character sits down: in a free seat, or in that of the dead one it replaces, which leaves. It does not start
   * behind: it has at least the Experience Points of whoever in the party has most, and of the dead one. Its player
   * levels it up from there the usual way.
   */
  private seat(joining: Character, fallen: Character | null, record: Parameters<GameStore['register']>[1]): Character {
    if (fallen) this.leave(fallen, this.say.gaveWay(fallen.build.name));
    this.store.register(joining.id, record);
    this.put(joining);
    const sheet = sheetOf(joining, this.content);
    this.note(joining, 'created', this.say.joined(sheet.name, sheet.level, classLine(sheet)));
    const character = this.catchUp(joining, fallen?.xp);
    this.emit('party');
    return character;
  }

  /** Brings a character that joins the party, or comes back to life in it, level with whoever has the most Experience Points. */
  private catchUp(character: Character, atLeast = 0): Character {
    const xp = Math.max(character.xp, atLeast, ...this.party.map((other) => other.xp));
    if (xp === character.xp) return character;
    const next = { ...character, xp };
    this.put(next);
    this.note(next, 'xp', this.say.caughtUp(next.build.name, xp - character.xp), xp - character.xp);
    return next;
  }

  /** The party, and its owner's keeping, see a character go. */
  private leave(character: Character, told: string): void {
    this.characters.delete(character.id);
    this.store.releaseCharacter(character.id);
    this.note(character, 'removed', told);
  }

  private freeId(name: string): string {
    const base = slug(name) || 'character';
    let id = base;
    for (let n = 2; this.characters.has(id); n += 1) id = `${base}-${n}`;
    return id;
  }

  /** Brings a stored character of a player into the party, as it was when it last left one. `replaces` is as in `createCharacter`. */
  addCharacter(saved: SavedCharacter, replaces?: string): Character {
    const fallen = this.checkRoom(saved.ownerId, replaces);
    return this.seat({ ...saved.character, id: this.freeId(saved.character.build.name) }, fallen, saved);
  }

  /**
   * Throws BuildError when the build breaks the rules. With `replaces` the new character takes the place of a dead
   * one, which leaves the party: see `seat` for the Experience Points it starts with.
   */
  createCharacter(build: CharacterBuild, ownerId: string | null = null, replaces?: string): Character {
    const fallen = this.checkRoom(ownerId, replaces);
    if (build.classes?.length && !this.settings.multiclass) throw new GameError(ONE_CLASS);
    const character = createCharacter(this.freeId(build.name), build, this.content);
    const rolls = ownerId === null || build.abilityMethod !== 'rolled' ? 0 : this.abilityRolls(ownerId).length;
    const seated = this.seat({ ...character, xp: Math.max(character.xp, this.startingXp()) }, fallen, { ownerId });
    if (rolls > 0) this.tellGm(this.say.abilityRolls(seated.build.name, rolls));
    // The next character of this player starts from no rolls.
    if (ownerId !== null) this.keepAbilityRolls(ownerId, []);
    return seated;
  }

  /** Takes a character out of the party. Its owner keeps it and can bring it to a party again. */
  removeCharacter(id: string): void {
    this.outsideCombat('Removing a character');
    const character = this.character(id);
    this.leave(character, this.say.left(character.build.name));
    this.emit('party');
  }

  /** The characters of a player stay in the party when they leave it: they belong to nobody, and whoever wants to may play them. */
  keepCharactersOf(userId: string): void {
    for (const { id } of this.party) if (this.ownerOf(id) === userId) this.store.disown(id);
  }

  /**
   * Sends the characters of players who are no longer at the table away with them. One that is in a fight plays it to
   * its end first, in the hands of whoever takes it over: nobody vanishes from the map.
   */
  releaseLeavers(isMember: (userId: string) => boolean): void {
    if (this.encounter || this.starting) return;
    const leaving = this.party.filter(({ id }) => {
      const owner = this.ownerOf(id);
      return owner !== null && !isMember(owner);
    });
    if (leaving.length === 0) return;
    for (const character of leaving) this.leave(character, this.say.left(character.build.name));
    this.emit('party');
  }

  /** Throws BuildError when the choices for the new level are missing or wrong. */
  levelUp(id: string, choices: Partial<CharacterBuild>): Character {
    this.outsideCombat('Levelling up');
    const character = this.character(id);
    if (!canLevelUp(character)) throw new GameError(`${character.build.name} does not have the Experience Points for the next level`);
    const { classId } = choices;
    if (classId !== undefined && !this.settings.multiclass && !classesOf(character.build).some((part) => part.classId === classId)) {
      throw new GameError(ONE_CLASS);
    }
    const next = levelUp(character, choices, this.content);
    this.put(next);
    const sheet = sheetOf(next, this.content);
    this.note(next, 'level_up', this.say.leveledUp(sheet.name, sheet.level, sheet.classes ? classLine(sheet) : undefined), sheet.level);
    this.emit('party');
    return next;
  }

  /**
   * Changes a character's prepared spells, which a rest allows once. Throws
   * RestError when no change is due or the new list breaks the rules.
   * `classId`: whose spells they are, of a character of several classes.
   */
  prepareSpells(id: string, spells: readonly string[], classId?: ClassId): Character {
    this.outsideCombat('Changing prepared spells');
    const next = changePreparedSpells(this.character(id), this.content, spells, classId);
    this.put(next);
    const names = spells.map((index) => this.content.spell(index)?.name ?? index);
    this.note(next, 'spells', this.say.prepared(next.build.name, names.join(', ')));
    this.emit('party');
    return next;
  }

  /**
   * Makes a build choice a rest opened again (the land of a Circle of the Land
   * Druid, a Fiend Warlock's Fiendish Resilience, the damage types of a Boon of
   * Energy Resistance). Throws RestError when the choice is not open or not one
   * of the options.
   */
  restChoice(id: string, choices: Partial<Pick<CharacterBuild, RestChoice>>): Character {
    this.outsideCombat('Changing a rest choice');
    const next = changeRestChoices(this.character(id), this.content, choices);
    this.put(next);
    // Weapons go by the name of the item; a land or a damage type by its own.
    const named = (field: string, value: unknown): string => [value].flat().map((entry) => (field === 'weaponMasteries' ? itemTitle(String(entry), this.content) : title(String(entry)))).join(', ');
    const made = Object.entries(choices).map(([field, value]) => `${REST_CHOICE_NAMES[field as RestChoice]}: ${named(field, value)}`);
    this.note(next, 'spells', this.say.choseAgain(next.build.name, made.join(', ')));
    this.emit('party');
    return next;
  }

  /** Fast Crafting: a Crafter makes its one item after a Long Rest. Throws RestError when it cannot. */
  craft(id: string, item: string): Character {
    this.outsideCombat('Fast Crafting');
    const next = fastCraft(this.character(id), this.content, item);
    this.put(next);
    this.note(next, 'equip', this.say.crafted(next.build.name, findEquipment(item)?.name ?? item));
    this.emit('party');
    return next;
  }

  /** Puts on or takes off what a character wears: armor and a shield the old way, or anything worn by its key in the bag. */
  equip(id: string, change: { armor?: string | null; shield?: boolean; item?: string; on?: boolean }): void {
    this.outsideCombat('Changing armor');
    const character = structuredClone(this.character(id));
    equip(character, change, this.content);
    if (change.item !== undefined) wear(character, change.item, change.on !== false, this.content);
    this.put(character);
    const view = characterView(character, this.content, this.party);
    this.note(character, 'equip', this.say.equipped(character.build.name, view.armorClass));
    this.emit('party');
  }

  setSettings(id: string, settings: Partial<CharacterSettings>): void {
    const character = structuredClone(this.character(id));
    // `reactions` and `ask` hold one switch per feature: a change to one leaves the others as they were.
    const reactions = settings.reactions ? { reactions: { ...character.settings.reactions, ...settings.reactions } } : {};
    const ask = settings.ask ? { ask: { ...character.settings.ask, ...settings.ask } } : {};
    character.settings = { ...character.settings, ...settings, ...reactions, ...ask };
    this.put(character);
    const combatant = this.encounter?.combatants[character.id];
    if (this.encounter && combatant) {
      combatant.settings = { ...character.settings };
      this.setEncounter(this.encounter);
      // The options of the turn say it.
      if (settings.emptyHand !== undefined) this.emit('combat');
    }
    this.emit('party');
  }

  /* ------------------------------ dice ------------------------------ */

  /**
   * The GM rewards a player with Heroic Inspiration. A character holds only
   * as much as the table's rules allow; returns one line for the GM.
   */
  /**
   * The Game Master's gift outside a fight: every spell slot back, every use of a class feature back, or the
   * Experience Points the character lacks for its next level. The player takes the level on their own screen.
   */
  gmGrant(id: string, gift: { slots?: boolean; points?: boolean; level?: boolean }): string {
    this.outsideCombat('A gift of the Game Master');
    const character = this.character(id);
    if (character.dead) throw new GameError(`${character.build.name} is dead`);
    if (!gift.slots && !gift.points && !gift.level) throw new GameError('Choose what to grant: spell slots, class points or a level');
    const name = character.build.name;
    const next = structuredClone(character);
    const told: string[] = [];
    if (gift.slots) {
      next.slotsUsed = [];
      this.note(next, 'spells', this.say.gmGaveSlots(name));
      told.push(this.say.gmGaveSlots(name));
    }
    if (gift.points) {
      next.resourcesUsed = {};
      delete next.waits;
      this.note(next, 'spells', this.say.gmGavePoints(name));
      told.push(this.say.gmGavePoints(name));
    }
    if (gift.level) {
      if (character.build.level >= MAX_LEVEL) throw new GameError(`${name} is at level ${MAX_LEVEL}, the highest there is`);
      const lacks = Math.max(0, XP_FOR_LEVEL[character.build.level + 1]! - character.xp);
      next.xp = character.xp + lacks;
      this.note(next, 'xp', this.say.gmGaveLevel(name, character.build.level + 1), lacks);
      told.push(this.say.gmGaveLevel(name, character.build.level + 1));
    }
    this.put(next);
    this.emit('party');
    return told.join(' ');
  }

  grantInspiration(id: string, reason?: string): string {
    const character = this.character(id);
    const fighting = this.encounter?.combatants[character.id];
    const limit = this.rules.heroicInspirationLimit;
    // In a fight the combatant keeps the count.
    const inspired = inspiredOnce({ ...character, heroicInspiration: Number(fighting?.heroicInspiration ?? character.heroicInspiration) }, this.rules);
    if (!inspired) {
      throw new GameError(`${character.build.name} already holds Heroic Inspiration (${limit} at most) and has to spend it first`);
    }
    this.put(inspired);
    if (this.encounter && fighting) {
      fighting.heroicInspiration = inspired.heroicInspiration;
      this.setEncounter(this.encounter);
    }
    this.note(inspired, 'inspiration', this.say.inspired(character.build.name, reason));
    this.emit('party');
    return `${character.build.name} now holds Heroic Inspiration: its player may spend it to roll a failed d20 again.`;
  }

  rollDice(actor: string, expression: string, reason?: string, open = false): DiceRollEvent {
    const result = rollDice(expression, this.rng);
    // A bare number is not a roll: nothing would be rolled and the log would show it as one.
    if (result.terms.length === 0) throw new GameError(`"${expression}" has no dice in it; give an expression such as "2d6+3"`);
    return this.log.append({ type: 'dice_roll', actor, ...(open ? { open: true as const } : {}), ...(reason ? { reason } : {}), result }) as DiceRollEvent;
  }

  /** Dice rolled behind the Game Master's screen: nothing is logged, and only the GM is told what came up. */
  secretRoll(expression: string): string {
    const result = rollDice(expression, this.rng);
    if (result.terms.length === 0) throw new GameError(`"${expression}" has no dice in it; give an expression such as "2d6+3"`);
    const dice = result.terms.flatMap((term) => term.rolls).join(', ');
    return `${expression}: ${result.total}${dice ? ` (${dice})` : ''}`;
  }

  /**
   * A roll for somebody of the story who has no sheet: a d20 and the bonus the Game Master gives it. An open one is in
   * the log, without the DC; of a secret one only the GM hears. With `against`, a player's character rolls an ability
   * check to reach the total.
   */
  async gmNpcRoll(input: { name: string; bonus: number; dc?: number; secret?: boolean; reason?: string; against?: { characterId: string; skill?: Skill; ability?: Ability } }): Promise<string> {
    const { name, bonus, against } = input;
    if (against) {
      this.character(against.characterId);
      if (!against.skill && !against.ability) throw new GameError('Give a skill or an ability for the player to roll');
    }
    const expression = `1d20${bonus === 0 ? '' : bonus > 0 ? `+${bonus}` : `${bonus}`}`;
    const { total, terms } = input.secret ? rollDice(expression, this.rng) : this.rollDice(name, expression, input.reason, true).result;
    const lines = [this.say.npcRolled(name, terms[0]!.rolls[0]!, bonus, total, input.dc)];
    if (against) {
      const { characterId, ...what } = against;
      const answer = await this.askAbilityCheck({ characterId, ...what, dc: Math.min(40, Math.max(1, total)), reason: input.reason ?? this.say.npcAgainst(name) });
      lines.push(this.say.npcBeaten(name, total, answer.characterName, answer.total));
    }
    this.tellGm(...lines);
    return lines.join('\n');
  }

  /**
   * One danger for several at once: everyone named makes the saving throw, all of them at the same time, and takes what
   * comes of it. The damage is rolled once. In a fight anybody in it can be named; without a name it is the whole party.
   */
  async gmHazard(input: { source: string; who?: readonly string[]; ability: Ability; dc: number; damage?: { dice: string; type: DamageType; half?: boolean }; condition?: ConditionId }): Promise<string> {
    const { source, who, ability, dc, damage, condition } = input;
    if (!damage && !condition) throw new GameError('Say what a failed save does: damage, a condition or both');
    // A bare number is damage as well; only what is neither is refused.
    const diced = damage !== undefined && rollDice(damage.dice, { die: () => 1 }).terms.length > 0;
    const enc = this.encounter;
    if (!enc || enc.over) {
      const rolled = damage && (diced ? this.rollDice('GM', damage.dice, source).result.total : Number(damage.dice));
      const { rolls } = await this.groupRoll(
        {
          kind: 'save',
          ability,
          dc,
          reason: source,
          onFail: { ...(damage ? { damage: { dice: String(Math.max(0, rolled!)), type: damage.type, ...(damage.half ? { half: true } : {}) } } : {}), ...(condition ? { condition } : {}) },
        },
        'each',
        who?.length ? who : undefined,
      );
      return rolls.map((event) => `${event.characterName}: ${event.total}, ${event.success ? 'SUCCESS' : 'FAILURE'}`).join('\n');
    }
    this.noRollOwed();
    const targetIds = (who?.length ? who : this.party.map((character) => character.id)).map((name) => this.inFight(name).id);
    this.remember();
    const report: CombatReport = { lines: [] };
    this.exchange(
      (rng, decisions) => strikeArea(enc, { source, targetIds, ability, dc, ...(damage ? { damage } : {}), ...(condition ? { condition } : {}) }, rng, decisions),
      (result) => {
        this.record(result.encounter, result.events, report);
        this.advance(report);
      },
      { report, actor: source },
    );
    return report.lines.join('\n') || source;
  }

  /** Whoever of the fight that is going on has this id or this name. */
  private inFight(who: string): Combatant {
    const enc = this.encounter;
    if (!enc || enc.over) throw new GameError('There is no fight going on');
    const wanted = who.trim().toLowerCase();
    const target = Object.values(enc.combatants).find((c) => !c.gone && (c.id === who || c.name.toLowerCase() === wanted));
    if (!target) throw new GameError(`Nobody in the fight is called "${who}". In the fight: ${enc.order.map((id) => enc.combatants[id]!.name).join(', ')}`);
    return target;
  }

  /** The story gives a character a condition with no roll about it. Returns one line for the GM. */
  giveCondition(id: string, condition: ConditionId, hours: number, reason: string): string {
    if (this.inCombat) return this.gmAdjust(id, { addCondition: condition });
    const character = structuredClone(this.character(id));
    const { name } = character.build;
    const ends = spanOf(hours);
    if (!afflict(character, sheetOf(character, this.content), { id: condition, source: reason, ends })) throw new GameError(`${name} is immune to the ${title(condition)} condition or has it already`);
    this.put(character);
    const text = this.say.afflicted(name, this.say.term(condition), reason, ends);
    this.note(character, 'condition', text);
    this.emit('party');
    return text;
  }

  /** An ability check rolled at once, with nobody asked. */
  abilityCheck(input: CheckInput): AbilityCheckEvent {
    let event: AbilityCheckEvent | undefined;
    this.rollCheck(input, (made) => (event = made), { unattended: true });
    return event!;
  }

  /**
   * The whole party makes the same check or saving throw, outside a fight: every character that can still act, each
   * with its own numbers. Each player rolls their own die, all of them at the same time; a character nobody is there for is rolled at once. With `take`, the one roll that stands for
   * the group: its lowest or its highest total.
   */
  async groupRoll(input: { kind: 'check'; skill?: Skill; ability?: Ability; dc: number; mode?: CheckInput['mode']; reason?: string } | { kind: 'save'; ability: Ability; dc: number; mode?: CheckInput['mode']; reason?: string; onFail?: SaveConsequence }, take: 'each' | 'lowest' | 'highest' = 'each', who?: readonly string[]): Promise<{
    rolls: Array<AbilityCheckEvent | SavingThrowEvent>;
    taken?: AbilityCheckEvent | SavingThrowEvent;
  }> {
    this.outsideCombat('A roll for the whole party');
    const wanted = who && new Set(who.map((name) => this.character(name).id));
    const rolling = this.party.filter((character) => !character.dead && (!wanted || wanted.has(character.id)));
    if (rolling.length === 0) throw new GameError('There is nobody left to roll');
    const { kind, ...asked } = input;
    const rolls = await this.inTurn<Array<AbilityCheckEvent | SavingThrowEvent>>((resolve, fail) => {
      const each = rolling.map(({ id: characterId }) => new Promise<AbilityCheckEvent | SavingThrowEvent>((done, refuse) => {
        const options = { fail: refuse, together: true as const };
        if (kind === 'save') this.rollSave({ ...asked, ability: input.ability!, characterId }, done, options);
        else this.rollCheck({ ...(asked as Omit<CheckInput, 'characterId'>), characterId }, done, options);
      }));
      Promise.all(each).then(resolve, fail);
    });
    if (take === 'each') return { rolls };
    const sorted = [...rolls].sort((a, b) => a.total - b.total);
    const taken = take === 'lowest' ? sorted[0]! : sorted.at(-1)!;
    this.log.append({ type: 'narration', text: this.say.groupRoll(take, taken.characterName, taken.total, taken.dc, taken.success) });
    return { rolls, taken };
  }

  /** An ability check its player rolls: it waits for them when they are at the table. */
  askAbilityCheck(input: CheckInput): Promise<AbilityCheckEvent> {
    return this.inTurn((resolve, fail) => this.rollCheck(input, resolve, { fail }));
  }

  private rollCheck(input: CheckInput, done: (event: AbilityCheckEvent) => void, options: { fail?: (error: unknown) => void; unattended?: boolean; together?: true }): void {
    const { characterId, reason, tool, ...asked } = input;
    const check = { ...asked, ...(tool ? { tool: this.toolNamed(tool) } : {}) };
    const { id } = this.character(characterId);
    // A check is something a character sets out to do: there is a moment for a friend's Guidance before it.
    const aid: GivenAid[] = [];
    const work = (rng: Rng, decisions: Decisions) => characterCheck(this.character(id), this.content, { ...check, aid, ...(reason ? { source: reason } : {}) }, rng, decisions);
    this.exchange(work, (result) => done(this.logCheck(this.character(id), result, reason)), { ...options, aid });
  }

  /**
   * The spells that could help the roll the game waits for, by who can cast
   * them now: Guidance before a check, Bless before a save the character saw
   * coming. Nothing in a fight, where those spells run as effects, and nothing
   * once the die is rolled.
   */
  rollHelp(characterId?: string): RollHelp[] {
    const owed = this.owedBy(characterId);
    if (!owed?.aid || this.inCombat || (owed.request.kind !== 'check' && owed.request.kind !== 'save')) return [];
    return rollHelp(partyAtRest(this.party, this.content, undefined, this.rules), owed.request.kind, owed.aid.map((given) => given.spell));
  }

  /** A character casts a spell on the roll the game waits for: the spell is paid for and told like any other, and its die goes into the roll. */
  helpRoll(casterId: string, spell: string, slotLevel?: number, rollerId?: string): void {
    const owed = this.owedBy(rollerId);
    const help = this.rollHelp(rollerId).find((entry) => entry.casterId === casterId && entry.spell === spell);
    if (!owed?.aid || !help) throw new RuleError('invalid-option', `${title(spell)} cannot help a roll right now`);
    const level = slotLevel ?? help.slotLevels[0];
    this.atRest({ type: 'cast', actorId: casterId, spell, targets: [owed.request.characterId], ...(level !== undefined ? { slotLevel: level } : {}) }, undefined, true);
    owed.aid.push({ spell, label: `${help.name} (${this.character(casterId).build.name})`, dice: ROLL_AIDS[spell]!.dice });
    owed.again();
  }

  /** A tool as the GM named it: "thieves-tools" or "Thieves' Tools". A name nobody knows goes on as it is, for the rules to refuse. */
  private toolNamed(name: string): string {
    const plain = (text: string): string => slug(text.replace(/['’]/g, ''));
    const wanted = plain(name);
    return TOOLS.find((index) => index === wanted || plain(this.content.itemName?.(index) ?? '') === wanted) ?? name;
  }

  private logCheck(character: Character, result: SheetCheckResult, reason: string | undefined): AbilityCheckEvent {
    // Tactical Mind spent a use of Second Wind, a Bardic Inspiration die was rolled, or Heroic Inspiration was spent.
    this.keep(character, result.character);
    return this.log.append({
      type: 'ability_check',
      characterId: character.id,
      characterName: character.build.name,
      ability: result.ability,
      ...(result.skill ? { skill: result.skill } : {}),
      ...(result.tool ? { tool: result.tool } : {}),
      ...(reason ? { reason } : {}),
      mode: result.mode,
      rolls: result.rolls,
      natural: result.natural,
      modifier: result.modifier,
      extra: result.extra,
      advantage: result.advantage,
      disadvantage: result.disadvantage,
      total: result.total,
      dc: result.dc,
      success: result.success,
    }) as AbilityCheckEvent;
  }

  /** A saving throw rolled at once, with nobody asked. */
  savingThrow(input: SaveInput): SavingThrowEvent {
    let event: SavingThrowEvent | undefined;
    this.rollSave(input, (made) => (event = made), { unattended: true });
    return event!;
  }

  /** A saving throw its player rolls: it waits for them when they are at the table. */
  askSavingThrow(input: SaveInput): Promise<SavingThrowEvent> {
    return this.inTurn((resolve, fail) => this.rollSave(input, resolve, { fail }));
  }

  private rollSave(input: SaveInput, done: (event: SavingThrowEvent) => void, options: { fail?: (error: unknown) => void; unattended?: boolean; together?: true }): void {
    const { characterId, reason, poison, ability, dc, ...rest } = input;
    const { id } = this.character(characterId);
    const ready = poison === undefined ? undefined : this.poison(poison);
    const save = ready ? { ability: ready.ability, dc: ready.dc, onFail: ready.onFail } : { ability, dc };
    if (save.ability === undefined || save.dc === undefined) throw new GameError('A saving throw needs an ability and a DC, or a ready poison');
    if (rest.onFail) this.outsideCombat('A saving throw with a consequence');
    const source = reason ?? ready?.name;
    const { foreseen, ...told } = rest;
    // Only a save the character saw coming leaves a moment for a friend's Bless.
    const aid: GivenAid[] | undefined = foreseen ? [] : undefined;
    const asked = { ...told, ...save, ability: save.ability, dc: save.dc, ...(source ? { source } : {}), ...(aid ? { aid } : {}) };
    const work = (rng: Rng, decisions: Decisions) => characterSave(this.character(id), this.content, asked, rng, decisions);
    this.exchange(work, (result) => done(this.logSave(this.character(id), result, source)), { ...options, ...(aid ? { aid } : {}) });
  }

  /** A poison of the rules by name. One that waits for midnight has no saving throw to roll now. */
  private poison(name: string, waits = false): PoisonDef {
    const poison = this.content.poison?.(name);
    if (!poison) throw new GameError(`"${name}" is not an SRD poison. Give the ability, the DC and on_fail yourself.`);
    if (poison.onFail.delayed && !waits) throw new GameError(`${poison.name} does nothing until midnight: no saving throw is rolled for it now`);
    this.outsideCombat('A poison');
    return poison;
  }

  /**
   * A poison that does nothing until midnight goes into the character
   * without a roll, and nothing at the table shows it: the party's next Long
   * Rest asks for the save, unless the Poisoned condition is ended first.
   * Returns undefined for any other poison, which a saving throw settles.
   */
  poisonThatWaits(characterId: string, name: string): { poison: PoisonDef; characterName: string; taken: boolean } | undefined {
    const poison = this.poison(name, true);
    if (!poison.onFail.delayed) return undefined;
    const result = lieInWait(this.character(characterId), this.content, { ability: poison.ability, dc: poison.dc, onFail: poison.onFail, source: poison.name });
    this.put(result.character);
    return { poison, characterName: result.character.build.name, taken: result.taken };
  }

  /** What the party carries that its players do not know of: a line each, for the GM alone. */
  get hiddenPoisons(): Array<{ characterName: string; source: string }> {
    return this.party.flatMap((character) => (character.conditions ?? []).filter((condition) => condition.latent).map((condition) => ({ characterName: character.build.name, source: condition.source })));
  }

  private logSave(character: Character, result: SheetSaveResult, reason: string | undefined): SavingThrowEvent {
    // A Bardic Inspiration die, Dark One's Own Luck or Heroic Inspiration was spent, or the save had a consequence.
    this.keep(character, result.character);
    const event = this.log.append({
      type: 'saving_throw',
      characterId: character.id,
      characterName: character.build.name,
      ability: result.ability,
      ...(reason ? { reason } : {}),
      mode: result.mode,
      rolls: result.rolls,
      natural: result.natural,
      modifier: result.modifier,
      extra: result.extra,
      advantage: result.advantage,
      disadvantage: result.disadvantage,
      total: result.total,
      dc: result.dc,
      success: result.success,
      ...(result.outcome ? { outcome: result.outcome } : {}),
    }) as SavingThrowEvent;
    this.noteOutcome(result, reason);
    return event;
  }

  /** What a saving throw's consequence did, in the character's own record. */
  private noteOutcome({ character, outcome }: SheetSaveResult, reason: string | undefined): void {
    const name = character.build.name;
    const { damage, condition, also = [], played, exhaustion } = outcome ?? {};
    if (exhaustion) this.note(character, 'condition', this.say.exhaustion(name, exhaustion.level, reason, exhaustion.dead));
    if (damage) this.note(character, 'damage', this.say.hurt(name, damage.taken, reason ?? (damage.type ? this.say.term(damage.type) : this.say.harm), damage.dead ? 'dead' : damage.down ? 'down' : undefined, damage.hp), damage.taken);
    const given = [...(condition?.applied ? [condition.id] : []), ...also].map(this.say.term);
    if (given.length > 0 && condition) this.note(character, 'condition', this.say.afflicted(name, given.join(', '), reason, condition.ends));
    if (played) this.note(character, played.damage > 0 ? 'damage' : 'condition', this.say.playedOut(name, played.conditions.map(this.say.term).join(', '), played.rounds, played.damage, reason, played.dead ? 'dead' : played.down ? 'down' : undefined, played.hp), played.damage);
  }

  /** The GM ends a condition the story has cured. Returns one line for the GM. */
  endCondition(id: string, condition: ConditionId | 'curse', reason?: string): string {
    this.outsideCombat('Ending a condition by hand');
    const character = structuredClone(this.character(id));
    // The story lifts what curses the character: every curse on it, and its bond with a cursed item.
    const lifted = condition === 'curse' ? liftCurses(character, this.content) : undefined;
    if (lifted?.length === 0) throw new GameError(`${character.build.name} bears no curse and is bound to no cursed item`);
    if (!lifted && relieve(character, (held) => held.id === condition).length === 0) throw new GameError(`${character.build.name} does not have the ${title(condition)} condition`);
    this.put(character);
    const text = lifted ? `${this.say.uncursed(character.build.name, lifted.join(', '))}${reason ? ` (${reason})` : ''}` : this.say.relieved(character.build.name, this.say.term(condition), reason);
    this.note(character, 'condition', text);
    this.emit('party');
    return text;
  }

  /* ------------------------------ between fights ------------------------------ */

  /** Damage from a trap, a fall or another hazard. Returns one line for the GM. */
  damage(id: string, amount: number, reason: string, type?: DamageType): string {
    this.outsideCombat('Damage outside the turn order');
    const character = this.character(id);
    const result = hurt(character, this.content, amount, type);
    this.put(result.character);
    const text = this.say.hurt(character.build.name, result.taken, reason, result.character.dead ? 'dead' : result.down ? 'down' : undefined, result.character.hp);
    this.note(result.character, 'damage', text, result.taken);
    this.emit('party');
    return text;
  }

  heal(id: string, amount: number, reason: string): string {
    this.outsideCombat('Healing outside the turn order');
    const character = this.character(id);
    if (bears(character, 'noHealing')) throw new GameError(`${character.build.name} regains no Hit Points while cursed (${character.curses!.map((curse) => CURSES[curse.id].name).join(', ')}): Remove Curse, Greater Restoration or end_condition with "curse" lifts it first`);
    const result = mend(character, this.content, amount);
    this.put(result.character);
    const text = this.say.healed(character.build.name, result.healed, reason, result.character.hp);
    this.note(result.character, 'healing', text, result.healed);
    this.emit('party');
    return text;
  }

  /**
   * The story brings a dead character back, once the price the GM set is paid: alive with 1 Hit Point, as Raise Dead
   * leaves one. Spells the players cast themselves are not asked about here.
   */
  revive(id: string, reason: string): string {
    this.outsideCombat('Raising the dead');
    const character = this.character(id);
    if (!character.dead) throw new GameError(`${character.build.name} is not dead`);
    if (this.settings.fallen === 'new-character') {
      throw new GameError(`At this table the dead stay dead: the player of ${character.build.name} joins with a new character. Only a spell the players cast themselves raises anyone`);
    }
    const next = raiseDead(character);
    this.put(next);
    const text = this.say.revived(character.build.name, reason);
    this.note(next, 'healing', text, next.hp);
    // The dead earn nothing, so it makes up here for what the others gained meanwhile.
    this.catchUp(next);
    this.emit('party');
    return text;
  }

  /**
   * Splits Experience Points evenly among the living characters, times what the table multiplies every gain by.
   * Every gain comes through here: a fight's, a scenario reward's, what the GM awards.
   */
  awardXp(total: number, reason: string): string {
    const living = this.party.filter((character) => !character.dead);
    if (living.length === 0) throw new GameError('There is nobody left to earn Experience Points');
    const times = this.settings.xpMultiplier;
    const each = Math.floor((total * times) / living.length);
    const ready: string[] = [];
    for (const character of living) {
      const next = { ...structuredClone(character), xp: character.xp + each };
      this.put(next);
      this.note(next, 'xp', this.say.gainedXp(character.build.name, each, reason), each);
      if (canLevelUp(next)) ready.push(character.build.name);
    }
    this.emit('party');
    const multiplied = times !== 1 ? ` (this table's XP multiplier of ×${times} is already in that number)` : '';
    return `Each of ${living.length} characters earns ${each} XP${multiplied}.${ready.length > 0 ? ` Ready to level up: ${ready.join(', ')}.` : ''}`;
  }

  /**
   * Binds a character to a magic item, or ends the bond. By the book the
   * bond forms over the next Short Rest; a table can have it at once.
   */
  attune(id: string, item: string, on: boolean): void {
    this.outsideCombat('Attunement');
    const character = structuredClone(this.character(id));
    attune(character, item, on, this.content, this.settings.attunement === 'anytime' ? 'now' : 'rest');
    this.put(character);
    const name = itemTitle(item, this.content);
    const say = !on ? this.say.unattuned : character.attuned?.includes(item) ? this.say.attuned : this.say.attuning;
    this.note(character, 'equip', say(character.build.name, name));
    this.emit('party');
  }

  /** So many of a thing, by the name its players know it by: "2 x Potion of Healing". */
  private counted(item: { index: string; count: number; base?: string }): string {
    return `${item.count} x ${itemTitle(item, this.content)}`;
  }

  /** What changes how a counter and its prices look at this table. */
  private get counting(): { components: boolean; silver: boolean } {
    return { components: this.settings.spellComponents, silver: this.settings.silver };
  }

  /** A sum somebody named, in coins this table counts. */
  private counts(gp: number): number {
    if (coins(gp) !== gp && Math.abs(coins(gp) - gp) > 1e-6) throw new GameError('The smallest coin is a Silver Piece: 0.1 GP');
    if (!this.settings.silver && !Number.isInteger(gp)) throw new GameError('This table counts whole GP only');
    return coins(gp);
  }

  giveItems(id: string, items: Array<{ index: string; count: number; base?: string }>, gp = 0, from?: string, weighed = true): string {
    gp = this.counts(gp);
    const character = structuredClone(this.character(id));
    if (items.length === 0 && gp === 0) throw new GameError('Nothing to give: name at least one item, or an amount of GP');
    for (const item of items) {
      if (!knownItem(item.index)) throw new GameError(`"${item.index}" is neither SRD equipment nor an SRD magic item`);
      if (BARE_SCROLLS.includes(item.index)) throw new GameError(`A Spell Scroll bears one spell: give "${SPELL_SCROLL}" with the index of the spell in "base", such as "magic-missile"`);
      const kinds = kindsOf(item.index);
      if (kinds.length > 0) throw new GameError(`"${item.index}" comes in several kinds: give one of ${kinds.join(', ')}`);
    }
    // "Potions of Healing" in the rule data is the plain Potion of Healing in a pack.
    items = items.map((item) => ({ ...item, index: itemIndex(item.index) }));
    // Coins that are spent have to be there.
    if (character.gp + gp < 0) throw new GameError(`${character.build.name} has only ${coinsText(character.gp)}`);
    const giver = from === undefined ? undefined : structuredClone(this.character(from));
    // A magic item made from a plain piece is that piece: the one the giver holds, or the kind the taker fights in.
    items = items.map((item) => (giver ? this.heldBy(giver, item) : asCarried(character, item, this.content)));
    if (giver) this.handOver(character, giver, items, gp);
    addItems(character.inventory, items);
    character.gp = coins(character.gp + gp);
    if (weighed) this.mustCarry(character);
    if (giver) this.put(giver);
    this.put(character);
    // In a fight the combatant keeps the count of what it can use.
    const fighting = this.encounter?.combatants[character.id];
    if (this.encounter && fighting) {
      handIn(fighting, items, gp);
      this.setEncounter(this.encounter);
    }
    const parts = [...items.map((item) => this.counted(item)), ...(gp !== 0 ? [coinsText(gp)] : [])];
    const text = giver
      ? this.say.handedOver(giver.build.name, character.build.name, parts.join(', '))
      : gp < 0
        ? this.say.paid(character.build.name, -gp, parts.slice(0, -1).join(', '))
        : this.say.received(character.build.name, parts.join(', '));
    this.note(character, 'items', text, undefined, giver && 'hand');
    this.emit('party');
    return text;
  }

  /**
   * The Game Master takes back what should not have been given: equipment out of a pack, coins out of a purse.
   * Everything has to be there, or nothing is taken. Not in a fight.
   */
  takeItems(id: string, items: ReadonlyArray<{ index: string; count: number; base?: string }>, gp = 0): string {
    this.outsideCombat('Taking items back');
    gp = this.counts(gp);
    const character = structuredClone(this.character(id));
    const name = character.build.name;
    if (items.length === 0 && gp === 0) throw new GameError('Say what to take back: items, coins or both');
    if (character.gp < gp) throw new GameError(`${name} has only ${coinsText(character.gp)}`);
    const taken = items.map((item) => this.heldBy(character, item));
    for (const item of taken) {
      const held = character.inventory.find((entry) => itemKey(entry) === itemKey(item));
      if (!held || held.count < item.count) throw new GameError(`${name} has ${held && held.count > 0 ? `only ${held.count} x` : 'no'} ${itemKey(item)}`);
      held.count -= item.count;
    }
    character.inventory = character.inventory.filter((entry) => entry.count > 0);
    character.gp = coins(character.gp - gp);
    // What is no longer in the pack is no longer worn, and the bond with it is gone.
    settleGear(character, this.content);
    this.put(character);
    const text = this.say.takenBack(name, [...taken.map((item) => this.counted(item)), ...(gp !== 0 ? [coinsText(gp)] : [])].join(', '));
    this.note(character, 'items', text);
    this.emit('party');
    return text;
  }

  /** A player in the GM's seat takes Experience Points back from a character: a reward given by mistake. A level already taken stays. */
  takeXp(id: string, xp: number): string {
    const character = structuredClone(this.character(id));
    const taken = Math.min(xp, character.xp);
    character.xp -= taken;
    this.put(character);
    const text = this.say.xpTakenBack(character.build.name, taken);
    this.note(character, 'xp', text, -taken);
    this.emit('party');
    return text;
  }

  /** A thing of the story's own, with a name and a note and no rules: a letter, a key, a keepsake. */
  giveStoryItem(id: string, name: string, note?: string): string {
    const character = structuredClone(this.character(id));
    const taken = new Set([...this.characters.values()].flatMap((member) => member.inventory.map((item) => item.index)));
    let number = 1;
    while (taken.has(`found-s${number}`)) number += 1;
    addItems(character.inventory, [{ index: `found-s${number}`, count: 1, name: name.trim(), gp: 0, ...(note?.trim() ? { note: note.trim() } : {}) }]);
    this.put(character);
    const text = this.say.received(character.build.name, name.trim());
    this.note(character, 'items', text);
    this.emit('party');
    return text;
  }

  /* ------------------------------ sellers ------------------------------ */

  private keepShops(shops: Shops): void {
    this.shops = shops;
    this.store.set(SHOPS_KEY, shops);
    this.emit('shop');
  }

  /** The seller whose wares are laid out. */
  private get openShop(): Shop | undefined {
    return this.shops.known.find((shop) => shop.id === this.shops.open);
  }

  /** The wares the players see, and what the seller pays for theirs; null while no seller shows any. */
  shopView(): ShopView | null {
    const shop = this.openShop;
    return shop && !this.inCombat ? shopView(shop, this.party, this.content, this.counting) : null;
  }

  /** One line for the GM while a seller's wares are laid out. */
  shopBrief(): string | undefined {
    const shop = this.openShop;
    return shop && !this.inCombat ? briefShop(shop, waresOf(shop, this.content, this.counting)) : undefined;
  }

  /** The party has walked away, rests or fights: the wares are put away. The seller keeps them for the next time. */
  private leaveShop(): void {
    if (this.shops.open !== null) this.keepShops({ ...this.shops, open: null, idle: 0 });
  }

  /** A shop nobody trades in closes by itself after a few GM turns, should the GM not say that the party left. */
  private ageShop(): void {
    if (this.shops.open === null) return;
    const idle = this.shops.idle + 1;
    if (idle >= SHOP_WAITS) this.leaveShop();
    else {
      this.shops = { ...this.shops, idle };
      this.store.set(SHOPS_KEY, this.shops);
    }
  }

  /**
   * A seller lays out wares. The GM names the seller and what kind of seller
   * it is; the plain wares follow from the kind, and the special ones are
   * drawn for the party's level the first time and stay with the seller.
   * Asking again for a seller the party knows shows the same wares, at
   * another price where `prices` says so. `closed` puts them away.
   */
  showWares(seller: string, options: { kind?: ShopKind; prices?: ShopPrices; closed?: boolean } = {}): string {
    const name = seller.trim();
    if (!name) throw new GameError('A seller needs a name');
    const known = this.shops.known.find((shop) => sellerKey(shop.seller) === sellerKey(name));
    if (options.closed) {
      if (known && this.shops.open === known.id) this.leaveShop();
      this.tellGm(this.say.gmWaresAway(known?.seller ?? name));
      return `${known?.seller ?? name} has put the wares away: nothing is bought or sold until show_wares lays them out again.`;
    }
    this.outsideCombat('Trading');
    if (this.party.length === 0) throw new GameError('There is nobody to trade with the seller yet');
    const kind = options.kind ?? known?.kind;
    if (!kind) throw new GameError(`${name} is a new seller: say in kind what kind of seller it is`);
    const tier = partyTier(this.party);
    // A seller the party has outgrown, or one who took up another trade, has new special wares.
    const stocked = known && known.kind === kind && known.tier === tier;
    const shop: Shop = {
      id: known?.id ?? `s${this.shops.next}`,
      seller: known?.seller ?? name,
      kind,
      prices: options.prices ?? known?.prices ?? 'fair',
      tier,
      // What the GM put on the counter stays there when the rest is drawn anew.
      special: stocked ? known.special : [...drawSpecial(kind, tier, this.party, this.content, this.rng), ...(known?.special.filter((piece) => piece.set) ?? [])],
      ...(known?.asked ? { asked: known.asked } : {}),
      ...(known?.gone ? { gone: known.gone } : {}),
      ...(known?.added ? { added: known.added } : {}),
      ...(kind === 'peddler' ? { carried: stocked && known.carried ? known.carried : drawCarried(this.rng) } : {}),
    };
    const others = this.shops.known.filter((other) => other.id !== shop.id);
    this.keepShops({ next: this.shops.next + (known ? 0 : 1), open: shop.id, idle: 0, known: [...others, shop].slice(-SHOPS_KEPT) });
    this.tellGm(this.say.gmWares(shop.seller, waresOf(shop, this.content, this.counting).length));
    const purses = this.party.filter((character) => !character.dead).map((character) => `${character.build.name} ${coinsText(character.gp)}`);
    return describeShop(shop, waresOf(shop, this.content, this.counting), purses.join(', ') || 'nobody is alive to pay');
  }

  /**
   * A player in the GM's seat rearranges the counter that is laid out: takes a ware off it, puts something on it,
   * or has the seller ask another price. Buying goes by what stands there from then on.
   */
  stockShop(ware: string, change: { price?: number; count?: number; remove?: boolean }): string {
    this.outsideCombat('Trading');
    const shop = this.openShop;
    if (!shop) throw new GameError('No seller has wares laid out: nothing is bought or sold until show_wares names a seller');
    const wares = waresOf(shop, this.content, this.counting);
    const alike = wares.filter((entry) => saidOf(ware, entry));
    const there = alike.find((entry) => saidOf(ware, entry) === 'key') ?? (alike.length === 1 ? alike[0] : undefined);
    if (change.remove) {
      if (!there) throw new GameError(`${shop.seller} does not sell "${ware}"`);
      this.restock(withoutWare(shop, there));
      return this.say.wareGone(shop.seller, there.name);
    }
    if (alike.length > 1 && !there) throw new GameError(`${shop.seller} has several of "${ware}": say which, ${alike.map((entry) => entry.key).join(' or ')}`);
    if (change.price !== undefined) this.counts(change.price);
    const piece = there ?? this.newWare(ware, change.price);
    const next = withWare(shop, piece, change);
    this.restock(next);
    const { name, price, left } = waresOf(next, this.content, this.counting).find((entry) => entry.key === itemKey(piece))!;
    return this.say.wareSet(shop.seller, name, price, left);
  }

  private restock(next: Shop): void {
    this.keepShops({ ...this.shops, idle: 0, known: this.shops.known.map((other) => (other.id === next.id ? next : other)) });
  }

  /** A thing of the rules on its way to a counter; a magic item is made from a piece somebody of the party can use. */
  private newWare(ware: string, price: number | undefined): { index: string; base?: string } {
    // A Spell Scroll is named with its spell: "spell-scroll:fireball".
    const scroll = itemRef(ware);
    if (scroll.index === SPELL_SCROLL) {
      if (!scrollOf(scroll, this.content)) throw new GameError(`A Spell Scroll for sale names its spell: "${SPELL_SCROLL}:magic-missile"`);
      return scroll;
    }
    const index = itemIndex(ware);
    if (!knownItem(index)) throw new GameError(`"${ware}" is neither SRD equipment nor an SRD magic item`);
    const kinds = kindsOf(index);
    if (kinds.length > 0) throw new GameError(`"${ware}" comes in several kinds: give one of ${kinds.join(', ')}`);
    const buyer = this.party.find((character) => !character.dead);
    const piece = buyer ? asCarried(buyer, { index }, this.content, { companions: this.party }) : { index };
    if (price === undefined && worthOf(piece, this.content) === undefined) throw new GameError(`"${ware}" has no price in the rules: say what it costs`);
    return piece;
  }

  /** The open shop and the character who trades there, or why there is no trading now. */
  private atCounter(characterId: string, what: string): { shop: Shop; character: Character } {
    this.outsideCombat('Trading');
    const shop = this.openShop;
    if (!shop) throw new GameError('No seller has wares laid out: nothing is bought or sold until show_wares names a seller');
    const character = structuredClone(this.character(characterId));
    this.mayAct(character, what);
    return { shop, character };
  }

  /** A trade is done: the seller's stock and the party's bags are told anew, and the shop stays open a while longer. */
  private traded(shop: Shop, character: Character, text: string): string {
    this.put(character);
    this.shops = { ...this.shops, idle: 0, known: this.shops.known.map((other) => (other.id === shop.id ? shop : other)) };
    this.store.set(SHOPS_KEY, this.shops);
    this.note(character, 'items', text, undefined, 'trade');
    // The table hears of the bags and, with them, of the counter.
    this.emit('party');
    return text;
  }

  /**
   * A character buys from the seller whose wares are laid out, at the listed
   * price. `ware` is the ware's key; a magic item made from a plain piece may
   * be named by its index alone when the seller has only one such.
   */
  buy(characterId: string, ware: string, count = 1): string {
    const { shop, character } = this.atCounter(characterId, 'buy anything');
    const alike = waresOf(shop, this.content, this.counting).filter((entry) => saidOf(ware, entry));
    const wanted = alike.find((entry) => saidOf(ware, entry) === 'key') ?? (alike.length === 1 ? alike[0] : undefined);
    if (!wanted) throw new GameError(`${shop.seller} does not sell "${ware}"${alike.length > 1 ? `: say which, ${alike.map((entry) => entry.key).join(' or ')}` : ''}`);
    if (!Number.isInteger(count) || count < 1) throw new GameError('Buy one or more');
    if (wanted.left !== undefined && wanted.left < count) throw new GameError(`${shop.seller} has only ${wanted.left} x ${wanted.name}`);
    const cost = coins(wanted.price * count);
    if (character.gp < cost) throw new GameError(`${character.build.name} has only ${coinsText(character.gp)}: ${count} x ${wanted.name} costs ${coinsText(cost)}`);
    addItems(character.inventory, [{ index: wanted.index, count: count * (wanted.bundle ?? 1), ...(wanted.base ? { base: wanted.base } : {}) }]);
    character.gp = coins(character.gp - cost);
    this.mustCarry(character);
    const special = shop.special.map((piece) => (itemKey(piece) === wanted.key ? { ...piece, left: piece.left - count } : piece));
    const pieces = `${count * (wanted.bundle ?? 1)} x ${wanted.name}`;
    return this.traded({ ...shop, special }, character, this.say.bought(character.build.name, shop.seller, pieces, cost));
  }

  /**
   * A character sells something it carries to the seller whose wares are laid
   * out, for half the rulebook's price. What it has on, is attuned to or made
   * for a day is not sold while it is the last one.
   */
  sell(characterId: string, item: string, count = 1): string {
    const { shop, character } = this.atCounter(characterId, 'sell anything');
    const { held, key, name } = this.inBag(character, item);
    if (!Number.isInteger(count) || count < 1) throw new GameError('Sell one or more');
    if (held.count < count) throw new GameError(`${character.build.name} has only ${held.count} x ${name}`);
    const kept = held.count === count ? keptFromSale(character, key, this.content) : undefined;
    if (kept) throw new GameError(`${character.build.name} ${kept === 'worn' ? `has ${name} on: it comes off first` : kept === 'attuned' ? `is attuned to ${name}: the bond ends first` : `made ${name} to last a day: nobody buys it`}`);
    const each = paidFor(held, this.content, this.settings.silver);
    if (each <= 0) throw new GameError(`${shop.seller} pays nothing for ${name}: it is worth too little`);
    held.count -= count;
    character.inventory = character.inventory.filter((entry) => entry.count > 0);
    character.gp = coins(character.gp + each * count);
    // What is no longer in the bag keeps no charges and no stored spells.
    settleGear(character, this.content);
    return this.traded(shop, character, this.say.sold(character.build.name, shop.seller, `${count} x ${name}`, coins(each * count)));
  }

  /** The bag entry a player means: by its key, or by index or name when only one entry has it. */
  private inBag(character: Character, item: string): { held: InventoryItem; key: string; name: string } {
    const titled = (entry: InventoryItem): string => entry.name ?? itemTitle(entry, this.content);
    const said = (entry: InventoryItem) => saidOf(item, { key: itemKey(entry), index: entry.index, name: titled(entry) });
    const alike = character.inventory.filter((entry) => entry.count > 0 && said(entry));
    const held = alike.find((entry) => said(entry) === 'key') ?? (alike.length === 1 ? alike[0] : undefined);
    if (!held) throw new GameError(`${character.build.name} has no "${item}"${alike.length > 1 ? `: say which, ${alike.map(itemKey).join(' or ')}` : ''}`);
    const key = itemKey(held);
    const name = titled(held);
    return { held, key, name };
  }

  /**
   * A player hands something from the bag to a friend with the button on it. What the character has on, is attuned
   * to or made for a day stays while it is the last one: giving a thing away should not undress anyone by surprise.
   */
  handItem(characterId: string, item: string, to: string, count = 1): string {
    this.outsideCombat('Handing something over');
    this.noRollOwed();
    const character = this.character(characterId);
    this.mayAct(character, 'hand anything over');
    if (this.character(to).dead) throw new GameError(`${this.character(to).build.name} is dead and cannot take anything`);
    const { held, key, name } = this.inBag(character, item);
    if (held.count === count && keptFromSale(character, key, this.content)) throw new GameError('What is worn, attuned to or made for a day cannot be handed over');
    if (held.name === undefined) return this.giveItems(to, [{ index: held.index, count, ...(held.base ? { base: held.base } : {}) }], 0, characterId);
    // A find of its own kind, a gem or a letter, is not in the rule data: the piece itself changes hands.
    if (!Number.isInteger(count) || count < 1 || held.count < count) throw new GameError(`${character.build.name} has only ${held.count} x ${name}`);
    const giver = structuredClone(character);
    const taker = structuredClone(this.character(to));
    if (giver.id === taker.id) throw new GameError(`${giver.build.name} cannot hand something to themselves`);
    giver.inventory = giver.inventory.map((entry) => (itemKey(entry) === key ? { ...entry, count: entry.count - count } : entry)).filter((entry) => entry.count > 0);
    const same = taker.inventory.find((entry) => itemKey(entry) === key);
    if (same) same.count += count;
    else taker.inventory.push({ ...held, count });
    this.mustCarry(taker);
    this.put(giver);
    this.put(taker);
    const text = this.say.handedOver(giver.build.name, taker.build.name, `${count} x ${name}`);
    this.note(taker, 'items', text, undefined, 'hand');
    this.emit('party');
    return text;
  }

  /** A player hands coins to a friend, or splits them evenly with everybody alive: what does not divide stays in the giver's purse. */
  handGold(characterId: string, to: string | null, gp: number): string {
    this.outsideCombat('Handing something over');
    this.noRollOwed();
    gp = this.counts(gp);
    const giver = structuredClone(this.character(characterId));
    this.mayAct(giver, 'hand anything over');
    const name = giver.build.name;
    if (to !== null) {
      if (this.character(to).dead) throw new GameError(`${this.character(to).build.name} is dead and cannot take anything`);
      return this.giveItems(to, [], gp, characterId);
    }
    if (giver.gp < gp) throw new GameError(`${name} has only ${coinsText(giver.gp)}`);
    const others = this.party.filter((character) => !character.dead && character.id !== giver.id);
    const shares = others.length + 1;
    const each = this.settings.silver ? Math.floor(Math.round(gp * 10) / shares) / 10 : Math.floor(gp / shares);
    if (others.length === 0 || each <= 0) throw new GameError(`${coinsText(gp)} cannot be split among ${others.length + 1}`);
    giver.gp = coins(giver.gp - each * others.length);
    this.put(giver);
    for (const other of others) this.put({ ...structuredClone(other), gp: coins(other.gp + each) });
    const text = this.say.sharedOut(name, gp, each);
    // Every one of them hears of it: the screen tells of coins by the line that brings them.
    for (const other of others) this.note(other, 'items', text, undefined, 'hand');
    this.emit('party');
    return text;
  }

  /** What a player bought or sold in words, through the GM: every piece goes over the same counter. */
  trade(characterId: string, buys: ReadonlyArray<{ index: string; count?: number; base?: string }>, sells: ReadonlyArray<{ index: string; count?: number; base?: string }>): string {
    if (buys.length === 0 && sells.length === 0) throw new GameError('Nothing to trade: name what is bought or what is sold');
    const key = (item: { index: string; base?: string }): string => (item.base ? `${item.index}:${item.base}` : item.index);
    // Each piece is a deal of its own: one the seller turns down does not undo the others.
    let done = 0;
    const deal = (run: () => string): string => {
      try {
        const line = run();
        done += 1;
        return line;
      } catch (error) {
        if (!(error instanceof GameError)) throw error;
        return `Not done: ${error.message}`;
      }
    };
    // What is sold pays for what is bought.
    const lines = [...sells.map((item) => deal(() => this.sell(characterId, key(item), item.count ?? 1))), ...buys.map((item) => deal(() => this.buy(characterId, key(item), item.count ?? 1)))];
    if (done === 0) throw new GameError(lines.map((line) => line.replace(/^Not done: /, '')).join('\n'));
    return `${lines.join('\n')}\n${this.character(characterId).build.name} now has ${coinsText(this.character(characterId).gp)}.`;
  }

  /* ------------------------------ what the players find ------------------------------ */

  /** A character at 0 Hit Points, or held by a condition that takes its actions, does nothing of its own between fights. */
  private mayAct(character: Character, what: string): void {
    const helpless = cannotAct(character);
    if (helpless) throw new GameError(`${character.build.name} is ${helpless} and cannot ${what}`);
  }

  /** The finds that wait for their player's answer. */
  get pendingFinds(): Find[] {
    return structuredClone(this.finds.waiting);
  }

  /** A find the player did not take is gone once the GM has heard the answer and told on. */
  private ageFinds(): void {
    if (this.finds.waiting.length === 0) return;
    const waiting = this.finds.waiting.map((find) => ({ ...find, told: (find.told ?? 0) + 1 })).filter((find) => find.told < FIND_WAITS);
    this.keepFinds({ ...this.finds, waiting });
  }

  private keepFinds(finds: Finds): void {
    this.finds = finds;
    this.store.set(FINDS_KEY, finds);
  }

  /**
   * A player says their character finds something. The dice say whether it
   * is worth anything, and nothing changes hands: the find waits until the
   * player takes it (`takeFind`). A place gives one find until the next Long
   * Rest, and the party a few between two rests.
   */
  findItem(characterId: string, what: string, place: string): string {
    const character = this.character(characterId);
    if (this.encounter) throw new GameError('Nothing is found in the middle of a fight', 'in-combat');
    this.mayAct(character, 'search for anything');
    const spot = placeKey(place);
    if (!spot || !what.trim()) throw new GameError('A find needs what the character finds and the place');
    if (this.finds.searched.includes(spot)) throw new GameError(`"${place}" has already been searched: nothing more is found there before the party's next Long Rest`);
    if (this.finds.rolls >= FIND_LIMITS[this.settings.finds]) throw new GameError('The party has found enough for now: nothing more turns up before its next rest');
    const reason = this.say.findReason(character.build.name, what);
    const d20 = this.rollDice('GM', '1d20', reason).result.total;
    let rolled = `d20 ${d20}`;
    let tier = findTier(d20);
    if (tier === 'lucky') {
      const second = this.rollDice('GM', '1d20', reason).result.total;
      rolled += `, then ${second}`;
      tier = luckyTier(second);
    }
    const finds: Finds = { ...this.finds, rolls: this.finds.rolls + 1, searched: [...this.finds.searched, spot] };
    if (!tier) {
      this.keepFinds(finds);
      this.tellGm(this.say.gmFoundNothing(character.build.name, place.trim(), d20));
      return `Nothing of use (${rolled}): what ${character.build.name} finds there is worthless, or not there at all. Tell it so; nothing is waiting.`;
    }
    const find: Find = { id: `f${finds.next}`, tier, what: what.trim(), place: place.trim(), gp: 0 };
    if (tier === 'uncommon' || tier === 'rare') find.offers = this.magicItems(tier);
    else find.gp = this.rollDice('GM', FIND_WORTH[tier === 'common' ? 'common' : 'plain'], reason).result.total;
    this.keepFinds({ ...finds, next: finds.next + 1, waiting: [...finds.waiting, find] });
    this.tellGm(this.say.gmFound(character.build.name, find.what, find.id, d20, find.gp, (find.offers ?? []).map((index) => (scrollOf(itemRef(index), this.content) ? itemTitle(itemRef(index), this.content) : (this.content.itemName?.(index) ?? title(index)))), find.tier === 'gear' ? FIND_GEAR_GP : 0));
    return describeFind(find, rolled);
  }

  /** A few magic items of the rules of one rarity, drawn at random. */
  private magicItems(rarity: 'uncommon' | 'rare'): string[] {
    // An item that comes in several kinds is one find among the others: the family is drawn first, then its kind.
    const pool = loadSrd('magic-items')
      .filter((entry) => entry.variant !== true)
      .map((entry) => [entry.index, ...kindsOf(entry.index)].filter((index) => this.content.magicItem?.(index)?.rarity === rarity))
      .filter((family) => family.length > 0);
    const drawn: string[][] = [];
    while (drawn.length < FIND_OFFERS && pool.length > 0) drawn.push(...pool.splice(this.rng.die(pool.length) - 1, 1));
    const offers = drawn.map((family) => (family.length > 1 ? family[this.rng.die(family.length) - 1]! : family[0]!));
    // One find in four has a Spell Scroll of that rarity among its offers: which spell it bears is drawn with it.
    const levels = rarity === 'rare' ? [4, 5] : [2, 3];
    const spells = allSpells().filter((spell) => levels.includes(spell.level));
    if (offers.length > 0 && spells.length > 0 && this.rng.die(SCROLL_FIND_ODDS) === 1) offers[offers.length - 1] = itemKey({ index: SPELL_SCROLL, base: spells[this.rng.die(spells.length) - 1]!.index });
    return offers;
  }

  /**
   * A Wizard copies the spell of a Spell Scroll into its spellbook: two hours
   * and 50 GP for each level of the spell, and an Intelligence (Arcana) check
   * its player rolls. The scroll is gone either way. Throws RestError when
   * this character cannot copy this scroll.
   */
  async copyScroll(id: string, key: string): Promise<Character> {
    this.outsideCombat('Copying a spell into a spellbook');
    this.mayAct(this.character(id), 'copy a spell');
    const { scroll, item, gp, minutes, dc } = copyingScroll(this.character(id), this.content, key);
    const check = await this.askAbilityCheck({ characterId: id, skill: 'arcana', dc, reason: this.say.copyingScroll(scroll.name) });
    // The table went on while the die was out: the scroll has to be there still.
    this.outsideCombat('Copying a spell into a spellbook');
    const next = copyScroll(this.character(id), this.content, key, check.success);
    this.put(next);
    this.note(next, 'items', check.success ? this.say.scrollCopied(next.build.name, scroll.name, gp, minutes / 60) : this.say.scrollSpoiled(next.build.name, item, gp, minutes / 60));
    for (const line of this.passTime(minutes)) this.log.append({ type: 'narration', text: line });
    this.emit('party');
    return this.character(id);
  }

  /**
   * The player takes a find. An ordinary thing or a curiosity goes into the
   * pack under the name the GM gave it, with what it is worth; useful gear and
   * a magic item are a piece of the rules, named by its index.
   */
  takeFind(characterId: string, findId: string, as: { name?: string; note?: string; index?: string } = {}): string {
    const find = this.finds.waiting.find((entry) => entry.id === findId.trim().toLowerCase());
    if (!find) throw new GameError(`No find "${findId}" is waiting`);
    this.mayAct(this.character(characterId), 'take anything');
    let items: InventoryItem[];
    if (find.offers) {
      if (!as.index || !find.offers.includes(as.index)) throw new GameError(`Find ${find.id} is one of: ${find.offers.join(', ')}. Name it in index`);
      // Magic armor or a magic weapon that is found is of a kind someone in the party uses. A Spell Scroll comes with its spell ("spell-scroll:fireball").
      items = [asCarried(this.character(characterId), { ...itemRef(as.index), count: 1 }, this.content, { companions: this.party.filter((member) => !member.dead) })];
    } else if (as.index !== undefined) {
      const gear = findEquipment(itemIndex(as.index));
      if (find.tier !== 'gear') throw new GameError(`Find ${find.id} is not a piece of SRD equipment: give it a name instead of an index`);
      if (!gear) throw new GameError(`"${as.index}" is not SRD equipment`);
      if (gear.costGp > FIND_GEAR_GP) throw new GameError(`${gear.name} costs ${gear.costGp} GP: a find is SRD equipment worth ${FIND_GEAR_GP} GP or less`);
      items = [{ index: gear.index, count: 1 }];
    } else {
      const name = as.name?.trim();
      if (!name) throw new GameError(`Find ${find.id} needs a name`);
      const note = as.note?.trim();
      items = [{ index: `found-${find.id.slice(1)}`, count: 1, name, gp: find.gp, ...(note ? { note } : {}) }];
    }
    const character = structuredClone(this.character(characterId));
    addItems(character.inventory, items);
    this.mustCarry(character);
    this.put(character);
    this.keepFinds({ ...this.finds, waiting: this.finds.waiting.filter((entry) => entry !== find) });
    const text = this.say.received(character.build.name, items.map((item) => (item.name ? `${item.name} (${item.gp} GP)` : this.counted(item))).join(', '));
    this.note(character, 'items', text);
    this.emit('party');
    return text;
  }

  /**
   * Takes what one character hands to another out of the giver's pack and
   * purse. Everything has to be there, or nothing changes hands.
   */
  /** The entry of the giver's pack an item names: a magic item made from a plain piece may be named without the piece when the giver holds only one such. */
  private heldBy<T extends { index: string; base?: string }>(giver: Character, item: T): T {
    const alike = giver.inventory.filter((entry) => entry.index === item.index && entry.count > 0);
    return item.base === undefined && alike.length === 1 && alike[0]!.base ? { ...item, base: alike[0]!.base } : item;
  }

  private handOver(taker: Character, giver: Character, items: ReadonlyArray<{ index: string; count: number; base?: string }>, gp: number): Character {
    if (giver.id === taker.id) throw new GameError(`${giver.build.name} cannot hand something to themselves`);
    if (this.encounter) throw new GameError('Items and coins change hands between fights; in a fight a character uses its own items');
    if (gp < 0) throw new GameError('With "from", gp is what the giver hands over: give a positive amount');
    if (giver.gp < gp) throw new GameError(`${giver.build.name} has only ${coinsText(giver.gp)}`);
    for (const item of items) {
      const held = giver.inventory.find((entry) => itemKey(entry) === itemKey(item));
      if (!held || held.count < item.count) throw new GameError(`${giver.build.name} has ${held && held.count > 0 ? `only ${held.count} x` : 'no'} ${itemKey(item)}`);
      held.count -= item.count;
    }
    giver.inventory = giver.inventory.filter((entry) => entry.count > 0);
    giver.gp = coins(giver.gp - gp);
    // A wand keeps the charges it has spent when it changes hands.
    for (const item of items) passUses(giver, taker, itemKey(item));
    // What is no longer in the pack is no longer worn, and the bond with it is gone.
    settleGear(giver, this.content);
    return giver;
  }

  /** Nobody of the party is left who can do anything. */
  private nobodyActs(): boolean {
    return this.party.every((character) => character.dead || cannotAct(character));
  }

  /**
   * Throws where the scenario being played lets no rest of this kind finish, and says where one can. A party with
   * nobody left who can act does not choose its place: it comes to where it fell, or where it was carried.
   */
  private safeToRest(kind: RestKind): void {
    if (this.waived || !this.scenarioState || this.nobodyActs()) return;
    const { scenario, state } = this.activeScenario();
    const allows = (locationId: string): boolean => {
      const longest = restAt(scenario, locationId, state.flags);
      return longest === 'long' || longest === kind;
    };
    if (allows(state.locationId)) return;
    const name = kind === 'long' ? 'Long Rest' : 'Short Rest';
    const safe = [...new Set(scenario.rests.map((rest) => rest.location))].filter(allows).map((id) => `${this.place(id).name} (${id})`);
    const lesser = kind === 'long' && restAt(scenario, state.locationId, state.flags) === 'short' ? ' A Short Rest can finish here.' : '';
    throw new GameError(
      `No ${name} can finish in ${this.place(state.locationId).name}: in this scenario the party rests only where it is safe.${lesser} ${safe.length > 0 ? `Safe for a ${name} now: ${safe.join(', ')}.` : `No place is safe for a ${name} yet.`}`,
      'waivable',
    );
  }

  /**
   * A Short Rest for the whole party. Each character spends Hit Point Dice
   * while a die would not be wasted, and a Wizard recovers the highest slots
   * Arcane Recovery allows.
   */
  shortRest(before = 0): string[] {
    this.outsideCombat('A Short Rest');
    this.safeToRest('short');
    return this.takeShortRest(before, new Map());
  }

  /** The Short Rest that waits for its players, if any. */
  private resting: RestWait | null = null;

  /**
   * A Short Rest at a table where a player is the GM: each player at the table chooses how many Hit Point Dice their
   * character spends and which spell slots it gets back, all at the same time. The game chooses for the others.
   */
  async askShortRest(before = 0): Promise<string[]> {
    this.outsideCombat('A Short Rest');
    if (this.resting) throw new GameError('A Short Rest already waits for its players');
    this.safeToRest('short');
    const offers = this.party.flatMap((character) => {
      const offer = !character.dead && this.attended(character.id) ? this.restOffer(character) : undefined;
      return offer ? [offer] : [];
    });
    if (offers.length === 0) return this.takeShortRest(before, new Map());
    return new Promise((resolve, fail) => {
      this.resting = { offers, chosen: new Map(), since: Date.now(), finish: (chosen) => {
        try {
          resolve(this.takeShortRest(before, chosen));
        } catch (error) {
          fail(error);
        }
      }, drop: fail };
      this.emit('rest');
    });
  }

  /** What the character could choose, or nothing where there is no choice in it. */
  private restOffer(character: Character): RestOffer | undefined {
    const sheet = sheetOf(character, this.content);
    const { hitDice, slotRecovery } = this.restPlan(character);
    const hpMax = hitPointMaximum(sheet, character.longEffects);
    const left = sheet.level - character.hitDiceSpent;
    const heals = left > 0 && character.hp < hpMax;
    if (!heals && slotRecovery.length === 0) return undefined;
    const recovers = slotRecoveryOf(character, sheet);
    const spent = character.slotsUsed.flatMap((count, index) => (count > 0 && index < SLOT_RECOVERY_MAX_LEVEL ? [{ level: index + 1, count }] : []));
    return {
      characterId: character.id,
      characterName: character.build.name,
      hp: character.hp,
      hpMax,
      hitDie: sheet.hitDie,
      ...(sheet.classes ? { dice: hitDiceOf(sheet).slice(character.hitDiceSpent) } : {}),
      perDie: sheet.abilityModifiers.con,
      hitDiceLeft: heals ? left : 0,
      hitDice,
      ...(slotRecovery.length > 0 && recovers ? { recovery: { feature: recovers.name, budget: slotRecoveryBudget(sheet, recovers), spent, slots: slotRecovery } } : {}),
    };
  }

  /** What the game chooses for a character on a Short Rest: a die for as long as it would not be wasted, and the highest slots. */
  private restPlan(character: Character): Required<ShortRestChoices> {
    const sheet = sheetOf(character, this.content);
    let missing = hitPointMaximum(sheet, character.longEffects) - Math.max(1, character.hp);
    let hitDice = 0;
    for (const die of hitDiceOf(sheet).slice(character.hitDiceSpent)) {
      const average = Math.max(1, die / 2 + 0.5 + sheet.abilityModifiers.con);
      if (missing < average / 2) break;
      missing -= average;
      hitDice += 1;
    }
    return { hitDice, slotRecovery: suggestSlotRecovery(character, this.content) };
  }

  /** The Short Rest that waits: what each character is offered, whom it still waits for and since when. */
  restAsked(): { offers: RestOffer[]; since: number } | null {
    const resting = this.resting;
    return resting && { offers: resting.offers.filter(({ characterId }) => !resting.chosen.has(characterId)), since: resting.since };
  }

  /** A player's choice for the Short Rest that waits. Tried out first, so that what the rules refuse is said at once. */
  chooseRest(characterId: string, choices: Required<ShortRestChoices>): void {
    const resting = this.resting;
    if (!resting?.offers.some((offer) => offer.characterId === characterId) || resting.chosen.has(characterId)) throw new GameError('No Short Rest waits for this character');
    shortRest(this.character(characterId), this.content, { die: () => 1 }, choices);
    resting.chosen.set(characterId, choices);
    if (resting.chosen.size === resting.offers.length) this.settleRest();
    else this.emit('rest');
  }

  /** The Short Rest that waits goes on without those who have not chosen: the game chooses for them. */
  settleRest(): void {
    const resting = this.resting;
    if (!resting) return;
    this.resting = null;
    this.emit('rest');
    resting.finish(resting.chosen);
  }

  /** Somebody left the table: the Short Rest does not wait for the characters nobody is there for. */
  releaseRest(): void {
    const resting = this.resting;
    if (!resting) return;
    resting.offers = resting.offers.filter(({ characterId }) => resting.chosen.has(characterId) || this.attended(characterId));
    if (resting.chosen.size === resting.offers.length) this.settleRest();
    else this.emit('rest');
  }

  /** The Game Master does not wait for the rest of the choices. */
  gmEndRest(): string {
    if (!this.resting) throw new GameError('No Short Rest is waiting');
    this.settleRest();
    return this.say.restGoesOn;
  }

  private takeShortRest(before: number, chosen: ReadonlyMap<string, Required<ShortRestChoices>>): string[] {
    this.leaveShop();
    const passed = this.passTime(before);
    this.keepFinds({ ...this.finds, rolls: 0 });
    const lines: string[] = [];
    for (const character of this.party.filter((c) => !c.dead)) {
      const sheet = sheetOf(character, this.content);
      const { hitDice, slotRecovery } = chosen.get(character.id) ?? this.restPlan(character);
      const rest = shortRest(character, this.content, this.rng, { hitDice, slotRecovery });
      this.put(rest.character);
      // What came back to spend is its own player's to know: the GM hears it, the table's log does not.
      const back = [
        rest.slotsRecovered.length > 0 ? this.say.slotsBack(rest.slotsRecovered, slotRecovery.length > 0 ? slotRecoveryOf(character, sheet)?.name : undefined) : '',
        Object.keys(rest.resourcesRecovered).length > 0 ? this.say.resourcesBack(Object.keys(rest.resourcesRecovered).map(title).join(', ')) : '',
      ];
      // Still hurt and nothing left to spend: said out loud, or the rest reads as one that healed.
      const spentUp = rest.character.hp < hitPointMaximum(sheet, rest.character.longEffects) && rest.character.hitDiceSpent >= sheet.level;
      const told = (own: string[]) =>
        this.say.shortRest(
          character.build.name,
          [
            rest.hitDiceRolls.length > 0 ? this.say.spentHitDice(rest.hitDiceRolls.length, rest.hpRegained) : '',
            spentUp ? this.say.noHitDice : '',
            ...own,
            rest.character.spellChange === 'one' ? this.say.memorizeSpell : '',
            restChoiceLine(rest.character, this.say),
            rest.conditionsEnded.length > 0 ? this.say.conditionsGone(rest.conditionsEnded.map(this.say.term).join(', ')) : '',
            rest.attuned ? this.say.attunedTo(rest.attuned.join(', ')) : '',
            rest.cursed ? this.say.restCursed(rest.cursed) : '',
          ].filter(Boolean),
          rest.character.hp,
        );
      this.note(rest.character, 'short_rest', told([]), rest.hpRegained);
      lines.push(told(back));
    }
    passed.push(...this.passTime(SHORT_REST_MINUTES));
    this.shareResilience();
    this.emit('party');
    return [...lines, ...passed];
  }

  /** What those who rested together give each other: Celestial Resilience, Inspiring Leader, a Musician's song. */
  private shareResilience(): void {
    for (const character of sharedRestBenefits(this.party, this.content, this.rules)) this.put(character);
  }

  /**
   * A Long Rest for the whole party: eight hours, four where everyone has
   * Trance. `before` is time that went by in the story first. Sixteen hours
   * lie between the end of one Long Rest and the beginning of the next, unless
   * the table set no limit.
   */
  longRest(before = 0): string[] {
    this.outsideCombat('A Long Rest');
    this.safeToRest('long');
    // A party that lies there to the last does nothing else until then: the hours go by over it, or nobody would ever get up.
    if (this.nobodyActs()) before = Math.max(before, this.longRestIn());
    const wait = this.longRestIn() - before;
    if (wait > 0 && !this.waived) {
      throw new GameError(
        `No Long Rest can begin yet: the party finished one ${span(BETWEEN_LONG_RESTS - this.longRestIn())} ago, and 16 hours lie between two (${span(wait)} to go). ${this.timeBrief()} A Short Rest is possible. If more time has gone by in the story than the clock shows, call rest again with minutes.`,
        'waivable',
      );
    }
    this.leaveShop();
    const passed = this.passTime(before);
    // A new day: what was left lying is gone, and every place may be searched again.
    this.keepFinds({ ...NO_FINDS, next: this.finds.next });
    const lines: string[] = [];
    const resting = this.party.filter((c) => !c.dead);
    const takes = longRestMinutes(resting, this.content);
    for (const character of resting) {
      // What the character has that runs by the clock is on it before the rest decides what outlasts it.
      const rest = longRest(clocked(character, this.time), this.content, this.rng, this.rules, this.time + takes);
      this.put(rest.character);
      const changes = [
        this.say.mayPrepare(rest.character.spellChange),
        restChoiceLine(rest.character, this.say),
        rest.character.crafting?.open ? this.say.mayCraft : '',
        rest.conditionsEnded.length > 0 ? this.say.conditionsGone(rest.conditionsEnded.map(this.say.term).join(', ')) : '',
        rest.exhaustion !== undefined ? this.say.exhaustionLeft(rest.exhaustion) : '',
        rest.attuned ? this.say.attunedTo(rest.attuned.join(', ')) : '',
        rest.recharged ? this.say.recharged(Object.entries(rest.recharged).map(([item, back]) => `${item} +${back}`).join(', ')) : '',
        rest.cursed ? this.say.restCursed(rest.cursed) : '',
      ].filter(Boolean);
      const text = this.say.longRest(character.build.name, changes, rest.character.hp);
      this.note(rest.character, 'long_rest', text, rest.hpRegained);
      lines.push(text);
    }
    this.store.set(RESTED_KEY, this.time + takes);
    // Where midnight fell in the rest, a poison in the blood asked for its save while the character slept.
    passed.push(...this.passTime(takes));
    this.shareResilience();
    this.emit('party');
    return [...lines, ...passed];
  }

  /* ------------------------------ the game's clock ------------------------------ */

  /** The time of day in the story, as the table sees it. */
  timeView(): TimeView {
    const wait = this.longRestIn();
    return { ...timeOfDay(this.time), ...(wait > 0 ? { longRestIn: wait } : {}) };
  }

  /** The same for the Game Master, in a line. */
  timeBrief(): string {
    const { day, hour, minute, part, longRestIn } = this.timeView();
    return `It is day ${day}, ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} (${part}).${longRestIn ? ` A Long Rest can begin in ${span(longRestIn)}.` : ''}`;
  }

  /** Minutes until the party can begin a Long Rest. */
  private longRestIn(): number {
    if (this.settings.longRests === 'anytime') return 0;
    const rested = this.store.get<number>(RESTED_KEY);
    return rested === undefined ? 0 : Math.max(0, rested + BETWEEN_LONG_RESTS - this.time);
  }

  /**
   * The one place the clock moves. What the characters have that runs by it
   * is set on it first; then what has run out by the new hour ends, and each
   * midnight on the way asks what the turning day asks. Returns what the table
   * heard of it.
   */
  passTime(minutes: number): string[] {
    if (minutes <= 0) return [];
    const from = this.time;
    this.time = from + minutes;
    this.store.set(TIME_KEY, this.time);
    const lines: string[] = [];
    let changed = false;
    for (const character of this.party) {
      let next = clocked(character, from);
      for (let nights = midnightsBetween(from, this.time); nights > 0; nights--) {
        const turned = turnOfDay(next, this.content, this.rng, this.rules);
        next = turned.character;
        lines.push(...this.lingered(next, turned.lingering));
        if (turned.went) lines.push(this.wentWithout(next, turned.went));
        if (turned.wasted) lines.push(this.told(next, this.say.wasted(next.build.name, turned.wasted.curse, turned.wasted.lost, turned.wasted.hpMax)));
      }
      next = timePasses(next, this.time, this.content);
      if (next === character) continue;
      this.put(next);
      changed = true;
    }
    this.emit('time');
    if (changed) this.emit('party');
    return lines;
  }

  /** A day that ended without food or water for a character, as the table hears it. */
  private wentWithout(character: Character, went: WentWithout): string {
    return this.told(character, this.say.wentWithout(character.build.name, went.food?.days, went.food?.save?.success, went.water === true, went.exhaustion, went.dead === true));
  }

  /** Puts a line about what ails a character in the log, and gives it back for the Game Master. */
  private told(character: Character, line: string): string {
    this.note(character, 'condition', line);
    return line;
  }

  /** The saves a turning day asked of a character, as the table hears them. */
  private lingered(character: Character, saves: readonly LingeringSave[]): string[] {
    return saves.map((save) => {
      const taken = save.damage;
      const line = this.say.lingering(character.build.name, save.source, save.success, taken?.taken, save.ended, taken?.dead ? 'dead' : taken?.down ? 'down' : undefined, taken?.hp ?? character.hp);
      this.note(character, taken ? 'damage' : 'condition', line, taken?.taken);
      return line;
    });
  }

  /* ------------------------------ fights ------------------------------ */

  /** A fight is on, or one is waiting for its Initiative rolls. */
  get inCombat(): boolean {
    return this.encounter !== null || this.starting !== null;
  }

  /** The fight as the players may see it; with `behind`, as the Game Master does: every creature where it stands, with its numbers. */
  combatView(behind = false): CombatView | null {
    return this.encounter ? combatView(this.encounter, this.looks(), this.shadows(), behind, behind && this.gmPlays(currentId(this.encounter))) : null;
  }

  /** The table shows the enemies nobody of the party sees as shadows on the map. */
  private shadows(): boolean {
    return this.settings.unseenFoes === 'shadow';
  }

  /** What the people of the scenario look like, by name. */
  private looks(): Map<string, string> {
    const people = this.scenarioState ? this.activeScenario().scenario.npcs : [];
    return new Map(people.map(({ name, appearance }) => [name, appearance]));
  }

  /** The fight as the GM may know it: every number, both sides. */
  combatBrief(): string | undefined {
    const enc = this.encounter;
    if (!enc) return undefined;
    const zoneName = (id: string) => enc.zones.find((zone) => zone.id === id)?.name ?? id;
    const rows = enc.order.flatMap((id) => {
      const c = enc.combatants[id]!;
      if (c.gone) return [];
      const state = c.dead ? 'dead' : c.hp === 0 ? 'down' : c.subdued ? 'knocked out' : `${c.hp}/${c.hpMax} HP`;
      const conditions = [...new Set(c.conditions.map((s) => s.id))].join(', ');
      const master = c.masterId ? `, called by ${enc.combatants[c.masterId]?.name ?? c.masterId}` : '';
      const where = c.inside && !c.dead ? `swallowed by ${enc.combatants[c.inside.on]?.name ?? c.inside.on}` : `in ${zoneName(c.zone)}`;
      return [`- ${c.name} (${c.side}${master}, id ${c.id}): ${state}, AC ${c.ac}, ${where}${conditions ? `, ${conditions}` : ''}${id === currentId(enc) ? '  <- acting now' : ''}`];
    });
    const light = enc.light ? ` The place is in ${enc.light === 'dark' ? 'Darkness' : 'Dim Light'}.` : '';
    return `Round ${enc.round}. Zones: ${enc.zones.map((zone) => zone.name).join(' - ')}.${light}${enc.underwater ? ' The fight is under water.' : ''}\n${rows.join('\n')}`;
  }

  /** What the enemies of the fight in progress are worth together, in Experience Points. */
  fightWorth(): number {
    return Object.values(this.encounter?.combatants ?? {}).reduce((sum, c) => sum + (c.side === 'enemy' ? c.xp : 0), 0);
  }

  private resolveMonster(wanted: string): MonsterDef {
    const direct = findMonster(wanted) ?? findMonster(slug(wanted));
    if (direct) return direct;
    const needle = slug(wanted);
    const close = allMonsters()
      .filter((monster) => monster.index.includes(needle) || needle.includes(monster.index))
      .slice(0, 8)
      .map((monster) => monster.index);
    throw new GameError(`No SRD monster "${wanted}".${close.length > 0 ? ` Close matches: ${close.join(', ')}.` : ' Use an SRD 5.2.1 monster index such as goblin-warrior, skeleton, wolf, bandit.'}`);
  }

  /** What one fight may cost this party in monster Experience Points, by the levels of its living characters. */
  fightBudget(): EncounterBudget | undefined {
    const levels = this.party.filter((character) => !character.dead).map((character) => character.build.level);
    return levels.length > 0 ? partyBudget(levels) : undefined;
  }

  /** The Experience Points of the monsters of a fight, next to what this party can take. */
  rateFight(monsters: CombatSetup['monsters'], lair = false): { xp: number; budget: EncounterBudget } {
    const budget = this.fightBudget();
    if (!budget) throw new GameError('There is no living character to fight');
    const worth = (def: MonsterDef): number => (lair ? (def.lairXp ?? def.xp) : def.xp);
    return { xp: monsters.reduce((sum, entry) => sum + worth(this.resolveMonster(entry.monster)) * (entry.count ?? 1), 0), budget };
  }

  /** How rolls are shared out when several characters are at the table. A scenario's notes carry the same lines. */
  rollAdvice(): string[] {
    return partyRollAdvice(this.partyShape().partySize);
  }

  /** Rolls Initiative, plays any enemy turns that come first and stops at the first player turn. */
  startCombat(setup: CombatSetup): CombatReport {
    this.outsideCombat('Starting another fight');
    const fighters = this.party.filter((character) => !character.dead);
    if (fighters.length === 0) throw new GameError('There is no living character to fight');
    const names = setup.zones?.length ? setup.zones.slice(0, 5) : this.humanGm ? [...this.say.zones] : ['Near', 'Far'];
    const zones = names.map((name, index) => ({ id: `z${index + 1}`, name }));
    const zoneAt = (index: number | undefined, fallback: number) => zones[Math.min(Math.max(0, index ?? fallback), zones.length - 1)]!.id;

    // Each character comes with the creatures that stay at its side.
    const party = fighters.flatMap((character) => {
      const fighter = characterCombatant(character, this.content, zoneAt(setup.partyZone, 0), 'party', this.rules);
      return [fighter, ...companionBodies(fighter, this.content)];
    });
    // What was cast on the way and still runs is at work as the fight begins.
    const combatants: Combatant[] = alreadyCast(party, fighters, this.rng);
    const total = setup.monsters.reduce((sum, entry) => sum + (entry.count ?? 1), 0);
    if (total < 1) throw new GameError('A fight needs at least one monster');
    if (total > MAX_MONSTERS) throw new GameError(`At most ${MAX_MONSTERS} monsters in one fight`);
    const seen = new Map<string, number>();
    /** Each enemy by the name its kind, or the person it is, goes by. */
    const kinds = new Map<string, { ref: string; name: string }>();
    for (const entry of setup.monsters) {
      const def = this.resolveMonster(entry.monster);
      const count = entry.count ?? 1;
      if (count < 1) continue;
      const groupTotal = setup.monsters.filter((other) => this.resolveMonster(other.monster).index === def.index).reduce((sum, other) => sum + (other.count ?? 1), 0);
      for (let n = 0; n < count; n += 1) {
        const number = (seen.get(def.index) ?? 0) + 1;
        seen.set(def.index, number);
        const label = entry.name && count === 1 ? entry.name : `${entry.name ?? def.name}${groupTotal > 1 ? ` ${number}` : ''}`;
        combatants.push(monsterCombatant(def, { id: `${def.index}-${number}`, name: label, zone: zoneAt(entry.zone, zones.length - 1), ...((setup.lair ?? setup.map?.lair) ? { lair: true } : {}) }));
        kinds.set(`${def.index}-${number}`, { ref: def.index, name: entry.name ?? def.name });
      }
    }

    // The map has dice of its own, seeded by the place: the same ground every time, and the fight's dice are not shifted by it.
    const board = makeBoard(
      { zones: zones.map((zone, index) => ({ ...zone, ...setup.map?.zones[index] })), theme: setup.map?.theme ?? themeOfScene(this.scenarioView()?.scene) },
      seededRng(seedOf(setup.map?.seed ?? names.join('|'))),
    );
    // The Game Master's word on the light, or what the scenario's map says of the place.
    const light = setup.light ?? setup.map?.light;
    const fight = { zones, combatants, board, ...(this.settings.highGround ? {} : { levelGround: true }), ...(this.settings.sharedTurns ? { sharedTurns: true } : {}), ...(this.settings.readyAction ? { readyAction: true } : {}), ...(this.settings.ammunition === 'free' ? { freeAmmunition: true } : {}), ...(this.settings.controlledLimit !== null ? { controlLimit: this.settings.controlledLimit } : {}), ...(setup.canHide !== undefined ? { canHide: setup.canHide } : {}), ...(light ? { light } : {}), ...((setup.underwater ?? setup.map?.underwater) ? { underwater: true } : {}), ...(setup.surprised ? { surprised: setup.surprised } : {}) };
    const report: CombatReport = { lines: [] };
    // Initiative is each player's own roll: the fight begins once the last of them is made.
    let done = (): void => undefined;
    const starting = { begun: new Promise<void>((resolve) => (done = resolve)), done: (): void => done(), foes: this.foesOf(fight, kinds) };
    const begin = (): void => {
      if (this.starting === starting) this.starting = null;
      starting.done();
    };
    this.starting = starting;
    // Weapons are out: the rest that waited comes to nothing.
    if (this.resting) {
      const { drop } = this.resting;
      this.resting = null;
      this.emit('rest');
      drop(new GameError('A fight broke out before the Short Rest was over'));
    }
    // Nobody trades once weapons are out.
    this.leaveShop();
    const work = (rng: Rng, decisions: Decisions) => startEncounter(fight, rng, decisions);
    const start = (agreed: ReadonlySet<string>): void =>
      this.exchange(
        work,
        (started) => {
          begin();
          this.record(started.encounter, started.events, report);
          this.advance(report);
        },
        { report, agreed },
      );
    try {
      this.allAtOnce(work, start, { report });
    } catch (error) {
      begin();
      throw error;
    }
    return report;
  }

  /** The enemies the party sees as this fight is drawn up, one entry for each kind and each person with a name of its own. */
  private foesOf(fight: FightSetup, kinds: ReadonlyMap<string, { ref: string; name: string }>): FoeView[] {
    const field = beforeInitiative(fight);
    const looks = this.looks();
    const foes = new Map<string, FoeView>();
    for (const [id, { ref, name }] of kinds) {
      if (lostToParty(field, field.combatants[id])) continue;
      const key = `${ref}|${name}`;
      const look = looks.get(name);
      foes.set(key, { ref, name, count: (foes.get(key)?.count ?? 0) + 1, ...(look ? { look } : {}) });
    }
    return [...foes.values()];
  }

  /** Resolves once the fight being started has its Initiative order. At once when none is waiting for its rolls. */
  fightBegun(): Promise<void> {
    return this.starting?.begun ?? Promise.resolve();
  }

  /** Logs one batch of engine events and keeps the fight. */
  private record(encounter: Encounter, events: readonly CombatEvent[], report: CombatReport, unsaid?: (event: CombatEvent) => boolean): void {
    this.setEncounter(encounter);
    // `unsaid`: what happened and is shown on the map, and is told in other words than the rules' own.
    const lines = describeCombatEvents(unsaid ? events.filter((event) => !unsaid(event)) : events, encounter, this.language);
    if (this.humanGm) {
      for (const event of events) {
        if (event.type !== 'attack') continue;
        const attacker = encounter.combatants[event.attackerId];
        if (!attacker || attacker.side !== 'enemy') continue;
        const { roll } = event;
        const bonus = [roll.modifier, ...roll.extra.map((entry) => entry.value)].map((value) => (value < 0 ? `- ${-value}` : `+ ${value}`)).join(' ');
        this.foeRolls = [...this.foeRolls, `${attacker.name}, ${event.attack}: d20 ${roll.rolls.length > 1 ? roll.rolls.join('/') : roll.natural} ${bonus} = ${roll.total} (${encounter.combatants[event.targetId]?.name ?? event.targetId}, AC ${event.armorClass})`].slice(-4);
      }
    }
    if (events.length > 0) this.log.append({ type: 'combat', events: seenEvents(events, encounter, this.shadows()), lines, ...this.storyRules(events) });
    report.lines.push(...lines);
  }

  /** What the rules say of the spells among these events that are resolved in the story: the GM reads it with the log. */
  private storyRules(events: readonly CombatEvent[]): { rules?: string[] } {
    const rules = events.flatMap((event) => {
      const info = event.type === 'spell' && event.narrative ? this.content.spell(event.spell) : undefined;
      const rule = info && spellRule(info);
      return rule ? [rule] : [];
    });
    return rules.length > 0 ? { rules: [...new Set(rules)] } : {};
  }

  /**
   * Plays enemy turns until a party member is up or the fight ends. A turn
   * that needs a player's roll waits for it, and the turns after it follow
   * once it is made.
   */
  private advance(report: CombatReport, guard = 0): void {
    const enc = this.encounter;
    if (!enc) return;
    if (enc.over) return this.finish(report);
    const current = enc.combatants[currentId(enc) ?? ''];
    // A creature somebody called plays its own turn, whichever side it is on, until the screens let its master's player take it.
    if (guard >= 200 || !current || (current.side === 'party' && !current.masterId && current.kind === 'character')) return this.fightMoved();
    // An enemy's turn is the Game Master's to play, where a player is one and the table leaves the enemies to them.
    if (this.gmPlays(current.id)) return this.fightMoved();
    this.playItself(report, guard);
  }

  /** The game plays the whole turn of whoever is up, or what is left of it, and goes on from there. */
  private playItself(report: CombatReport, guard = 0): void {
    const enc = this.encounter;
    const current = enc?.combatants[currentId(enc) ?? ''];
    if (!enc || !current) return;
    this.exchange(
      (rng, decisions) => autoTurn(enc, rng, decisions),
      (turn) => {
        this.record(turn.encounter, turn.events, report);
        this.advance(report, guard + 1);
      },
      { report, actor: current.name },
    );
  }

  /**
   * A fight that is over is closed. At a table that plays defeat to the end, a lost one first has the fallen roll
   * their Death Saving Throws out, with nobody left to help them: each roll is its player's, like any other, unless
   * `unattended` says the fight was ended over their heads.
   */
  private finish(report: CombatReport, unattended = false): void {
    const enc = this.encounter;
    if (!enc?.over) return;
    if (enc.over.winner !== 'enemy' || this.settings.defeat !== 'deadly') return this.close(report);
    this.exchange(
      (rng, decisions) => bleedOut(enc, rng, decisions),
      (last) => {
        this.record(last.encounter, last.events, report);
        this.close(report);
      },
      { report, unattended },
    );
  }

  /** Writes the fight back to the characters, shares out Experience Points and clears the fight. */
  private close(report: CombatReport): void {
    const enc = this.encounter;
    const over = enc?.over;
    if (!enc || !over) return;
    const survivors: Character[] = [];
    for (const character of this.party) {
      const combatant = enc.combatants[character.id];
      if (!combatant) continue;
      const next = shedForms(applyCombatant(character, combatant, followersOf(enc, combatant)));
      this.put(next);
      if (!next.dead) survivors.push(next);
    }
    this.past = [];
    this.foeRolls = [];
    report.over = { ...over, ...(over.spared ? { spared: over.spared.map((id) => enc.combatants[id]!.name) } : {}) };
    this.setEncounter(null);
    this.settleSettings();
    const played = this.store.get<string>(FIGHTING_KEY);
    this.recordFight(enc, over.winner, played);
    if (played && over.winner === 'party') this.store.set(WON_KEY, [...new Set([...(this.store.get<string[]>(WON_KEY) ?? []), played])]);
    if (played && this.comesAgain(played)) this.store.set(RUN_KEY, runAfter(this.store.get<number>(RUN_KEY) ?? 0, over.winner === 'party'));
    this.store.set(FIGHTING_KEY, null);
    // A fight nobody won pays nothing by itself; what a player who is the GM wrote for it by hand is theirs to give.
    if ((over.winner === 'party' || this.xpByHand) && over.xp > 0 && survivors.length > 0) {
      report.lines.push(this.awardXp(over.xp, this.say.fightReason));
    }
    if (played && over.winner === 'party' && this.scenarioState) report.lines.push(...this.countWins());
    this.emit('party');
    this.emit('combat');
  }

  /** One command of a turn in the fight, and whatever turns the game plays after it. */
  private fightCommand(command: CombatCommand, actor: string, report: CombatReport): CombatReport {
    this.noRollOwed();
    const enc = this.encounter!;
    this.remember();
    this.exchange(
      (rng, decisions) => applyCommand(enc, command, rng, decisions),
      (result) => {
        this.record(result.encounter, result.events, report);
        this.advance(report);
      },
      { report, actor },
    );
    return report;
  }

  /** The Game Master is away for long: the game plays the enemies meanwhile, so that the fight does not stand still. */
  private gmAway = false;

  /**
   * Whether this combatant's turn waits for the Game Master: an enemy, a creature that is on nobody's side or one that
   * helps the party without belonging to any of them, at a table where a player is the GM and plays them.
   */
  gmPlays(combatantId: string | undefined): boolean {
    const actor = this.encounter?.combatants[combatantId ?? ''];
    return actor !== undefined && (actor.side !== 'party' || (actor.kind === 'monster' && !actor.masterId)) && this.gmSeat !== null && this.settings.enemies === 'gm' && !this.gmAway;
  }

  /** The Game Master left for long, or is back. A turn that waited for them is played by the game. */
  setGmAway(away: boolean): void {
    if (this.gmAway === away) return;
    this.gmAway = away;
    if (away && this.encounter && !this.encounter.over && !this.rollRequest()) this.advance({ lines: [] });
    else if (this.encounter) this.emit('combat');
  }

  /** The Game Master's move for the enemy whose turn it is. The rules and the dice are the game's, as for a player. */
  gmCommand(command: CombatCommand): CombatReport {
    const enc = this.encounter;
    if (!enc) throw new RuleError('not-in-combat', 'There is no fight going on');
    const actor = enc.combatants[command.actorId];
    if (!actor || !this.gmPlays(actor.id)) throw new RuleError('not-your-character', 'The Game Master plays the enemies, at a table that leaves them to the GM');
    return this.fightCommand(command, actor.name, { lines: [] });
  }

  /** The fight as it stood before each of the last moves, newest last, for the Game Master to take one back. Not saved: gone with a restart. */
  private past: Encounter[] = [];

  /** Remembers the fight as it stands, before a move changes it. */
  private remember(): void {
    if (!this.encounter || !this.humanGm) return;
    this.past = [...this.past.slice(-(UNDO_MOST - 1)), this.encounter];
  }

  /** How many moves of the fight the Game Master could still take back. */
  get undoable(): number {
    return this.encounter && !this.encounter.over ? this.past.length : 0;
  }

  /** The Game Master takes the last move of the fight back: Hit Points, the turn order and what was spent are as before it. */
  gmUndo(): string {
    const enc = this.encounter;
    if (!enc || enc.over) throw new GameError('There is no fight going on');
    this.noRollOwed();
    const before = this.past.at(-1);
    if (!before) throw new GameError('There is no move to take back');
    this.past = this.past.slice(0, -1);
    this.setEncounter(before);
    // The log keeps what was written: the line under it says that the move above did not happen, and whose turn it is again.
    const up = before.combatants[currentId(before) ?? '']?.name;
    const told = `${this.say.gmUndid}${up ? ` ${this.say.gmTurnOf(up)}` : ''}`;
    this.log.append({ type: 'narration', text: told });
    this.fightMoved();
    return told;
  }

  /** In a fight, what a failed saving throw the GM asked for does, put in by the GM's hand: damage nothing lessens, and a condition. */
  gmHarm(who: string, damage: number, condition?: ConditionId): string {
    const { id } = this.character(who);
    const target = Object.values(this.encounter?.combatants ?? {}).find((c) => !c.gone && c.id === id);
    if (!target) throw new GameError(`"${who}" is not in the fight`);
    return this.gmAdjust(id, { ...(damage > 0 ? { hp: Math.max(0, target.hp - damage) } : {}), ...(condition ? { addCondition: condition } : {}) });
  }

  /** The Game Master sets something right in the fight by hand; the rules draw their own consequences. */
  gmAdjust(who: string, change: Omit<FightAdjustment, 'targetId'>): string {
    const target = this.inFight(who);
    const enc = this.encounter!;
    this.noRollOwed();
    this.remember();
    const report: CombatReport = { lines: [] };
    this.exchange(
      (rng, decisions) => adjustFight(enc, { ...change, targetId: target.id }, rng, decisions),
      (result) => {
        // Said as what it is, a correction by the GM's hand: not as a blow of Force damage or a creature that teleports.
        const what = this.say.gmChanges({ ...change, ...(change.hp !== undefined ? { hp: result.encounter.combatants[target.id]?.hp ?? change.hp } : {}) }, target.side === 'enemy');
        // Who falls or dies by the GM's word is told by the fight's own line about it.
        if (what || change.state === undefined) this.log.append({ type: 'narration', text: this.say.gmAdjusted(target.name, what) });
        const byHand = new Set<CombatEvent['type']>(['move', 'damage', 'heal', 'condition', 'temp_hp', 'vanish']);
        this.record(result.encounter, result.events, report, (event) => byHand.has(event.type) && JSON.stringify(event).includes(`"${GM_HAND}"`));
        this.advance(report);
      },
      { report, actor: target.name },
    );
    const now = this.encounter?.combatants[target.id];
    return this.say.gmStands(target.name, now && { hp: now.hp, hpMax: now.hpMax, tempHp: now.tempHp, conditions: [...new Set(now.conditions.map((state) => state.id))], gone: now.gone === true }, report.over !== undefined);
  }

  /**
   * More creatures walk into the fight that is going on, against the party or to its help. Each appears beside one of
   * its side that is already there and takes its own place in the order.
   */
  gmReinforce(monsters: ReadonlyArray<CombatSetup['monsters'][number] & { hpMax?: number; ac?: number }>, side: Side = 'enemy'): string {
    const before = this.encounter;
    if (!before || before.over) throw new GameError('There is no fight going on');
    this.noRollOwed();
    const enc = structuredClone(before);
    const foes = Object.values(enc.combatants).filter((c) => c.side === side && !c.gone);
    const beside = foes.find((c) => !c.dead && c.at !== undefined) ?? foes[0];
    if (!beside) throw new GameError('No enemy is left to come in beside');
    const coming = monsters.reduce((sum, entry) => sum + (entry.count ?? 1), 0);
    if (coming < 1) throw new GameError('Name at least one monster');
    if (Object.values(enc.combatants).filter((c) => c.kind === 'monster' && !c.gone && !c.dead).length + coming > MAX_MONSTERS) throw new GameError(`At most ${MAX_MONSTERS} monsters in one fight`);
    const names: string[] = [];
    for (const entry of monsters) {
      const def = this.resolveMonster(entry.monster);
      for (let n = 0; n < (entry.count ?? 1); n += 1) {
        let number = 1;
        while (enc.combatants[`${def.index}-${number}`]) number += 1;
        const name = entry.name && (entry.count ?? 1) === 1 ? entry.name : `${entry.name ?? def.name} ${number}`;
        const creature = monsterCombatant(def, { id: `${def.index}-${number}`, name, zone: beside.zone, side });
        // The Game Master's own numbers for it.
        if (entry.hpMax !== undefined) creature.hp = creature.hpMax = entry.hpMax;
        if (entry.ac !== undefined) creature.ac = entry.ac;
        enc.combatants[creature.id] = creature;
        arrive(enc, creature, beside);
        // It rolls Initiative as everyone did and takes its place in the order; whoever is up stays up.
        const rolled = this.rng.die(20) + creature.initiativeBonus;
        const place = enc.order.findIndex((id) => (enc.initiative[id] ?? 0) < rolled);
        const index = place === -1 ? enc.order.length : place;
        enc.order = [...enc.order.slice(0, index), creature.id, ...enc.order.slice(index)];
        if (index <= enc.turnIndex) enc.turnIndex += 1;
        enc.initiative = { ...enc.initiative, [creature.id]: rolled };
        names.push(name);
      }
    }
    this.remember();
    this.setEncounter(enc);
    this.log.append({ type: 'narration', text: this.say.reinforced(names.join(', '), side) });
    this.fightMoved();
    return this.say.gmJoined(names.join(', '));
  }

  /** The spells the enemy that is up could cast now, each with whom the game would aim it at. Empty unless its turn is the Game Master's. */
  foeSpells(): NonNullable<GmState['foeSpells']> {
    const enc = this.encounter;
    const actor = enc?.combatants[currentId(enc) ?? ''];
    if (!enc || !actor || !this.gmPlays(actor.id)) return [];
    return (actor.spellcasting?.spells ?? []).flatMap((entry) => {
      const plan = entry.time === 'legendary' ? undefined : spellPlan(enc, actor, entry);
      if (!plan || (plan.time === 'bonus' ? actor.turn.bonusUsed : actor.turn.actions < 1)) return [];
      return [{ index: entry.spell.index, name: entry.spell.name, cost: plan.time, targets: plan.targets.map((id) => enc.combatants[id]?.name ?? id), ...(plan.area || plan.mends ? {} : { pick: true }) }];
    });
  }

  /** The legendary enemies of the fight a Game Master plays: what each may do between turns and what it was told to. */
  legendaries(): NonNullable<GmState['legendary']> {
    const enc = this.encounter;
    if (!enc || enc.over || !this.humanGm) return [];
    return Object.values(enc.combatants).flatMap((c) =>
      c.legendary && c.side === 'enemy' && !c.dead && !c.gone
        ? [{ id: c.id, name: c.name, left: c.resources?.[LEGENDARY_ACTIONS] ?? 0, options: c.legendary.actions.map((option) => option.name), ...(c.legendaryWish !== undefined ? { wish: c.legendaryWish } : {}) }]
        : [],
    );
  }

  /** The Game Master has the enemy that is up cast one of its spells; the game aims it unless a target is named. */
  gmCast(spell: string, at?: string): string {
    const enc = this.encounter;
    const actor = enc?.combatants[currentId(enc) ?? ''];
    if (!enc || !actor || !this.gmPlays(actor.id)) throw new GameError('No enemy is waiting for the Game Master');
    const entry = (actor.spellcasting?.spells ?? []).find((known) => known.time !== 'legendary' && (known.spell.index === spell || known.spell.name.toLowerCase() === spell.trim().toLowerCase()));
    const plan = entry && spellPlan(enc, actor, entry);
    if (!plan) throw new GameError(`${actor.name} cannot cast "${spell}" right now. It could cast: ${this.foeSpells().map((known) => known.name).join(', ') || 'nothing'}`);
    let targets = plan.targets;
    if (at !== undefined) {
      if (plan.area || plan.mends) throw new GameError(`The game aims ${entry.spell.name}: it covers an area or mends a friend. Leave the target out`);
      const wanted = at.trim().toLowerCase();
      const target = Object.values(enc.combatants).find((c) => !c.gone && (c.id === at || c.name.toLowerCase() === wanted));
      if (!target) throw new GameError(`Nobody in the fight is called "${at}"`);
      // Every dart of a spell that sends several at one creature; otherwise the named one first, then those the game chose.
      const others = [...new Set(plan.targets)].filter((id) => id !== target.id);
      targets = new Set(plan.targets).size === 1 ? plan.targets.map(() => target.id) : [target.id, ...others].slice(0, plan.targets.length);
    }
    const report = this.fightCommand(planCast(actor, { ...plan, targets }), actor.name, { lines: [] });
    return report.lines.join(' ') || `${actor.name} casts ${entry.spell.name}.`;
  }

  /** The Game Master leaves what is left of the enemy's turn to the game. */
  gmAuto(): CombatReport {
    const enc = this.encounter;
    if (!enc || !this.gmPlays(currentId(enc))) throw new RuleError('not-your-turn', 'No enemy is waiting for the Game Master');
    this.noRollOwed();
    this.remember();
    const report: CombatReport = { lines: [] };
    this.playItself(report);
    return report;
  }

  /**
   * A player's move. In a fight it is a turn command; outside one only spells,
   * features and items make sense, and they resolve at once. Throws RuleError when
   * the rules do not allow it.
   */
  command(command: CombatCommand, said?: () => void): CombatReport {
    const report: CombatReport = { lines: [] };
    // Words that come with a casting belong to the story between fights.
    if (said) this.outsideCombat('Casting a spell along with what you say');
    if (this.encounter) {
      const actor = this.encounter.combatants[command.actorId];
      // A creature that helps the party on its own is nobody's to command.
      if (!actor || actor.side !== 'party' || (actor.kind === 'monster' && !actor.masterId)) throw new RuleError('not-your-character', 'Players command only their own characters');
      return this.fightCommand(command, actor.name, report);
    }
    if (command.type !== 'cast' && command.type !== 'feature' && command.type !== 'item') {
      throw new RuleError('not-in-combat', 'There is no fight going on: describe what your character does instead');
    }
    // While Initiative is rolled nobody acts yet.
    this.outsideCombat('Acting');
    const done = this.atRest(this.aimed(command), said);
    report.lines.push(...done.lines);
    if (done.story) report.story = true;
    return report;
  }

  /** Applies what a character does between fights and writes it to the log. `story`: the rules applied nothing, and the GM tells what comes of it. */
  private atRest(command: CombatCommand, said?: () => void, applied = false): { lines: string[]; story: boolean } {
    const actor = this.character(command.actorId);
    if (actor.dead || actor.hp <= 0) throw new RuleError('incapacitated', `${actor.build.name} cannot act right now`);
    const result = applyCommand(partyAtRest(this.party, this.content, this.settings.controlledLimit ?? undefined, this.rules), command, this.rng);
    // The rules allowed it: now the words it came with are said, and then what it did.
    said?.();
    const raised: Character[] = [];
    for (const character of this.party) {
      const next = applyCombatant(character, result.encounter.combatants[character.id]!);
      this.put(next);
      if (character.dead && !next.dead) raised.push(next);
    }
    // A spell that goes into a waiting roll is applied there, so nothing of it is left to the GM.
    const events = applied ? result.events.map((event) => (event.type === 'spell' ? { ...event, narrative: false } : event)) : result.events;
    const lines = describeCombatEvents(events, result.encounter, this.language);
    this.log.append({ type: 'combat', events: seenEvents(events, result.encounter, this.shadows()), lines, ...this.storyRules(events) });
    for (const character of raised) this.catchUp(character);
    if (!applied) this.goesOn(events);
    this.emit('party');
    return { lines, story: events.some((event) => (event.type === 'spell' || event.type === 'item') && event.narrative) };
  }

  /** A casting between fights takes its time off the clock, and what goes on from then is kept with its caster. */
  private goesOn(events: readonly CombatEvent[]): void {
    for (const event of events) {
      if (event.type !== 'spell') continue;
      const info = this.content.spell(event.spell);
      this.passTime(castingMinutes(info, event.ritual));
      const running = runningSpell(info, event, this.time);
      if (running) this.put(withRunning(this.character(event.casterId), running));
    }
  }

  /**
   * Outside a fight, a spell the rules engine applies that came without
   * targets goes to those it would do something for, when they are no more
   * than it takes: the one wounded friend, not a question.
   */
  private aimed(command: CombatCommand): CombatCommand {
    // A spell cast into an item is for nobody.
    if (command.type !== 'cast' || command.targets?.length || command.into) return command;
    const view = this.views().find((entry) => entry.id === command.actorId);
    const cast = (command.from === undefined ? view?.casts : view?.itemCasts?.filter((entry) => entry.from?.key === command.from))?.find((entry) => entry.spell === command.spell);
    if (!cast?.targets) return command;
    // One that is told in the story may be for somebody outside the party.
    if (cast.narrative) return cast.targets.useful.length === 1 ? { ...command, targets: cast.targets.useful } : command;
    const { useful, max } = cast.targets;
    if (useful.length === 0 || useful.length > max) {
      throw new RuleError('no-target', useful.length === 0 ? `Nobody here needs ${title(command.spell)} right now` : `Choose who ${title(command.spell)} is for`);
    }
    return { ...command, targets: useful };
  }

  /** The GM ends a fight early: the enemies flee or surrender, or the party escapes. */
  endCombat(winner: Side | 'none', xp = 0): CombatReport {
    if (!this.encounter) throw new GameError('There is no fight to end', 'not-in-combat');
    // A roll the fight waited for is not made any more.
    if (this.owed.some(({ report }) => report)) {
      this.owed = [];
      this.emit('roll');
    }
    const report: CombatReport = { lines: [] };
    const ended = endEncounter(this.encounter, winner);
    if (ended.encounter.over && xp > 0) ended.encounter.over.xp = xp;
    this.record(ended.encounter, ended.events, report);
    this.xpByHand = xp > 0 && this.humanGm;
    // The GM closes the fight in one step: nobody is asked to roll for what follows.
    try {
      this.finish(report, true);
    } finally {
      this.xpByHand = false;
    }
    return report;
  }

  /* ------------------------------ scenario ------------------------------ */

  get scenario(): ScenarioState | null {
    return this.scenarioState ? structuredClone(this.scenarioState) : null;
  }

  /** The scenario being played, loaded once. */
  private activeScenario(): { scenario: Scenario; state: ScenarioState } {
    const state = this.scenarioState;
    if (!state) throw new GameError('No scenario is being played');
    if (this.loadedScenario?.id !== state.id) this.loadedScenario = withDraws(loadScenario(state.id, this.language), state.draws);
    return { scenario: this.loadedScenario, state };
  }

  private saveScenario(state: ScenarioState | null): void {
    this.scenarioState = state;
    this.store.set(SCENARIO_KEY, state);
    this.emit('scenario');
  }

  private partyShape(): { partySize: PartySize; level: number } {
    const living = this.party.filter((character) => !character.dead);
    return {
      partySize: Math.min(4, Math.max(1, living.length)) as PartySize,
      level: Math.max(1, ...living.map((character) => character.build.level)),
    };
  }

  /** What the players may know about the scenario in play. */
  scenarioView(): ScenarioView | null {
    if (!this.scenarioState) return null;
    const { scenario, state } = this.activeScenario();
    const place = this.place(state.locationId);
    const supplies = pantry(this);
    return { id: scenario.id, title: scenario.title, locationId: place.id, locationName: place.name, scene: place.scene, journal: { ...journalForPlayers(scenario, this.journal), ...knowledge(scenario, state.met ?? [], state.clues ?? [], state.chronicle) }, ...(supplies ? { supplies: { food: supplies.food, fuel: supplies.fuel } } : {}) };
  }

  /**
   * Starts a scenario at its opening scene. Pass null to go back to free play.
   * The characters keep their level, Experience Points, equipment and wounds
   * from whatever they played before. Nothing else carries over: each scenario
   * stands on its own. They enter at the level they have: `raiseParty` is the
   * players' choice to come up to the scenario's level first. The scenario that
   * was being played is kept as it stands, for `resumeScenario`; one that is
   * started anew is not.
   */
  startScenario(id: string | null): void {
    this.outsideCombat('Changing the scenario');
    // Read first: an unknown scenario changes nothing.
    if (id !== null) loadScenario(id, this.language);
    this.shelveScenario();
    // Another story has other sellers.
    if (this.shops.open !== null || this.shops.known.length > 0) this.keepShops({ ...NO_SHOPS, next: this.shops.next });
    if (id === null) {
      this.store.endAdventure();
      return this.saveScenario(null);
    }
    const written = loadScenario(id, this.language);
    // Which of the items the scenario offers turn up in this game is settled now, for the party that sets out.
    const living = this.party.filter((character) => !character.dead);
    const draws = drawItems(written, {
      partySize: this.partyShape().partySize,
      classes: living.flatMap((character) => classesOf(character.build).map((part) => part.classId)),
      owned: living.flatMap((character) => character.inventory.map((item) => item.index)),
      random: () => (this.rng.die(DRAW_GRAIN) - 1) / DRAW_GRAIN,
    });
    const scenario = withDraws(written, draws);
    this.loadedScenario = scenario;
    // A scenario that starts again starts whole: its fights are there to be fought again, as its rewards are to be won again.
    const elsewhere = (played: string) => !played.startsWith(`${scenario.id}:`);
    this.store.set(FOUGHT_KEY, (this.fought = this.fought.filter(elsewhere)));
    this.store.set(WON_KEY, (this.store.get<string[]>(WON_KEY) ?? []).filter(elsewhere));
    this.store.set(RUN_KEY, 0);
    this.keepShelf(scenario.id, undefined);
    this.tellStory([]);
    this.store.startAdventure(scenario, this.party);
    this.setSuggestions([]);
    this.saveScenario({ id: scenario.id, locationId: scenario.start.location, flags: [], clocks: {}, rewards: [], chronicle: [], met: [], ...(Object.keys(draws).length > 0 ? { draws } : {}) });
  }

  /** Goes back to a scenario the party left, at the place and with everything it had come to there. */
  resumeScenario(id: string): void {
    this.outsideCombat('Changing the scenario');
    const kept = this.shelf[id];
    if (!kept) throw new GameError(this.say.nothingToResume);
    const scenario = withDraws(loadScenario(id, this.language), kept.state.draws);
    this.shelveScenario();
    this.keepShelf(id, undefined);
    this.loadedScenario = scenario;
    this.keepShops({ ...kept.shops, open: null, idle: 0 });
    this.store.set(RUN_KEY, kept.run);
    this.tellStory(kept.story);
    if (kept.adventure) this.store.resumeAdventure(kept.adventure, this.party);
    else this.store.startAdventure(scenario, this.party);
    this.setSuggestions([]);
    // The scenario may have been rewritten since: a place that is gone gives way to the opening one.
    const place = findPlace(scenario, kept.state.chronicle, kept.state.locationId);
    this.saveScenario({ ...kept.state, locationId: place?.id ?? scenario.start.location });
  }

  /** The scenarios the party can go back to, the one left last first. */
  shelvedScenarios(): ShelvedScenarioView[] {
    return Object.entries(this.shelf)
      .map(([id, { locationName, leftAt }]) => ({ id, locationName, leftAt }))
      .sort((a, b) => b.leftAt.localeCompare(a.leftAt));
  }

  private get shelf(): Shelf {
    return this.store.get<Shelf>(SHELF_KEY) ?? {};
  }

  private keepShelf(id: string, kept: Shelved | undefined): void {
    const { [id]: _before, ...others } = this.shelf;
    this.store.set(SHELF_KEY, kept ? { ...others, [id]: kept } : others);
  }

  /** Keeps the scenario being played as it stands. */
  private shelveScenario(): void {
    // A find that waits for its player lies in the story that is left.
    if (this.finds.waiting.length > 0) this.keepFinds({ ...this.finds, waiting: [] });
    if (!this.scenarioState) return;
    const { state } = this.activeScenario();
    this.keepShelf(state.id, {
      state,
      shops: this.shops,
      run: this.store.get<number>(RUN_KEY) ?? 0,
      story: endOf(this.log.recent(EVENTS_KEPT)),
      adventure: this.store.currentAdventure,
      locationName: this.place(state.locationId).name,
      leftAt: new Date().toISOString(),
    });
  }

  /** From here on the log tells another story, which goes on from what was told of it before. */
  private tellStory(before: GameEvent[]): void {
    const bounds: StoryBounds = { since: this.log.lastSeq, before };
    this.store.set(STORY_KEY, bounds);
    this.log.follow(bounds);
  }

  /**
   * Gives each living character below a scenario's lowest level the Experience
   * Points for that level. The players then level up with their own choices;
   * the scenario itself is not started.
   */
  raiseParty(scenarioId: string): void {
    this.outsideCombat('Raising the party');
    const floor = Math.min(MAX_LEVEL, loadScenario(scenarioId, this.language).levels.min);
    const needed = XP_FOR_LEVEL[floor] ?? 0;
    let raised = false;
    for (const character of this.party) {
      if (character.dead || character.build.level >= floor || character.xp >= needed) continue;
      const next = { ...structuredClone(character), xp: needed };
      this.put(next);
      this.note(next, 'xp', this.say.raised(character.build.name, floor), needed - character.xp);
      raised = true;
    }
    if (raised) this.emit('party');
  }

  /** A place the party can be in: a location of the scenario, or one the GM recorded during play. */
  private place(id: string): NonNullable<ReturnType<typeof findPlace>> {
    const { scenario, state } = this.activeScenario();
    // By its id, or by the name the screens show it under.
    const wanted = id.trim().toLowerCase();
    const named = [...scenario.locations, ...state.chronicle.filter((entry) => entry.kind === 'place')].find((entry) => entry.name.toLowerCase() === wanted);
    const place = findPlace(scenario, state.chronicle, id) ?? (named && findPlace(scenario, state.chronicle, named.id));
    if (!place) throw new GameError(`"${id}" is not a location of this scenario or a place you have recorded`);
    return place;
  }

  /** `minutes`: how long the way took, where the story says. */
  moveParty(locationId: string, minutes = 0): string {
    const place = this.place(locationId);
    if (minutes > 0) this.outsideCombat('A way that takes time');
    if (this.party.length > 0 && this.party.every((character) => cannotAct(character))) throw new GameError('Nobody in the party can walk: heal someone, end what holds them or let the party rest first');
    const { scenario, state } = this.activeScenario();
    const reached: JournalEntry = { kind: 'place', ...(scenario.locations.some(({ id }) => id === place.id) ? { id: place.id } : { id: place.name, own: true }) };
    this.saveScenario({ ...state, locationId: place.id, journal: written(this.journal, reached) });
    this.leaveShop();
    const passed = this.passTime(minutes);
    this.tellGm(this.say.gmMoved(place.name, minutes));
    return [`The party is now at ${place.name} (${place.id}).${minutes > 0 ? ` ${this.timeBrief()}` : ''}${this.giveWhatFollows()}`, ...passed].join('\n');
  }

  /**
   * Writes down something the GM added to the world, so it stays true after
   * the log has scrolled past it. An entry under an id already in use replaces
   * the old one.
   */
  recordWorld(input: unknown): string {
    const { scenario, state } = this.activeScenario();
    const parsed = ChronicleEntrySchema.safeParse(input);
    if (!parsed.success) throw new GameError(`Not recorded: ${parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ')}`);
    const old = state.chronicle.find(({ id }) => id === parsed.data.id);
    // What the players were told stays until there is a new word for them.
    const entry = { ...parsed.data, ...(parsed.data.told === undefined && old?.told !== undefined ? { told: old.told } : {}) };
    if (scenario.locations.some((location) => location.id === entry.id)) throw new GameError(`"${entry.id}" is a location of the scenario; pick another id`);
    if (entry.at !== undefined && entry.at !== entry.id) entry.at = this.place(entry.at).id;
    const settled = entry.kind === 'thread' && entry.closed;
    this.saveScenario({
      ...state,
      chronicle: recordEntry(state.chronicle, entry),
      ...(settled ? { journal: written(this.journal, { kind: 'settled', id: entry.name, own: true }) } : {}),
    });
    this.tellGm(this.say.gmRecorded(entry.name, old !== undefined));
    return `${old ? 'Updated' : 'Recorded'}: ${entry.name} (${entry.id}, ${entry.kind}).`;
  }

  /** Whom of the scenario a narration names, the players know from then on. */
  private meet(narration: string): void {
    const state = this.scenarioState;
    if (!state) return;
    const { scenario } = this.activeScenario();
    const before = state.met ?? this.log.recent(LOOK_BACK).reduce<Met[]>((met, event) => (event.type === 'narration' ? meeting(scenario, met, event.text, '') : met), []);
    const met = meeting(scenario, before, narration, state.locationId);
    if (!state.met || JSON.stringify(met) !== JSON.stringify(state.met)) this.saveScenario({ ...state, met });
  }

  /** What the party has done in this scenario so far. */
  private get journal(): JournalEntry[] {
    const state = this.scenarioState;
    if (!state) return [];
    const prefix = `${state.id}:`;
    const won = (this.store.get<string[]>(WON_KEY) ?? []).filter((id) => id.startsWith(prefix)).map((id) => id.slice(prefix.length));
    // The fight that is still going on has no result yet.
    const fighting = this.store.get<string>(FIGHTING_KEY);
    return state.journal ?? rebuilt(state, this.encountersFought.filter((id) => won.includes(id) || `${prefix}${id}` !== fighting), won);
  }

  /** Writes down how a fight of the scenario went; one the GM made up goes by its enemies. */
  private recordFight(enc: Encounter, winner: Side | 'none', played: string | undefined): void {
    const state = this.scenarioState;
    if (!state) return;
    const planned = played?.startsWith(`${state.id}:`) ? played.slice(state.id.length + 1) : undefined;
    const enemies = [...new Set(Object.values(enc.combatants).filter(({ side }) => side === 'enemy').map(({ name }) => name.replace(/ \d+$/, '')))];
    const kind = winner === 'party' ? 'won' : winner === 'enemy' ? 'lost' : 'left';
    this.saveScenario({ ...state, journal: written(this.journal, { kind, ...(planned ? { id: planned } : { id: enemies.join(', '), own: true }) }) });
  }

  /** How many different encounters of those that stand ready again the party has won. */
  private get gatesWon(): number {
    const { scenario } = this.activeScenario();
    const won = this.store.get<string[]>(WON_KEY) ?? [];
    return scenario.encounters.filter(({ id, again }) => again && won.includes(`${scenario.id}:${id}`)).length;
  }

  /** Records the flags that count won fights, with what follows from them. */
  private countWins(): string[] {
    const { scenario, state } = this.activeScenario();
    const reached = scenario.flags.filter(({ id, wins }) => wins !== undefined && wins <= this.gatesWon && !state.flags.includes(id));
    return reached.map(({ id }) => this.markFlag(id));
  }

  /** Throws for a fact the game counts itself and that has not come about: a lost fight, or the same one twice, does not count. */
  private notBeforeWon(flagIds: readonly string[]): void {
    const { scenario, state } = this.activeScenario();
    const needs = flagIds.map((flagId) => (state.flags.includes(flagId) ? 0 : (scenario.flags.find(({ id }) => id === flagId)?.wins ?? 0)));
    const least = needs.length > 0 ? Math.min(...needs) : 0;
    if (least > this.gatesWon) throw new GameError(`Not yet: that takes ${least} different fights won, and the party has won ${this.gatesWon}. The game records it by itself`);
  }

  /** Records that a flag has become true, or that the party has found a clue. */
  markFlag(flagId: string): string {
    const { scenario, state } = this.activeScenario();
    const flag = scenario.flags.find((entry) => entry.id === flagId);
    const clue = flag ? undefined : scenario.clues.find((entry) => entry.id === flagId);
    if (clue) {
      if (!state.clues?.includes(clue.id)) this.saveScenario({ ...state, clues: [...(state.clues ?? []), clue.id] });
      this.tellGm(this.say.gmClue(clue.text));
      return `Recorded in the players' journal: ${clue.text}`;
    }
    if (!flag) throw new GameError(`"${flagId}" is not a flag of this scenario. Known: ${scenario.flags.map((entry) => entry.id).join(', ')}`);
    this.notBeforeWon([flag.id]);
    if (!state.flags.includes(flag.id)) this.saveScenario({ ...state, flags: [...state.flags, flag.id], journal: written(this.journal, { kind: 'fact', id: flag.id }) });
    this.tellGm(this.say.gmFlag(flag.description, this.humanGm ? this.dueRewards().map((reward) => reward.description) : []));
    // A flag recorded before is looked at again: what it should have brought and did not is given now.
    return `Recorded: ${flag.description}${this.giveWhatFollows()}`;
  }

  /**
   * Gives the rewards the scenario ties to a flag that is recorded or to the
   * place the party is at, so that none is lost because nobody asked for it,
   * and says what was given for the GM to tell. One that cannot be given now,
   * with nobody standing to take it, waits for the next flag or arrival.
   */
  /** The rewards whose flag is recorded or whose place the party is at, and that were not given. */
  private dueRewards() {
    const { scenario, state } = this.activeScenario();
    return scenario.rewards.filter(
      ({ id, follows }) => !state.rewards.includes(id) && follows !== undefined && (follows.flags?.some((flag) => state.flags.includes(flag)) || follows.location === state.locationId),
    );
  }

  private giveWhatFollows(): string {
    const due = this.dueRewards();
    // A player in the GM's seat hands rewards out by their own hand: the GM screen shows which are due.
    if (this.humanGm) return due.length > 0 ? ` Due and not given yet: ${due.map((reward) => reward.id).join(', ')}.` : '';
    let told = '';
    for (const reward of due) {
      try {
        told += ` Reward ${reward.id} given: ${this.grantReward(reward.id)}`;
      } catch (error) {
        if (!(error instanceof GameError)) throw error;
      }
    }
    return told;
  }

  /**
   * The Game Master sets right what was recorded by mistake: a flag that is not true after all, a clock at the
   * wrong step, a reward marked as given or not. Nothing is handed out or taken back by it: only the record changes.
   */
  amendScenario(change: { flag?: { id: string; on: boolean }; clock?: { id: string; step: number }; reward?: { id: string; given: boolean }; clue?: { id: string; on: boolean } }): string {
    const { scenario, state } = this.activeScenario();
    const known = <T extends { id: string }>(list: readonly T[], id: string, what: string): T => {
      const entry = list.find((candidate) => candidate.id === id);
      if (!entry) throw new GameError(`"${id}" is not a ${what} of this scenario. Known: ${list.map((candidate) => candidate.id).join(', ')}`);
      return entry;
    };
    const toggled = (ids: readonly string[], id: string, on: boolean): string[] => (on ? [...new Set([...ids, id])] : ids.filter((entry) => entry !== id));
    const next = { ...state };
    if (change.flag) next.flags = toggled(state.flags, known(scenario.flags, change.flag.id, 'flag').id, change.flag.on);
    if (change.clue) next.clues = toggled(state.clues ?? [], known(scenario.clues, change.clue.id, 'clue').id, change.clue.on);
    if (change.clock) {
      const clock = known(scenario.clocks, change.clock.id, 'clock');
      next.clocks = { ...state.clocks, [clock.id]: Math.min(clock.steps.length, Math.max(0, change.clock.step)) };
    }
    if (change.reward) next.rewards = toggled(state.rewards, known(scenario.rewards, change.reward.id, 'reward').id, change.reward.given);
    this.saveScenario(next);
    return 'Recorded.';
  }

  advanceClock(clockId: string, steps = 1): string {
    const { scenario, state } = this.activeScenario();
    const clock = scenario.clocks.find((entry) => entry.id === clockId);
    if (!clock) throw new GameError(`"${clockId}" is not a clock of this scenario. Known: ${scenario.clocks.map((entry) => entry.id).join(', ')}`);
    const at = Math.min(clock.steps.length, Math.max(0, (state.clocks[clock.id] ?? 0) + steps));
    this.saveScenario({ ...state, clocks: { ...state.clocks, [clock.id]: at } });
    this.tellGm(this.say.gmClock(clock.name, at, clock.steps.length, clock.steps[at - 1]));
    return at === 0
      ? `${clock.name}: no step taken yet.`
      : `${clock.name}: step ${at} of ${clock.steps.length}${at === clock.steps.length ? ' (the clock has run out)' : ''}. Now: ${clock.steps[at - 1]}`;
  }

  /** Hands out one of the scenario's rewards, once. Items go to the named character, or the first one standing. */
  grantReward(rewardId: string, characterId?: string): string {
    const { scenario, state } = this.activeScenario();
    const reward = scenario.rewards.find((entry) => entry.id === rewardId);
    if (!reward) throw new GameError(`"${rewardId}" is not a reward of this scenario. Known: ${scenario.rewards.map((entry) => entry.id).join(', ')}`);
    // Not an error: it may have come by itself with a flag or an arrival, and asking twice harms nothing.
    if (state.rewards.includes(reward.id)) return `The reward "${reward.id}" was already given: nothing is handed out twice.`;
    this.notBeforeWon(reward.follows?.flags ?? []);
    const living = this.party.filter((character) => !character.dead);
    if (living.length === 0) throw new GameError('There is nobody left to reward');
    const lines: string[] = [];
    const keeper = characterId ? this.character(characterId) : living[0]!;
    // Checked before anything is handed out, so that a reward is never given by halves.
    const unknown = reward.items.find((item) => !knownItem(item.index));
    if (unknown) throw new GameError(`The reward "${reward.id}" holds "${unknown.index}", which is neither SRD equipment nor an SRD magic item`);
    // A magic weapon or armor whose make the scenario leaves open is the kind someone in the party uses.
    const items = reward.items.map((item) => asCarried(keeper, item, this.content, { companions: living }));
    if (reward.xp) lines.push(this.awardXp(reward.xp * living.length, reward.description));
    // A reward is not refused for its weight: it may come by itself, with nobody to choose who carries it.
    if (items.length > 0 || reward.gp) lines.push(this.giveItems(keeper.id, items, reward.gp ?? 0, undefined, false));
    this.saveScenario({ ...this.scenarioState!, rewards: [...state.rewards, reward.id], journal: written(this.journal, { kind: 'reward', id: reward.id }) });
    return lines.join(' ') || `Reward "${reward.id}" recorded.`;
  }

  /** Starts one of the scenario's encounters with the creature counts for this party. */
  startScenarioEncounter(encounterId: string, options: { surprised?: Side; canHide?: boolean } = {}): CombatReport {
    const { scenario } = this.activeScenario();
    const played = `${scenario.id}:${encounterId}`;
    // A fight the party fled or lost can come again; one it won is over.
    if (!this.waived && this.store.get<string[]>(WON_KEY)?.includes(played) && !getEncounter(scenario, encounterId).again) {
      throw new GameError(`The party already won "${encounterId}": those enemies are beaten. For enemies that come back, or a new danger in the same place, use start_combat`, 'waivable');
    }
    // An encounter that comes again sends its teams in turn. One fought before there were teams sent the first.
    const teams = this.store.get<Record<string, number>>(TEAMS_KEY) ?? {};
    const last = teams[played] ?? (this.fought.includes(played) ? 1 : undefined);
    const team = nextTeam(scenario, encounterId, this.partyShape(), last, () => (this.rng.die(DRAW_GRAIN) - 1) / DRAW_GRAIN);
    const resolved = resolveEncounter(scenario, encounterId, { ...this.partyShape(), wins: this.store.get<number>(RUN_KEY) ?? 0, ...(team !== undefined ? { team } : {}) });
    if (resolved.creatures.length === 0) throw new GameError(`"${encounterId}" has no creatures to fight; run it as a scene`);
    const map = encounterMap(scenario, encounterId);
    const report = this.startCombat({
      monsters: resolved.creatures.map((group) => ({
        monster: group.monster,
        count: group.count,
        name: group.name,
        ...(group.zone !== undefined ? { zone: group.zone } : {}),
      })),
      ...(resolved.zones.length > 0 ? { zones: resolved.zones } : {}),
      ...(map ? { map } : {}),
      partyZone: 0,
      ...options,
    });
    this.store.set(FIGHTING_KEY, played);
    this.store.set(LAST_FOUGHT_KEY, encounterId);
    if (team !== undefined) this.store.set(TEAMS_KEY, { ...teams, [played]: team });
    if (!this.fought.includes(played)) this.store.set(FOUGHT_KEY, (this.fought = [...this.fought, played]));
    return report;
  }

  /** Whether a played encounter, "scenario:encounter", belongs to the scenario being played and stands ready again after it was won. */
  private comesAgain(played: string): boolean {
    if (!this.scenarioState) return false;
    const { scenario } = this.activeScenario();
    return scenario.encounters.some(({ id, again }) => again && played === `${scenario.id}:${id}`);
  }

  /** The encounter started last, by id; it stays after the fight. */
  get lastFought(): string | undefined {
    return this.store.get<string>(LAST_FOUGHT_KEY) ?? undefined;
  }

  /** The encounters of the scenario being played that were already started, by id. */
  get encountersFought(): string[] {
    const prefix = `${this.scenarioState?.id}:`;
    return this.fought.filter((entry) => entry.startsWith(prefix)).map((entry) => entry.slice(prefix.length));
  }

  /**
   * The GM's notes on the world, the scenario and the place the party is in,
   * secrets included. Never shown to players. The text stays the same until the
   * party moves, so the prompt cache can keep it between turns.
   */
  scenarioBrief(): string | undefined {
    if (!this.scenarioState) return undefined;
    const { scenario, state } = this.activeScenario();
    return renderGmNotes(scenario, { ...this.partyShape(), locationId: state.locationId, chronicle: state.chronicle, language: this.language });
  }

  /** Where the scenario stands: flags, rewards, clocks and what the GM has added to the world. Sent with every turn, apart from the notes. */
  scenarioProgress(): string | undefined {
    if (!this.scenarioState) return undefined;
    const { scenario, state } = this.activeScenario();
    const clocks = scenario.clocks.map((clock) => {
      const at = state.clocks[clock.id] ?? 0;
      return `- ${clock.name} (${clock.id}): step ${at} of ${clock.steps.length}${at > 0 ? `. Now: ${clock.steps[at - 1]}` : ''}`;
    });
    const world = renderChronicle(state.chronicle, state.locationId);
    const fought = this.encountersFought.filter((id) => !scenario.encounters.find((encounter) => encounter.id === id)?.again);
    const again = scenario.encounters.filter((encounter) => encounter.again).map((encounter) => encounter.id);
    const done = journalForGm(scenario, this.journal);
    return `${done ? `${done}\n\n` : ''}Scenario state. Flags recorded: ${state.flags.join(', ') || 'none'}. Rewards given: ${state.rewards.join(', ') || 'none'}.${fought.length > 0 ? ` Encounters already fought, not to be started again: ${fought.join(', ')}.` : ''}${again.length > 0 ? ` Encounters that can be started again and again, won or not: ${again.join(', ')}.` : ''} Clocks:
${clocks.join('\n') || '- none'}${world ? `\n\n${world}` : ''}`;
  }

  /** The scenario being played as its Game Master reads it, with every encounter as it would start for this party now. Never sent to a player. */
  gmScenario(): GmScenario | null {
    if (!this.scenarioState) return null;
    const { scenario } = this.activeScenario();
    const shape = { ...this.partyShape(), wins: this.store.get<number>(RUN_KEY) ?? 0 };
    const encounters = Object.fromEntries(
      scenario.encounters.map((encounter) => {
        const { creatures, rating } = resolveEncounter(scenario, encounter.id, shape);
        return [encounter.id, { creatures: creatures.map(({ monster, name, count }) => ({ monster, name, count })), ...(rating ? { xp: rating.xp, difficulty: rating.difficulty } : {}) }];
      }),
    );
    return { scenario, encounters };
  }

  /** Where the game stands behind the Game Master's screen. Never sent to a player. */
  gmState(): Omit<GmState, 'actions'> {
    const state = this.scenarioState;
    const won = new Set(this.store.get<string[]>(WON_KEY) ?? []);
    const fought = this.encountersFought;
    return {
      scenario: state && {
        locationId: state.locationId,
        flags: [...state.flags],
        clocks: { ...state.clocks },
        rewards: [...state.rewards],
        due: this.dueRewards().map((reward) => reward.id),
        clues: [...(state.clues ?? [])],
        fought,
        won: fought.filter((id) => won.has(`${state.id}:${id}`)),
        chronicle: structuredClone(state.chronicle),
      },
      finds: this.finds.waiting.map(({ id, what, place }) => ({ id, what, place })),
      poisons: this.hiddenPoisons,
      ...(this.foeSpells().length > 0 ? { foeSpells: this.foeSpells() } : {}),
      ...(this.legendaries().length > 0 ? { legendary: this.legendaries() } : {}),
      budget: this.fightBudget() ?? null,
      ...(this.encounter ? { fightXp: this.fightWorth(), ...(this.foeRolls.length > 0 ? { foeRolls: this.foeRolls } : {}) } : {}),
      ...(this.secretNotes.length > 0 ? { sentNotes: this.secretNotes.slice(-12).map(({ to, text }) => ({ to, text })) } : {}),
      raisable: this.raisable.map((character) => character.id),
      passive: Object.fromEntries([...this.characters.values()].map((character) => [character.id, sheetOf(character, this.content).passivePerception])),
    };
  }

  /* ------------------------------ GM suggestions ------------------------------ */

  /** What could be done next. One that starts with a character's name and a colon is for its player alone; `suggestionsFor` sorts them out. */
  get suggestions(): string[] {
    return [...this.nextSuggestions];
  }

  setSuggestions(actions: string[]): void {
    if (actions.length === 0 && this.nextSuggestions.length === 0) return;
    this.nextSuggestions = actions.slice(0, MAX_SUGGESTIONS);
    this.store.set(SUGGESTIONS_KEY, this.nextSuggestions);
    this.emit('suggestions');
  }
}
