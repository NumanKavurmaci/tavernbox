import {
  DEFAULT_TABLE_RULES,
  RollExchange,
  RuleError,
  applyCombatant,
  applyCommand,
  autoTurn,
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
  deriveSheet,
  endEncounter,
  equip,
  freeEncounter,
  hitPointMaximum,
  cannotAct,
  hurt,
  lieInWait,
  inspiredOnce,
  levelUp,
  longRest,
  mend,
  monsterCombatant,
  relieve,
  title,
  rollDice,
  shortRest,
  makeBoard,
  seededRng,
  startEncounter,
  themeOfScene,
  suggestSlotRecovery,
  addItems,
  type Ability,
  type Character,
  type InventoryItem,
  type CharacterBuild,
  type CharacterSettings,
  type CharacterView,
  type CombatCommand,
  type CombatEvent,
  type Combatant,
  type ConditionId,
  type Content,
  type Decisions,
  type Encounter,
  type ExchangeOutcome,
  type MonsterDef,
  type PoisonDef,
  type RestChoice,
  type Rng,
  type RollMode,
  type RollRequest,
  type SaveConsequence,
  type SheetCheckResult,
  type SheetSaveResult,
  type Side,
  type Skill,
  type TableRules,
  itemIndex,
  itemUse,
  withItemTakers,
} from '@dnd/rules-engine';
import type { AbilityCheckEvent, CharacterEvent, CombatView, DiceRollEvent, RollRequestView, SavingThrowEvent, ScenarioView } from '@dnd/shared';
import {
  ChronicleEntrySchema,
  ScenarioLookupError,
  findPlace,
  encounterMap,
  loadScenario,
  partyBudget,
  partyRollAdvice,
  recordEntry,
  renderChronicle,
  renderGmBrief,
  renderWorldPrimer,
  resolveEncounter,
  type ChronicleEntry,
  type EncounterBudget,
  type EncounterMap,
  type PartySize,
  type Scenario,
} from '@dnd/scenarios';
import { allMonsters, findEquipment, findMonster, findSrd, loadSrd, srdContent } from '@dnd/srd-data';
import { combatView } from './combat-view.ts';
import { describeCombatEvents, seenEvents } from './describe.ts';
import type { EventLog } from './event-log.ts';
import { FIND_GEAR_GP, FIND_LIMIT, FIND_OFFERS, FIND_WAITS, FIND_WORTH, NO_FINDS, describeFind, findTier, luckyTier, placeKey, type Find, type Finds } from './finds.ts';
import { PHRASES, installLanguage, type Language, type Phrases } from './phrases.ts';
import type { SavedCharacter } from './party-save.ts';
import { SAMPLE_BUILDS } from './sample-party.ts';
import type { GameStore } from './store.ts';

/** A request the game refuses. `code` is stable; the message is for the GM and for logs. */
export class GameError extends Error {
  constructor(
    message: string,
    readonly code: 'unknown-character' | 'in-combat' | 'not-in-combat' | 'no-roll' | 'invalid' = 'invalid',
  ) {
    super(message);
    this.name = 'GameError';
  }
}

export type GameChange = 'party' | 'combat' | 'suggestions' | 'scenario' | 'roll';

interface CheckInput {
  characterId: string;
  ability?: Ability;
  skill?: Skill;
  dc: number;
  mode?: RollMode;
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
  surprised?: Side;
}

/** A number out of a text, the same every time. */
function seedOf(text: string): number {
  let hash = 2166136261;
  for (const letter of text) hash = Math.imul(hash ^ letter.codePointAt(0)!, 16777619);
  return hash >>> 0;
}

export interface CombatReport {
  /** What happened, in Turkish with the rules terms left in English. */
  lines: string[];
  /** Set when the fight ended. */
  over?: { winner: Side | 'none'; xp: number };
}

/** Engine work that stopped for a player, and how it goes on. */
interface OwedRoll {
  exchange: RollExchange;
  request: RollRequest;
  actor?: string;
  resume(): void;
  /** The report of the fight the roll belongs to; it fills up as the fight goes on. */
  report?: CombatReport;
}

const MAX_MONSTERS = 12;
const MAX_PARTY = 4;
const ENCOUNTER_KEY = 'encounter';
const SUGGESTIONS_KEY = 'suggestions';
const SEEDED_KEY = 'seeded';
const SCENARIO_KEY = 'scenario';
const FINDS_KEY = 'finds';
const FOUGHT_KEY = 'fought';

/** Whether the rule data, or the engine's own list of usable items, knows this index. */
const knownItem = (index: string): boolean => findEquipment(index) !== undefined || findSrd('magic-items', index) !== undefined || itemUse(index) !== undefined;

/** The build choices a rest opens again, by the feature the player knows them as. */
const REST_CHOICE_NAMES: Record<RestChoice, string> = { landType: 'Circle of the Land', fiendishResilience: 'Fiendish Resilience', companion: 'Primal Companion' };

/** What a rested character may choose again, for the rest's log line. */
const restChoiceLine = (character: Character, say: Phrases): string =>
  character.restChoices?.length ? say.mayChooseAgain(character.restChoices.map((field) => REST_CHOICE_NAMES[field]).join(say.and)) : '';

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
  private readonly rules: TableRules;
  /** The language the game is played in: the log, the scenarios and the GM's prose. */
  readonly language: Language;
  private readonly say: Phrases;
  private owed: OwedRoll | null = null;
  private finds: Finds = structuredClone(NO_FINDS);
  /** The scenario encounters that were started, as "scenario:encounter". */
  private fought: string[] = [];
  /** A fight whose Initiative is still being rolled, and what waits for it to begin. */
  private starting: { begun: Promise<void>; done: () => void } | null = null;
  /** The rolls the GM asked for wait for their players one after the other. */
  private asked: Promise<unknown> = Promise.resolve();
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
    this.rules = { ...DEFAULT_TABLE_RULES, ...options.rules };
    this.language = options.language ?? installLanguage();
    this.say = PHRASES[this.language];
    for (const character of this.store.loadCharacters()) this.characters.set(character.id, character);
    this.encounter = this.store.get<Encounter>(ENCOUNTER_KEY) ?? null;
    this.nextSuggestions = this.store.get<string[]>(SUGGESTIONS_KEY) ?? [];
    this.finds = this.store.get<Finds>(FINDS_KEY) ?? structuredClone(NO_FINDS);
    this.fought = this.store.get<string[]>(FOUGHT_KEY) ?? [];
    // Each telling of the GM's is a turn a find has waited through.
    this.log.subscribe((event) => {
      if (event.type === 'narration') this.ageFinds();
    });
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
  }

  /* ------------------------------ plumbing ------------------------------ */

  subscribe(listener: (change: GameChange) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(change: GameChange): void {
    for (const listener of this.listeners) listener(change);
  }

  /* ------------------------------ rolls the players make ------------------------------ */

  /**
   * Runs engine work that may stop for a player: a saving throw or an ability
   * check its player rolls, Heroic Inspiration its player may spend. `done`
   * gets the result, now or once the players have answered. Only one roll is
   * owed at a time; a second one that comes up meanwhile is made at once.
   */
  private exchange<T>(
    work: (rng: Rng, decisions: Decisions) => T,
    done: (value: T) => void,
    options: { report?: CombatReport; actor?: string; fail?: (error: unknown) => void; unattended?: boolean } = {},
  ): void {
    let exchange = new RollExchange();
    let asked = false;
    // A roll the table does not leave to its players is made at once, like one nobody is there for.
    const theirs = (request: RollRequest): boolean => request.kind === 'inspiration' || this.rules.playerRolls.includes(request.roll);
    const attended = (request: RollRequest): boolean => !options.unattended && this.owed === null && theirs(request) && this.attended(request.characterId);
    const resume = (): void => {
      let outcome: ExchangeOutcome<T>;
      try {
        try {
          outcome = exchange.run(this.rng, attended, work);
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
      if (options.report && this.encounter) this.emit('combat');
      this.owed = { exchange, request: outcome.request, resume, ...(options.report ? { report: options.report } : {}), ...(options.actor ? { actor: options.actor } : {}) };
      this.emit('roll');
    };
    resume();
  }

  /** Starts a roll the GM asked for once the ones asked before it are made. */
  private inTurn<T>(start: (resolve: (value: T) => void, fail: (error: unknown) => void) => void): Promise<T> {
    const made = this.asked.then(() => new Promise<T>(start));
    this.asked = made.catch(() => undefined);
    return made;
  }

  /** The roll the game waits for, as the table sees it. */
  rollRequest(): RollRequestView | null {
    if (!this.owed) return null;
    const { fallback: _fallback, ...request } = this.owed.request;
    return { ...request, characterName: this.characters.get(request.characterId)?.build.name ?? request.characterId, ...(this.owed.actor ? { actor: this.owed.actor } : {}) };
  }

  /**
   * The player's answer to the roll the game waits for: roll it, or spend
   * Heroic Inspiration on the roll that failed (`accept`). Returns the report
   * of the fight the roll belonged to, if it did.
   */
  answerRoll(characterId: string, accept: boolean): CombatReport | undefined {
    const owed = this.owed;
    if (!owed || owed.request.characterId !== characterId) throw new GameError('No roll is waiting for this character', 'no-roll');
    this.owed = null;
    // A saving throw or a check is rolled whatever the answer says; only Heroic Inspiration can be declined.
    owed.exchange.answer(owed.request.kind === 'inspiration' ? accept : true);
    try {
      owed.resume();
    } finally {
      if (this.owed === null) this.emit('roll');
    }
    return owed.report;
  }

  /** Makes the roll the game waits for as it would be made with nobody at the table. */
  settleRoll(): CombatReport | undefined {
    const owed = this.owed;
    return owed ? this.answerRoll(owed.request.characterId, owed.request.fallback) : undefined;
  }

  private noRollOwed(): void {
    const request = this.rollRequest();
    if (request) throw new RuleError('waiting-roll', `The game waits for ${request.characterName} to roll`);
  }

  private put(character: Character): void {
    this.characters.set(character.id, character);
    this.store.saveCharacter(character);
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

  private note(character: Character, kind: CharacterEvent['kind'], text: string, amount?: number): void {
    this.log.append({
      type: 'character',
      kind,
      characterId: character.id,
      characterName: character.build.name,
      text,
      ...(amount !== undefined ? { amount } : {}),
    });
  }

  private outsideCombat(what: string): void {
    if (this.encounter || this.starting) throw new GameError(`${what} is not possible in the middle of a fight`, 'in-combat');
  }

  /* ------------------------------ the party ------------------------------ */

  get party(): Character[] {
    return [...this.characters.values()];
  }

  views(): CharacterView[] {
    const views = this.party.map((character) => characterView(character, this.content, this.party));
    // Outside a fight the sheet says whom each potion would help; in one, the turn's own options do.
    return this.encounter ? views : views.map((view) => withItemTakers(view, this.party, this.content));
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

  /** Throws when the party has no room for another character right now. */
  checkRoom(): void {
    this.outsideCombat('Adding a character');
    if (this.characters.size >= MAX_PARTY) throw new GameError(`The party is full: ${MAX_PARTY} characters at most`);
  }

  private freeId(name: string): string {
    const base = slug(name) || 'character';
    let id = base;
    for (let n = 2; this.characters.has(id); n += 1) id = `${base}-${n}`;
    return id;
  }

  /** Brings a stored character of a player into the party, as it was when it last left one. */
  addCharacter(saved: SavedCharacter): Character {
    this.checkRoom();
    const character = { ...saved.character, id: this.freeId(saved.character.build.name) };
    this.store.register(character.id, saved);
    this.put(character);
    const sheet = deriveSheet(character.build, this.content);
    this.note(character, 'created', this.say.joined(sheet.name, sheet.level, sheet.className));
    this.emit('party');
    return character;
  }

  /** Throws BuildError when the build breaks the rules. */
  createCharacter(build: CharacterBuild, ownerId: string | null = null): Character {
    this.checkRoom();
    const id = this.freeId(build.name);
    const character = createCharacter(id, build, this.content);
    this.store.register(id, { ownerId });
    this.put(character);
    const sheet = deriveSheet(character.build, this.content);
    this.note(character, 'created', this.say.joined(sheet.name, sheet.level, sheet.className));
    this.emit('party');
    return character;
  }

  /** Takes a character out of the party. Its owner keeps it and can bring it to a party again. */
  removeCharacter(id: string): void {
    this.outsideCombat('Removing a character');
    const character = this.character(id);
    this.characters.delete(character.id);
    this.store.releaseCharacter(character.id);
    this.note(character, 'removed', this.say.left(character.build.name));
    this.emit('party');
  }

  /** Throws BuildError when the choices for the new level are missing or wrong. */
  levelUp(id: string, choices: Partial<CharacterBuild>): Character {
    this.outsideCombat('Levelling up');
    const character = this.character(id);
    if (!canLevelUp(character)) throw new GameError(`${character.build.name} does not have the Experience Points for the next level`);
    const next = levelUp(character, choices, this.content);
    this.put(next);
    const sheet = deriveSheet(next.build, this.content);
    this.note(next, 'level_up', this.say.leveledUp(sheet.name, sheet.level), sheet.level);
    this.emit('party');
    return next;
  }

  /**
   * Changes a character's prepared spells, which a rest allows once. Throws
   * RestError when no change is due or the new list breaks the rules.
   */
  prepareSpells(id: string, spells: readonly string[]): Character {
    this.outsideCombat('Changing prepared spells');
    const next = changePreparedSpells(this.character(id), this.content, spells);
    this.put(next);
    const names = spells.map((index) => this.content.spell(index)?.name ?? index);
    this.note(next, 'spells', this.say.prepared(next.build.name, names.join(', ')));
    this.emit('party');
    return next;
  }

  /**
   * Makes a build choice a rest opened again (the land of a Circle of the Land
   * Druid, a Fiend Warlock's Fiendish Resilience). Throws RestError when the
   * choice is not open or not one of the options.
   */
  restChoice(id: string, choices: Partial<Pick<CharacterBuild, RestChoice>>): Character {
    this.outsideCombat('Changing a rest choice');
    const next = changeRestChoices(this.character(id), this.content, choices);
    this.put(next);
    const made = Object.entries(choices).map(([field, value]) => `${REST_CHOICE_NAMES[field as RestChoice]}: ${title(String(value))}`);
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

  equip(id: string, change: { armor?: string | null; shield?: boolean }): void {
    this.outsideCombat('Changing armor');
    const character = structuredClone(this.character(id));
    equip(character, change, this.content);
    this.put(character);
    const view = characterView(character, this.content, this.party);
    this.note(character, 'equip', this.say.equipped(character.build.name, view.armorClass));
    this.emit('party');
  }

  setSettings(id: string, settings: Partial<CharacterSettings>): void {
    const character = structuredClone(this.character(id));
    // `reactions` holds one switch per feature: a change to one leaves the others as they were.
    const reactions = settings.reactions ? { reactions: { ...character.settings.reactions, ...settings.reactions } } : {};
    character.settings = { ...character.settings, ...settings, ...reactions };
    this.put(character);
    const combatant = this.encounter?.combatants[character.id];
    if (this.encounter && combatant) {
      combatant.settings = { ...character.settings };
      this.setEncounter(this.encounter);
    }
    this.emit('party');
  }

  /* ------------------------------ dice ------------------------------ */

  /**
   * The GM rewards a player with Heroic Inspiration. A character holds only
   * as much as the table's rules allow; returns one line for the GM.
   */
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

  rollDice(actor: string, expression: string, reason?: string): DiceRollEvent {
    const result = rollDice(expression, this.rng);
    // A bare number is not a roll: nothing would be rolled and the log would show it as one.
    if (result.terms.length === 0) throw new GameError(`"${expression}" has no dice in it; give an expression such as "2d6+3"`);
    return this.log.append({ type: 'dice_roll', actor, ...(reason ? { reason } : {}), result }) as DiceRollEvent;
  }

  /** An ability check rolled at once, with nobody asked. */
  abilityCheck(input: CheckInput): AbilityCheckEvent {
    let event: AbilityCheckEvent | undefined;
    this.rollCheck(input, (made) => (event = made), { unattended: true });
    return event!;
  }

  /** An ability check its player rolls: it waits for them when they are at the table. */
  askAbilityCheck(input: CheckInput): Promise<AbilityCheckEvent> {
    return this.inTurn((resolve, fail) => this.rollCheck(input, resolve, { fail }));
  }

  private rollCheck(input: CheckInput, done: (event: AbilityCheckEvent) => void, options: { fail?: (error: unknown) => void; unattended?: boolean }): void {
    const { characterId, reason, ...check } = input;
    const { id } = this.character(characterId);
    const work = (rng: Rng, decisions: Decisions) => characterCheck(this.character(id), this.content, { ...check, ...(reason ? { source: reason } : {}) }, rng, decisions);
    this.exchange(work, (result) => done(this.logCheck(this.character(id), result, reason)), options);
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

  private rollSave(input: SaveInput, done: (event: SavingThrowEvent) => void, options: { fail?: (error: unknown) => void; unattended?: boolean }): void {
    const { characterId, reason, poison, ability, dc, ...rest } = input;
    const { id } = this.character(characterId);
    const ready = poison === undefined ? undefined : this.poison(poison);
    const save = ready ? { ability: ready.ability, dc: ready.dc, onFail: ready.onFail } : { ability, dc };
    if (save.ability === undefined || save.dc === undefined) throw new GameError('A saving throw needs an ability and a DC, or a ready poison');
    if (rest.onFail) this.outsideCombat('A saving throw with a consequence');
    const source = reason ?? ready?.name;
    const asked = { ...rest, ...save, ability: save.ability, dc: save.dc, ...(source ? { source } : {}) };
    const work = (rng: Rng, decisions: Decisions) => characterSave(this.character(id), this.content, asked, rng, decisions);
    this.exchange(work, (result) => done(this.logSave(this.character(id), result, source)), options);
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
    const { damage, condition, also = [], played } = outcome ?? {};
    if (damage) this.note(character, 'damage', this.say.hurt(name, damage.taken, reason ?? title(damage.type ?? 'damage'), damage.dead ? 'dead' : damage.down ? 'down' : undefined, damage.hp), damage.taken);
    const given = [...(condition?.applied ? [condition.id] : []), ...also].map(title);
    if (given.length > 0 && condition) this.note(character, 'condition', this.say.afflicted(name, given.join(', '), reason, condition.ends));
    if (played) this.note(character, played.damage > 0 ? 'damage' : 'condition', this.say.playedOut(name, played.conditions.map(title).join(', '), played.rounds, played.damage, reason, played.dead ? 'dead' : played.down ? 'down' : undefined, played.hp), played.damage);
  }

  /** The GM ends a condition the story has cured. Returns one line for the GM. */
  endCondition(id: string, condition: ConditionId, reason?: string): string {
    this.outsideCombat('Ending a condition by hand');
    const character = structuredClone(this.character(id));
    if (relieve(character, (held) => held.id === condition).length === 0) throw new GameError(`${character.build.name} does not have the ${title(condition)} condition`);
    this.put(character);
    const text = this.say.relieved(character.build.name, title(condition), reason);
    this.note(character, 'condition', text);
    this.emit('party');
    return text;
  }

  /* ------------------------------ between fights ------------------------------ */

  /** Damage from a trap, a fall or another hazard. Returns one line for the GM. */
  damage(id: string, amount: number, reason: string): string {
    this.outsideCombat('Damage outside the turn order');
    const character = this.character(id);
    const result = hurt(character, this.content, amount);
    this.put(result.character);
    const text = this.say.hurt(character.build.name, amount, reason, result.character.dead ? 'dead' : result.down ? 'down' : undefined, result.character.hp);
    this.note(result.character, 'damage', text, amount);
    this.emit('party');
    return text;
  }

  heal(id: string, amount: number, reason: string): string {
    this.outsideCombat('Healing outside the turn order');
    const character = this.character(id);
    const result = mend(character, this.content, amount);
    this.put(result.character);
    const text = this.say.healed(character.build.name, result.healed, reason, result.character.hp);
    this.note(result.character, 'healing', text, result.healed);
    this.emit('party');
    return text;
  }

  /** Splits Experience Points evenly among the living characters. */
  awardXp(total: number, reason: string): string {
    const living = this.party.filter((character) => !character.dead);
    if (living.length === 0) throw new GameError('There is nobody left to earn Experience Points');
    const each = Math.floor(total / living.length);
    const ready: string[] = [];
    for (const character of living) {
      const next = { ...structuredClone(character), xp: character.xp + each };
      this.put(next);
      this.note(next, 'xp', this.say.gainedXp(character.build.name, each, reason), each);
      if (canLevelUp(next)) ready.push(character.build.name);
    }
    this.emit('party');
    return `Each of ${living.length} characters earns ${each} XP.${ready.length > 0 ? ` Ready to level up: ${ready.join(', ')}.` : ''}`;
  }

  giveItems(id: string, items: Array<{ index: string; count: number }>, gp = 0, from?: string): string {
    const character = structuredClone(this.character(id));
    if (items.length === 0 && gp === 0) throw new GameError('Nothing to give: name at least one item, or an amount of GP');
    for (const item of items) {
      if (!knownItem(item.index)) throw new GameError(`"${item.index}" is neither SRD equipment nor an SRD magic item`);
    }
    // "Potions of Healing" in the rule data is the plain Potion of Healing in a pack.
    items = items.map((item) => ({ ...item, index: itemIndex(item.index) }));
    // Coins that are spent have to be there.
    if (character.gp + gp < 0) throw new GameError(`${character.build.name} has only ${character.gp} GP`);
    const giver = from === undefined ? undefined : this.handOver(character, structuredClone(this.character(from)), items, gp);
    addItems(character.inventory, items);
    character.gp += gp;
    if (giver) this.put(giver);
    this.put(character);
    // In a fight the combatant keeps the count of what it can use.
    const fighting = this.encounter?.combatants[character.id];
    if (this.encounter && fighting) {
      for (const item of items) if (itemUse(item.index)) (fighting.items ??= {})[item.index] = (fighting.items[item.index] ?? 0) + item.count;
      this.setEncounter(this.encounter);
    }
    const parts = [...items.map((item) => `${item.count} x ${item.index}`), ...(gp !== 0 ? [`${gp} GP`] : [])];
    const text = giver ? this.say.handedOver(giver.build.name, character.build.name, parts.join(', ')) : this.say.received(character.build.name, parts.join(', '));
    this.note(character, 'items', text);
    this.emit('party');
    return text;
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
    if (this.finds.rolls >= FIND_LIMIT) throw new GameError('The party has found enough for now: nothing more turns up before its next rest');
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
      return `Nothing of use (${rolled}): what ${character.build.name} finds there is worthless, or not there at all. Tell it so; nothing is waiting.`;
    }
    const find: Find = { id: `f${finds.next}`, tier, what: what.trim(), place: place.trim(), gp: 0 };
    if (tier === 'uncommon' || tier === 'rare') find.offers = this.magicItems(tier);
    else find.gp = this.rollDice('GM', FIND_WORTH[tier === 'common' ? 'common' : 'plain'], reason).result.total;
    this.keepFinds({ ...finds, next: finds.next + 1, waiting: [...finds.waiting, find] });
    return describeFind(find, rolled);
  }

  /** A few magic items of the rules of one rarity, drawn at random. */
  private magicItems(rarity: 'uncommon' | 'rare'): string[] {
    const pool = loadSrd('magic-items')
      .filter((entry) => (entry.rarity as { name?: string } | undefined)?.name?.toLowerCase() === rarity)
      .map((entry) => entry.index);
    const drawn: string[] = [];
    while (drawn.length < FIND_OFFERS && pool.length > 0) drawn.push(...pool.splice(this.rng.die(pool.length) - 1, 1));
    return drawn;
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
      items = [{ index: as.index, count: 1 }];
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
    this.put(character);
    this.keepFinds({ ...this.finds, waiting: this.finds.waiting.filter((entry) => entry !== find) });
    const text = this.say.received(character.build.name, items.map((item) => (item.name ? `${item.name} (${item.gp} GP)` : `1 x ${item.index}`)).join(', '));
    this.note(character, 'items', text);
    this.emit('party');
    return text;
  }

  /**
   * Takes what one character hands to another out of the giver's pack and
   * purse. Everything has to be there, or nothing changes hands.
   */
  private handOver(taker: Character, giver: Character, items: ReadonlyArray<{ index: string; count: number }>, gp: number): Character {
    if (giver.id === taker.id) throw new GameError(`${giver.build.name} cannot hand something to themselves`);
    if (this.encounter) throw new GameError('Items and coins change hands between fights; in a fight a character uses its own items');
    if (gp < 0) throw new GameError('With "from", gp is what the giver hands over: give a positive amount');
    if (giver.gp < gp) throw new GameError(`${giver.build.name} has only ${giver.gp} GP`);
    for (const item of items) {
      const held = giver.inventory.find((entry) => entry.index === item.index);
      if (!held || held.count < item.count) throw new GameError(`${giver.build.name} has ${held && held.count > 0 ? `only ${held.count} x` : 'no'} ${item.index}`);
      held.count -= item.count;
    }
    giver.inventory = giver.inventory.filter((entry) => entry.count > 0);
    giver.gp -= gp;
    // What is no longer in the pack is no longer worn.
    const has = (index: string): boolean => giver.inventory.some((entry) => entry.index === index);
    if (giver.equipped.armor && !has(giver.equipped.armor)) delete giver.equipped.armor;
    if (giver.equipped.shield && !has('shield')) giver.equipped.shield = false;
    return giver;
  }

  /**
   * A Short Rest for the whole party. Each character spends Hit Point Dice
   * while a die would not be wasted, and a Wizard recovers the highest slots
   * Arcane Recovery allows.
   */
  shortRest(): string[] {
    this.outsideCombat('A Short Rest');
    this.keepFinds({ ...this.finds, rolls: 0 });
    const lines: string[] = [];
    for (const character of this.party.filter((c) => !c.dead)) {
      const sheet = deriveSheet(character.build, this.content);
      const missing = hitPointMaximum(sheet, character.longEffects) - Math.max(1, character.hp);
      const average = sheet.hitDie / 2 + 0.5 + sheet.abilityModifiers.con;
      const hitDice = Math.min(sheet.level - character.hitDiceSpent, Math.max(0, Math.round(missing / Math.max(1, average))));
      const rest = shortRest(character, this.content, this.rng, { hitDice, slotRecovery: suggestSlotRecovery(character, this.content) });
      this.put(rest.character);
      // What came back to spend is its own player's to know: the GM hears it, the table's log does not.
      const back = [
        rest.slotsRecovered.length > 0 ? this.say.slotsBack(rest.slotsRecovered) : '',
        Object.keys(rest.resourcesRecovered).length > 0 ? this.say.resourcesBack(Object.keys(rest.resourcesRecovered).map(title).join(', ')) : '',
      ];
      const told = (own: string[]) =>
        this.say.shortRest(
          character.build.name,
          [
            rest.hitDiceRolls.length > 0 ? this.say.spentHitDice(rest.hitDiceRolls.length, rest.hpRegained) : '',
            ...own,
            rest.character.spellChange === 'one' ? this.say.memorizeSpell : '',
            restChoiceLine(rest.character, this.say),
            rest.conditionsEnded.length > 0 ? this.say.conditionsGone(rest.conditionsEnded.map(title).join(', ')) : '',
          ].filter(Boolean),
          rest.character.hp,
        );
      this.note(rest.character, 'short_rest', told([]), rest.hpRegained);
      lines.push(told(back));
    }
    this.shareResilience();
    this.emit('party');
    return lines;
  }

  /** What those who rested together give each other: Celestial Resilience, Inspiring Leader, a Musician's song. */
  private shareResilience(): void {
    for (const character of sharedRestBenefits(this.party, this.content, this.rules)) this.put(character);
  }

  longRest(): string[] {
    this.outsideCombat('A Long Rest');
    // A new day: what was left lying is gone, and every place may be searched again.
    this.keepFinds({ ...NO_FINDS, next: this.finds.next });
    const lines: string[] = [];
    for (const character of this.party.filter((c) => !c.dead)) {
      const rest = longRest(character, this.content, this.rng, this.rules);
      this.put(rest.character);
      const changes = [
        this.say.mayPrepare(rest.character.spellChange),
        restChoiceLine(rest.character, this.say),
        rest.character.crafting?.open ? this.say.mayCraft : '',
        rest.conditionsEnded.length > 0 ? this.say.conditionsGone(rest.conditionsEnded.map(title).join(', ')) : '',
      ].filter(Boolean);
      const text = this.say.longRest(character.build.name, changes, rest.character.hp);
      this.note(rest.character, 'long_rest', text, rest.hpRegained);
      lines.push(text);
      // The day turned: a poison in the blood asked for its save while the character slept.
      for (const save of rest.lingering ?? []) {
        const taken = save.damage;
        const line = this.say.lingering(character.build.name, save.source, save.success, taken?.taken, save.ended, taken?.dead ? 'dead' : taken?.down ? 'down' : undefined, taken?.hp ?? rest.character.hp);
        this.note(rest.character, taken ? 'damage' : 'condition', line, taken?.taken);
        lines.push(line);
      }
    }
    this.shareResilience();
    this.emit('party');
    return lines;
  }

  /* ------------------------------ fights ------------------------------ */

  /** A fight is on, or one is waiting for its Initiative rolls. */
  get inCombat(): boolean {
    return this.encounter !== null || this.starting !== null;
  }

  combatView(): CombatView | null {
    return this.encounter ? combatView(this.encounter) : null;
  }

  /** The fight as the GM may know it: every number, both sides. */
  combatBrief(): string | undefined {
    const enc = this.encounter;
    if (!enc) return undefined;
    const zoneName = (id: string) => enc.zones.find((zone) => zone.id === id)?.name ?? id;
    const rows = enc.order.map((id) => {
      const c = enc.combatants[id]!;
      const state = c.dead ? 'dead' : c.hp === 0 ? 'down' : `${c.hp}/${c.hpMax} HP`;
      const conditions = [...new Set(c.conditions.map((s) => s.id))].join(', ');
      return `- ${c.name} (${c.side}, id ${c.id}): ${state}, AC ${c.ac}, in ${zoneName(c.zone)}${conditions ? `, ${conditions}` : ''}${id === currentId(enc) ? '  <- acting now' : ''}`;
    });
    return `Round ${enc.round}. Zones: ${enc.zones.map((zone) => zone.name).join(' - ')}.\n${rows.join('\n')}`;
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
  rateFight(monsters: CombatSetup['monsters']): { xp: number; budget: EncounterBudget } {
    const budget = this.fightBudget();
    if (!budget) throw new GameError('There is no living character to fight');
    return { xp: monsters.reduce((sum, entry) => sum + this.resolveMonster(entry.monster).xp * (entry.count ?? 1), 0), budget };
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
    const names = setup.zones?.length ? setup.zones.slice(0, 5) : ['Near', 'Far'];
    const zones = names.map((name, index) => ({ id: `z${index + 1}`, name }));
    const zoneAt = (index: number | undefined, fallback: number) => zones[Math.min(Math.max(0, index ?? fallback), zones.length - 1)]!.id;

    const combatants: Combatant[] = fighters.map((character) => characterCombatant(character, this.content, zoneAt(setup.partyZone, 0)));
    const total = setup.monsters.reduce((sum, entry) => sum + (entry.count ?? 1), 0);
    if (total < 1) throw new GameError('A fight needs at least one monster');
    if (total > MAX_MONSTERS) throw new GameError(`At most ${MAX_MONSTERS} monsters in one fight`);
    const seen = new Map<string, number>();
    for (const entry of setup.monsters) {
      const def = this.resolveMonster(entry.monster);
      const count = entry.count ?? 1;
      if (count < 1) continue;
      const groupTotal = setup.monsters.filter((other) => this.resolveMonster(other.monster).index === def.index).reduce((sum, other) => sum + (other.count ?? 1), 0);
      for (let n = 0; n < count; n += 1) {
        const number = (seen.get(def.index) ?? 0) + 1;
        seen.set(def.index, number);
        const label = entry.name && count === 1 ? entry.name : `${entry.name ?? def.name}${groupTotal > 1 ? ` ${number}` : ''}`;
        combatants.push(monsterCombatant(def, { id: `${def.index}-${number}`, name: label, zone: zoneAt(entry.zone, zones.length - 1) }));
      }
    }

    // The map has dice of its own, seeded by the place: the same ground every time, and the fight's dice are not shifted by it.
    const board = makeBoard(
      { zones: zones.map((zone, index) => ({ ...zone, ...setup.map?.zones[index] })), theme: setup.map?.theme ?? themeOfScene(this.scenarioView()?.scene) },
      seededRng(seedOf(setup.map?.seed ?? names.join('|'))),
    );
    const fight = { zones, combatants, board, ...(setup.canHide !== undefined ? { canHide: setup.canHide } : {}), ...(setup.surprised ? { surprised: setup.surprised } : {}) };
    const report: CombatReport = { lines: [] };
    // Initiative is each player's own roll: the fight begins once the last of them is made.
    let done = (): void => undefined;
    const starting = { begun: new Promise<void>((resolve) => (done = resolve)), done: (): void => done() };
    const begin = (): void => {
      if (this.starting === starting) this.starting = null;
      starting.done();
    };
    this.starting = starting;
    try {
      this.exchange(
        (rng, decisions) => startEncounter(fight, rng, decisions),
        (started) => {
          begin();
          this.record(started.encounter, started.events, report);
          this.advance(report);
        },
        { report },
      );
    } catch (error) {
      begin();
      throw error;
    }
    return report;
  }

  /** Resolves once the fight being started has its Initiative order. At once when none is waiting for its rolls. */
  fightBegun(): Promise<void> {
    return this.starting?.begun ?? Promise.resolve();
  }

  /** Logs one batch of engine events and keeps the fight. */
  private record(encounter: Encounter, events: readonly CombatEvent[], report: CombatReport): void {
    this.setEncounter(encounter);
    const lines = describeCombatEvents(events, encounter, this.language);
    if (events.length > 0) this.log.append({ type: 'combat', events: seenEvents(events, encounter), lines });
    report.lines.push(...lines);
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
    if (guard >= 200 || !current || current.side === 'party') return this.emit('combat');
    this.exchange(
      (rng, decisions) => autoTurn(enc, rng, decisions),
      (turn) => {
        this.record(turn.encounter, turn.events, report);
        this.advance(report, guard + 1);
      },
      { report, actor: current.name },
    );
  }

  /** Writes the fight back to the characters, shares out Experience Points and clears the fight. */
  private finish(report: CombatReport): void {
    const enc = this.encounter;
    if (!enc?.over) return;
    const survivors: Character[] = [];
    for (const character of this.party) {
      const combatant = enc.combatants[character.id];
      if (!combatant) continue;
      const next = applyCombatant(character, combatant);
      this.put(next);
      if (!next.dead) survivors.push(next);
    }
    report.over = { ...enc.over };
    this.setEncounter(null);
    if (enc.over.winner === 'party' && enc.over.xp > 0 && survivors.length > 0) {
      report.lines.push(this.awardXp(enc.over.xp, this.say.fightReason));
    }
    this.emit('party');
    this.emit('combat');
  }

  /**
   * A player's move. In a fight it is a turn command; outside one only spells,
   * features and items make sense, and they resolve at once. Throws RuleError when
   * the rules do not allow it.
   */
  command(command: CombatCommand): CombatReport {
    const report: CombatReport = { lines: [] };
    if (this.encounter) {
      const actor = this.encounter.combatants[command.actorId];
      if (!actor || actor.side !== 'party') throw new RuleError('not-your-character', 'Players command only their own characters');
      this.noRollOwed();
      const enc = this.encounter;
      this.exchange(
        (rng, decisions) => applyCommand(enc, command, rng, decisions),
        (result) => {
          this.record(result.encounter, result.events, report);
          this.advance(report);
        },
        { report, actor: actor.name },
      );
      return report;
    }
    if (command.type !== 'cast' && command.type !== 'feature' && command.type !== 'item') {
      throw new RuleError('not-in-combat', 'There is no fight going on: describe what your character does instead');
    }
    const actor = this.character(command.actorId);
    if (actor.dead || actor.hp <= 0) throw new RuleError('incapacitated', `${actor.build.name} cannot act right now`);
    const present = this.party.filter((character) => !character.dead);
    const free = freeEncounter(present.map((character) => characterCombatant(character, this.content, 'here')));
    const result = applyCommand(free, command, this.rng);
    for (const character of present) this.put(applyCombatant(character, result.encounter.combatants[character.id]!));
    const lines = describeCombatEvents(result.events, result.encounter, this.language);
    this.log.append({ type: 'combat', events: seenEvents(result.events, result.encounter), lines });
    report.lines.push(...lines);
    this.emit('party');
    return report;
  }

  /** The GM ends a fight early: the enemies flee or surrender, or the party escapes. */
  endCombat(winner: Side | 'none', xp = 0): CombatReport {
    if (!this.encounter) throw new GameError('There is no fight to end', 'not-in-combat');
    // A roll the fight waited for is not made any more.
    if (this.owed?.report) {
      this.owed = null;
      this.emit('roll');
    }
    const report: CombatReport = { lines: [] };
    const ended = endEncounter(this.encounter, winner);
    if (ended.encounter.over && xp > 0) ended.encounter.over.xp = xp;
    this.record(ended.encounter, ended.events, report);
    this.finish(report);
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
    if (this.loadedScenario?.id !== state.id) this.loadedScenario = loadScenario(state.id, this.language);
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
    return { id: scenario.id, title: scenario.title, locationId: place.id, locationName: place.name, scene: place.scene };
  }

  /**
   * Starts a scenario at its opening scene. Pass null to go back to free play.
   * The characters keep their level, Experience Points, equipment and wounds
   * from whatever they played before. Nothing else carries over: each scenario
   * stands on its own. They enter at the level they have: `raiseParty` is the
   * players' choice to come up to the scenario's level first.
   */
  startScenario(id: string | null): void {
    this.outsideCombat('Changing the scenario');
    if (id === null) {
      this.store.endAdventure();
      return this.saveScenario(null);
    }
    const scenario = loadScenario(id, this.language);
    this.loadedScenario = scenario;
    this.store.startAdventure(scenario, this.party);
    this.setSuggestions([]);
    this.saveScenario({ id: scenario.id, locationId: scenario.start.location, flags: [], clocks: {}, rewards: [], chronicle: [] });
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
    const place = findPlace(scenario, state.chronicle, id);
    if (!place) throw new GameError(`"${id}" is not a location of this scenario or a place you have recorded`);
    return place;
  }

  moveParty(locationId: string): string {
    const place = this.place(locationId);
    if (this.party.length > 0 && this.party.every((character) => cannotAct(character))) throw new GameError('Nobody in the party can walk: heal someone, end what holds them or let the party rest first');
    this.saveScenario({ ...this.activeScenario().state, locationId: place.id });
    return `The party is now at ${place.name} (${place.id}).`;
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
    const entry = parsed.data;
    if (scenario.locations.some((location) => location.id === entry.id)) throw new GameError(`"${entry.id}" is a location of the scenario; pick another id`);
    if (entry.at !== undefined && entry.at !== entry.id) this.place(entry.at);
    const known = state.chronicle.some(({ id }) => id === entry.id);
    this.saveScenario({ ...state, chronicle: recordEntry(state.chronicle, entry) });
    return `${known ? 'Updated' : 'Recorded'}: ${entry.name} (${entry.id}, ${entry.kind}).`;
  }

  markFlag(flagId: string): string {
    const { scenario, state } = this.activeScenario();
    const flag = scenario.flags.find((entry) => entry.id === flagId);
    if (!flag) throw new GameError(`"${flagId}" is not a flag of this scenario. Known: ${scenario.flags.map((entry) => entry.id).join(', ')}`);
    if (!state.flags.includes(flag.id)) this.saveScenario({ ...state, flags: [...state.flags, flag.id] });
    return `Recorded: ${flag.description}`;
  }

  advanceClock(clockId: string, steps = 1): string {
    const { scenario, state } = this.activeScenario();
    const clock = scenario.clocks.find((entry) => entry.id === clockId);
    if (!clock) throw new GameError(`"${clockId}" is not a clock of this scenario. Known: ${scenario.clocks.map((entry) => entry.id).join(', ')}`);
    const at = Math.min(clock.steps.length, Math.max(0, (state.clocks[clock.id] ?? 0) + steps));
    this.saveScenario({ ...state, clocks: { ...state.clocks, [clock.id]: at } });
    return at === 0
      ? `${clock.name}: no step taken yet.`
      : `${clock.name}: step ${at} of ${clock.steps.length}${at === clock.steps.length ? ' (the clock has run out)' : ''}. Now: ${clock.steps[at - 1]}`;
  }

  /** Hands out one of the scenario's rewards, once. Items go to the named character, or the first one standing. */
  grantReward(rewardId: string, characterId?: string): string {
    const { scenario, state } = this.activeScenario();
    const reward = scenario.rewards.find((entry) => entry.id === rewardId);
    if (!reward) throw new GameError(`"${rewardId}" is not a reward of this scenario. Known: ${scenario.rewards.map((entry) => entry.id).join(', ')}`);
    if (state.rewards.includes(reward.id)) throw new GameError(`The reward "${reward.id}" was already given`);
    const living = this.party.filter((character) => !character.dead);
    if (living.length === 0) throw new GameError('There is nobody left to reward');
    const lines: string[] = [];
    const keeper = characterId ? this.character(characterId) : living[0]!;
    // Checked before anything is handed out, so that a reward is never given by halves.
    const unknown = reward.items.find((item) => !knownItem(item.index));
    if (unknown) throw new GameError(`The reward "${reward.id}" holds "${unknown.index}", which is neither SRD equipment nor an SRD magic item`);
    if (reward.xp) lines.push(this.awardXp(reward.xp * living.length, reward.description));
    if (reward.items.length > 0 || reward.gp) lines.push(this.giveItems(keeper.id, reward.items, reward.gp ?? 0));
    this.saveScenario({ ...this.scenarioState!, rewards: [...state.rewards, reward.id] });
    return lines.join(' ') || `Reward "${reward.id}" recorded.`;
  }

  /** Starts one of the scenario's encounters with the creature counts for this party. */
  startScenarioEncounter(encounterId: string, options: { surprised?: Side; canHide?: boolean } = {}): CombatReport {
    const { scenario } = this.activeScenario();
    const resolved = resolveEncounter(scenario, encounterId, this.partyShape());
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
    const played = `${scenario.id}:${encounterId}`;
    if (!this.fought.includes(played)) this.store.set(FOUGHT_KEY, (this.fought = [...this.fought, played]));
    return report;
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
    return [renderWorldPrimer({ secrets: true, language: this.language }), renderGmBrief(scenario, { ...this.partyShape(), locationId: state.locationId, chronicle: state.chronicle })].join('\n\n');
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
    const fought = this.encountersFought;
    return `Scenario state. Flags recorded: ${state.flags.join(', ') || 'none'}. Rewards given: ${state.rewards.join(', ') || 'none'}.${fought.length > 0 ? ` Encounters already fought, not to be started again: ${fought.join(', ')}.` : ''} Clocks:
${clocks.join('\n') || '- none'}${world ? `\n\n${world}` : ''}`;
  }

  /* ------------------------------ GM suggestions ------------------------------ */

  get suggestions(): string[] {
    return [...this.nextSuggestions];
  }

  setSuggestions(actions: string[]): void {
    if (actions.length === 0 && this.nextSuggestions.length === 0) return;
    this.nextSuggestions = actions.slice(0, 4);
    this.store.set(SUGGESTIONS_KEY, this.nextSuggestions);
    this.emit('suggestions');
  }
}
