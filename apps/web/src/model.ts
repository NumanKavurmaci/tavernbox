import type { Beat } from './battle/replay.ts';
import type {
  AbilityCheckEvent,
  CharacterBuild,
  CharacterSheet,
  CharacterView,
  ClientMessage,
  CombatLogEvent,
  CombatView,
  FoeView,
  GameEvent,
  GmFoundLine,
  GmInboxItem,
  GmMonster,
  GmNote,
  GmSearchKind,
  ShownPicture,
  GmScenario,
  RestAskedView,
  GmState,
  SavingThrowEvent,
  RollPreview,
  RollRequestView,
  ScenarioJournal,
  ServerMessage,
  ShopView,
  TableSettings,
  TableSettingsView,
  TurnOptions,
  ShelvedScenarioView,
  TimeView,
} from '@dnd/shared';

/**
 * What the screens draw. The connection layer (the live server or the mock table)
 * fills this in, so a change to the wire protocol stays inside that layer.
 *
 * Every number here arrives already worked out by the rules engine: the web app
 * shows modifiers, it never derives them.
 */

export type ConnectionStatus = 'connecting' | 'open' | 'closed';

export interface AbilityStat {
  /** Ability index as in the SRD data, such as "str". */
  key: string;
  score: number;
  modifier: number;
}

export interface SkillStat {
  /** Skill index as in the SRD data, such as "sleight-of-hand". */
  key: string;
  /** The ability the skill normally uses, such as "dex". */
  ability: string;
  modifier: number;
  proficient: boolean;
}

export interface AttackStat {
  /** The key of the weapon in the bag; the demo has none. */
  weapon?: string;
  name: string;
  attackBonus: number;
  /** Damage as text, such as "1d8+3". */
  damage: string;
  damageType: string;
}

export interface SlotStat {
  /** Spell level of the slot. */
  level: number;
  left: number;
  max: number;
}

export interface ResourceStat {
  /** Feature index, such as "second-wind". */
  key: string;
  left: number;
  max: number;
  /** The Long Rests it still needs, where one is not enough. */
  waits?: number;
}

export interface SpellStat {
  key: string;
  name: string;
  /** 0 for a cantrip. */
  level: number;
  concentration: boolean;
  ritual: boolean;
  /** Not prepared: it can be cast only as a Ritual. */
  ritualOnly: boolean;
}

/** The magic item a spell is cast from, with what it has left and what the casting takes. */
export type ItemSource = NonNullable<NonNullable<CharacterView['casts']>[number]['from']>;

/** A spell a magic item casts for the one who carries it. */
export interface ItemSpell extends SpellStat {
  /** The item has too little left for it until it recovers. */
  spent: boolean;
}

/** A magic item that casts spells, at the level the item gives them. */
export interface SpellItem {
  /** Its key in the bag. */
  key: string;
  name: string;
  charges: ChargeStat | null;
  spells: readonly ItemSpell[];
}

/** What a magic item does for its user apart from casting a spell. */
export type PowerOption = NonNullable<CharacterView['itemPowers']>[number];

/** An item with room for a spell cast into it: who carries it, and the slot levels that fit. */
export type StoreOption = NonNullable<TurnOptions['storing']>[number];

/** The charges of a magic item. */
export interface ChargeStat {
  left: number;
  max: number;
}

/** How a spell can be cast right now, outside a fight. */
export interface CastOption {
  spell: string;
  /** Null for a spell of the character's own. */
  from: ItemSource | null;
  /** 0 for a cantrip. */
  level: number;
  /** It does something only in a fight. */
  fightOnly: boolean;
  /** The GM tells what comes of it: it can be for somebody outside the party, so nobody has to be picked. */
  narrative?: boolean;
  /** Levels of the slots that can pay for it; for an item's spell the levels to choose from, each paid with charges. */
  slotLevels: readonly number[];
  /** It can be cast without a slot. */
  free: boolean;
  /** The casting without a slot is a Ritual. */
  ritual: boolean;
  /** The only one a casting without a slot works on, for some invocations: the caster. */
  freeFor: string | null;
  /**
   * Who it can be cast on, and for whom of them it does something. `perSlot`: how many more a slot
   * adds for each level above the spell's own. Null when there is nobody to pick.
   */
  targets: { ids: readonly string[]; useful: readonly string[]; max: number; perSlot?: number } | null;
  /** The conditions it can end, one at a time. */
  choices: readonly string[];
  /** What it rolls, by slot level; 0 without a slot. */
  rolls: Readonly<Record<number, RollPreview>>;
}

/** A spell that waits for its components, at a table that asks for them. */
export type LackingSpell = NonNullable<CharacterView['lacking']>[number];

/** A casting a player asks for. */
export type SpellCast = Omit<Extract<PlayerCommand, { type: 'cast' }>, 'type' | 'actorId'>;

export interface SpellcastingStat {
  ability: string;
  saveDc: number;
  attackBonus: number;
}

/** What a level-up or a change of prepared spells starts from. Only a live table has it. */
export interface CharacterProgress {
  /** The choices the character was made with. */
  build: CharacterBuild;
  sheet: CharacterSheet;
  /** The choices the next level asks for; null while the character cannot level up. */
  levelUpFields: readonly (keyof CharacterBuild)[] | null;
  /** What the next level can be in, where there is a choice of class. */
  levelUpClasses?: NonNullable<CharacterView['levelUpClasses']>;
  /** The character may change prepared spells now: all of them, or one. */
  spellChange: 'all' | 'one' | null;
  /** Of a character of several classes: whose spells, and how many. */
  spellChanges?: NonNullable<CharacterView['spellChanges']>;
  /** Build choices the last rest opened again. */
  restChoices: readonly (keyof RestChoices)[];
  /** Crafter: the items one of which can be made after the last Long Rest. */
  crafting: readonly string[];
  /** Diviner: the d20 rolls foretold for today that are still unused. */
  portent: readonly number[];
}

/** The choices a level-up sends. */
export type LevelUpChoices = Extract<ClientMessage, { type: 'level_up' }>['choices'];

/** Build choices a rest can open again. */
export type RestChoices = Extract<ClientMessage, { type: 'rest_choice' }>['choices'];

/** A condition that outlives the fight or trap that gave it. */
export type LastingCondition = NonNullable<CharacterView['conditions']>[number];

/** One kind of thing in the inventory. */
export interface EquipmentItem {
  /** Names the thing when it is put on, taken off or bound: two magic swords can share an index. */
  key: string;
  index: string;
  name: string;
  count: number;
  /** Set for armor and shields the character is trained to wear. */
  wear: 'armor' | 'shield' | null;
  worn: boolean;
  /** For those: the Armor Class with the piece on. */
  armorClass: number | null;
  /** Set for what can be used up outside a fight: drunk or handed to a friend, or taken by its owner alone. */
  use: 'drink' | 'self' | null;
  /** With `use`: the characters it would do something for right now. Null during a fight. */
  drinkers: readonly string[] | null;
  /** For a thing found in the story: what is worth remembering about it, and its worth in GP. */
  note: string | null;
  gp: number | null;
  magic: MagicTraits | null;
  /** Null for an item that holds none, and for other players' items. */
  charges: ChargeStat | null;
  /** For an item that keeps spells cast into it: the levels it has room for, and what waits in it. */
  stored: NonNullable<CharacterView['stored']>[string] | null;
  /** At a table that asks for spell components: whether the character casts with it, and the spells it is a component of. */
  casting?: NonNullable<CharacterView['inventory'][number]['casting']>;
  /** What has to come off, one of them at least, before this can be put on: names. */
  inTheWay: readonly string[];
}

/** What makes an item magic: where it is worn, the bond it asks for, and what it gives. */
export type MagicTraits = NonNullable<CharacterView['inventory'][number]['magic']>;

/** Something to put on or take off, or a magic item to attune to or let go of, by its key. */
export type ItemChange = Omit<Extract<ClientMessage, { type: 'attune' }>, 'type' | 'characterId'>;

/** Something the rules engine does for a character without asking, as the player can switch it on and off. */
export type AutomaticId = CharacterView['automatic'][number]['id'];
/** When: as soon as it helps, once the player has said yes to it, or not at all. */
export type AutomaticUse = 'always' | 'ask' | 'never';
/** What a player is asked before one of them is used. */
export type { ReactionAsked } from '@dnd/shared';

export interface PartyMember {
  id: string;
  name: string;
  className: string;
  /** Of a character of several classes: "Fighter 5 / Wizard 3". `className` is the first of them. */
  classLine?: string;
  species: string;
  level: number;
  hp: { current: number; max: number; temp: number };
  armorClass: number;
  /** What the Armor Class is made of, and the features that ask for no armor: on, or what turns them off. */
  armorClassFrom?: CharacterView['armorClassFrom'];
  unarmored?: NonNullable<CharacterView['unarmored']>;
  /** Walking speed in feet. */
  speed: number | null;
  /** What it adds to each saving throw, and what it notices without a roll. */
  saves?: ReadonlyArray<{ key: string; modifier: number }>;
  passivePerception?: number;
  /** Hit Point Dice: how many are left to spend on a Short Rest, and their sides. */
  hitDice?: { left: number; sides: number; /** Of a character of several classes: the dice left, as "5d10+3d6". */ dice?: string };
  /** The player who speaks for the character, when someone has picked it. */
  player: string | null;
  conditions: readonly string[];
  /** Outside a fight: what the character still carries, with where it came from and what ends it. */
  lasting?: readonly LastingCondition[];
  /** A familiar and a steed that stay with the character. */
  companions?: NonNullable<CharacterView['companions']>;
  /** What outlasts a fight on this character, such as Mage Armor. */
  longEffects?: CharacterView['longEffects'];
  /** The spells that go on between fights: its own, and those of others on it. */
  running?: NonNullable<CharacterView['running']>;
  /** The level, 1 to 6; what it takes away is already in the numbers. */
  exhaustion?: number;
  /** Days in a row without food, and whether the last one went without water: until both are met, a Long Rest takes no Exhaustion away. */
  hunger?: number;
  thirst?: true;
  /** The curses it bears, until Remove Curse or the like lifts them. */
  curses?: NonNullable<CharacterView['curses']>;
  /** Damage types it takes twice of. */
  vulnerabilities?: readonly string[];
  /** Dead for good, so nobody waits for this character. */
  dead?: boolean;
  /** The character belongs to this player, who alone may level it, equip it or take it out of the party. */
  mine: boolean;
  /** Whether the player the character belongs to is connected. */
  connected: boolean;
  /** Whether that player has sent an action for the round being collected. */
  submitted: boolean;
  /** The character this browser plays. */
  isMe: boolean;
  abilities: readonly AbilityStat[];
  skills: readonly SkillStat[];
  attacks: readonly AttackStat[];
  spellcasting: SpellcastingStat | null;
  /** Of a character that casts with several classes: the numbers of each. */
  casters?: ReadonlyArray<SpellcastingStat & { className: string }>;
  spellSlots: readonly SlotStat[];
  spells: readonly SpellStat[];
  /** The magic items that cast spells for the character. */
  spellItems: readonly SpellItem[];
  /** Set while spells can be cast outside a fight by whoever plays the character; those of the items come last. */
  casts?: readonly CastOption[];
  /** Outside a fight, at a table that asks for spell components: the spells the character cannot cast for want of them. */
  lacking?: readonly LackingSpell[];
  /** Outside a fight: what the magic items can do now, and those a spell could be cast into. */
  itemPowers?: readonly PowerOption[];
  storing?: readonly StoreOption[];
  /** Limited features and how many uses are left. */
  resources: readonly ResourceStat[];
  /** Experience Points, and how many the next level takes when there is one. */
  xp?: { current: number; next: number | null };
  /** Heroic Inspiration held. */
  heroicInspiration?: number;
  progress?: CharacterProgress;
  equipment?: {
    gp: number;
    /** The pounds carried and the most the character can carry, where the table counts them. */
    load?: NonNullable<CharacterView['load']>;
    items: readonly EquipmentItem[];
    /** Magic items the character is bound to or is binding to, out of at most `limit`. */
    attunement: { taken: number; limit: number };
  };
  automatic?: CharacterView['automatic'];
  /** At a table with the spell components rule, for whoever casts: whether the turn ends with a hand empty. */
  emptyHand?: boolean;
}

/** The class and level of a character in words, whatever it has of them. */
export const classText = ({ classLine, className, level }: Pick<PartyMember, 'classLine' | 'className' | 'level'>): string => classLine ?? `${className} ${level}`;

/** A move a player can send in a fight. */
export type PlayerCommand = Extract<ClientMessage, { type: 'command' }>['command'];

/** A d20 roll shown as a dice moment and in the log. */
export type D20Event = AbilityCheckEvent | SavingThrowEvent;

/** A d20 of a player's own that only the fight's report tells of: an attack, a Death Saving Throw or Initiative. */
export interface FightRoll extends Pick<D20Event, 'characterId' | 'characterName' | 'reason' | 'mode' | 'rolls' | 'natural' | 'modifier' | 'extra' | 'total'> {
  type: 'fight_roll';
  roll: 'attack' | 'death' | 'initiative';
  /** Null for Initiative, which only counts. */
  result: 'critical' | 'hit' | 'miss' | Extract<CombatLogEvent['events'][number], { type: 'death_save' }>['result'] | null;
  /** The Death Saving Throws made so far. */
  deathSaves?: { successes: number; failures: number };
}

/** A d20 whose result the dice card shows. */
export type LandedRoll = (D20Event | FightRoll) & {
  /** Rolled in a fight, which this very roll may have ended. */
  inFight?: true;
};

/** A spell that would help the roll the game waits for, and who can cast it. */
export type RollHelp = NonNullable<Extract<ServerMessage, { type: 'roll_request' }>['help']>[number];

/** A d20 the game waits for a player to roll, or a failed one Heroic Inspiration could roll again. */
export type RollRequest = Omit<RollRequestView, 'kind' | 'roll'> & {
  kind: RollRequestView['kind'] | FightRoll['roll'];
  roll: RollRequestView['roll'] | FightRoll['roll'];
  /** Whom an attack is aimed at, by name. */
  target?: string;
};

/** An action the GM offers at the end of a narration. */
export interface Suggestion {
  id: string;
  text: string;
  /** Meant for this player's character: no other player sees it. */
  own?: boolean;
}

/** Actions being collected from the party before the GM resolves them together. */
export interface RoundStatus {
  submitted: number;
  total: number;
  /** What this player sent. */
  myAction: string | null;
  /** A spell was cast with it, so it cannot be taken back. */
  fixed?: boolean;
  /** What the others sent, by character. */
  others?: ReadonlyArray<{ name: string; text: string }>;
  /** When the GM begins without the rest, as a time. */
  until?: number;
}

/** How a fight ended, with the field as it was left. */
export interface FightOver {
  winner: 'party' | 'enemy' | 'none';
  xp: number;
  combat: CombatView;
  close: () => void;
}

/** How one of the Game Master's actions went. `warning`: the game asks whether to go through with it all the same. */
export interface GmResult {
  ok: boolean;
  text: string;
  /** The action's own account, written for an AI GM: shown on request under what the table was told. */
  detail?: string;
  warning?: boolean;
}

/** One of the Game Master's actions and the fields it takes, as the server describes them. */
export interface GmForm {
  name: string;
  fields: unknown;
}

/** What a search of the story found, newest first. */
export interface GmFound {
  lines: GmFoundLine[];
  /** There is more, older than the last line. */
  more: boolean;
}

/** What the player in the Game Master's seat has before them, and what they can do from there. */
export interface GmDesk {
  /** The scenario being played, secrets included; null in free play. */
  scenario: GmScenario | null;
  /** Null until the server has said where the game stands. */
  state: GmState | null;
  inbox: readonly GmInboxItem[];
  /** What the players said that has been answered, newest first, as far back as this visit goes. */
  answered: readonly GmInboxItem[];
  /** Every action a GM can take, with its fields as a JSON Schema. */
  forms: readonly GmForm[];
  /** One of the GM's actions, by the name and with the fields the server knows. `force` goes through a warning. */
  act(name: string, args: Record<string, unknown>, force?: boolean): Promise<GmResult>;
  /** Tells the story in writing, with up to four next steps offered to the players. */
  narrate(text: string, suggestions?: string[], /** The entries of the inbox this answers; without them it answers all. */ answers?: number[]): boolean;
  /** Takes entries off the inbox: these, or all of them. */
  done(ids?: number[]): void;
  /** Leaves what is left of the waiting enemy's turn to the game. */
  auto(): void;
  /** A note that only this member of the table sees. */
  note(to: string, text: string): boolean;
  /** Tells the table that the GM is writing. Safe to call on every keystroke. */
  typing(): void;
  /** Every monster of the game, to pick from. */
  monsters: readonly GmMonster[];
  /** The GM's own notes, kept with the table. */
  notes: readonly GmNote[];
  /** Keeps this list of notes in place of the one kept. */
  keepNotes(notes: GmNote[]): void;
  /** Looks through what has happened. */
  /** Looks through everything that has happened; `before` asks for what is older than that line. */
  search(text: string, kind: GmSearchKind, before?: number): Promise<GmFound>;
}

export interface OwnRoll {
  roll: LandedRoll;
  /** Of a character this player has, but does not speak for now. */
  spare: boolean;
}

export interface GameView {
  status: ConnectionStatus;
  /** The player who is the Game Master, by username; absent where the AI is. */
  gmName?: string;
  /** Set for the player in the Game Master's seat. */
  gm?: GmDesk;
  /** The members of the table, for handing the Game Master's seat over. */
  members?: readonly string[];
  /** Hands the Game Master's seat to a member or to the AI; absent for whoever may not. */
  seatGm?: (to: { username: string } | 'ai', summary?: string) => void;
  /** False until the first successful connection, to tell "server is off" from "connection dropped". */
  everConnected: boolean;
  /** True for the in-browser demo table, which talks to no server. */
  mock: boolean;
  events: readonly GameEvent[];
  gmBusy: boolean;
  /** A player in the Game Master's seat is writing what happens next. */
  gmWriting?: boolean;
  /** Narration the GM is still writing. */
  draft: string;
  error: string | null;
  /** Something wrong that stays true until it is fixed, such as a server of another version. */
  notice: string | null;
  /** The picture the Game Master has put on the table, and (for the GM) putting one there or taking it away. */
  shown?: ShownPicture | null;
  show?: (picture: ShownPicture | null) => void;
  /** Notes from the Game Master for this player alone, oldest first, and putting one away. */
  secretNotes?: readonly { id: number; from: string; text: string }[];
  dismissNote?: (id: number) => void;
  /** Every note the Game Master wrote for this player alone, oldest first: put away or not, it can be read again. */
  keptNotes?: readonly { from: string; text: string }[];
  /** A check or save that was rolled just now, for the dice moment. History never sets it. */
  liveCheck: LandedRoll | null;
  dismissCheck(): void;
  /** That roll, when it is this player's to watch land. */
  landing?: OwnRoll | null;
  /** This player's die is still rolling: the rest of the view is as it was before, and no move is taken yet. */
  rolling?: boolean;
  /** What the fight is showing right now, one thing after the other; the rest of the view stands at that moment. */
  beat?: Beat;
  /** A fight is about to begin: the word about it stands, and this takes it away. */
  fightOpening?: () => void;
  /** Whom that fight is against, as far as it is known by then. */
  fightFoes?: readonly FoeView[];
  /** A fight this player saw end, until they go back to the story. */
  fightOver?: FightOver;
  /** Goes straight to where the fight stands by now. */
  skipReplay?: () => void;
  /** The dice have shown how the roll went, so the rest may follow. */
  tellResult?: () => void;
  /** The roll the game waits for, and when the server makes it by itself (milliseconds since 1970). */
  rollRequest?: RollRequest | null;
  /** This player wants no dice screen in a fight. */
  quietDice?: boolean;
  rollDeadline?: number | null;
  /** Roll it, or spend Heroic Inspiration (`accept`) or not. */
  answerRoll?: (characterId: string, accept: boolean) => void;
  /** Spells of this player's own characters that would help the roll the game waits for. */
  rollHelp?: readonly RollHelp[];
  helpRoll?: (help: RollHelp) => void;
  /** The Short Rest that waits for the players' choices, and when the game chooses by itself. */
  restAsked?: { rest: RestAskedView; deadline: number | null } | null;
  chooseRest?: (characterId: string, hitDice: number, slots: number[]) => void;
  /** The party's name, once the server has said it. */
  partyName: string | null;
  /** The scenario being played. */
  scenarioId: string | null;
  /** The scenarios the party left and can go back to, the one left last first. */
  shelved?: readonly ShelvedScenarioView[];
  /** Who founded the party, when that is someone else: only they may leave the scenario in play. */
  founder?: string;
  /** What the table decided for itself; absent when the server has no such settings. */
  settings?: TableSettingsView;
  /** Changes them, for whoever founded the party. Resolves with what went wrong, or null. */
  saveSettings?: (settings: TableSettings) => Promise<string | null>;
  /** Where the party is, when the server says so. */
  scene: string | null;
  /** What the party has done in the scenario being played. */
  journal?: ScenarioJournal;
  /** What food and fuel is left, in a scenario that counts them. */
  supplies?: { food: number; fuel: number };
  /** The time of day in the story; absent when the server keeps no clock. */
  time?: TimeView;
  /** A picture of that place to set the mood behind the story, when there is one. */
  sceneImage: string | null;
  party: readonly PartyMember[];
  /** Pick the character this browser plays, or let go of it with null. Absent when the table assigns it. */
  claim?: (characterId: string | null) => void;
  /**
   * Add a character to the party and play it, in the place of this player's own if that one is dead. Returns false when it could not be sent; the
   * server's answer is a new party, or an error. Absent when the table has fixed characters.
   */
  createCharacter?: (build: CharacterBuild) => boolean;
  /** Rolls 4d6 for the scores of a new character; every set rolled so far is in `abilityRolls`, oldest first. */
  rollAbilities?: () => boolean;
  abilityRolls?: ReadonlyArray<readonly number[]>;
  /** The party already has as many characters as the server allows. */
  partyFull?: boolean;
  /** Take a character out of the party; its player keeps it. The server's answer is a new party, or an error. */
  removeCharacter?: (characterId: string) => void;
  /** Take a character to its next level with these choices. The server's answer is a new party, or an error. */
  levelUp?: (characterId: string, choices: LevelUpChoices) => boolean;
  /** Replace a character's prepared spells. */
  prepareSpells?: (characterId: string, spells: string[], classId?: CharacterBuild['classId']) => boolean;
  /** The seller the party stands before, with the wares and what is paid for what the characters carry. */
  shop?: ShopView | null;
  /** Buy or sell there: `item` is the key of the ware or of the thing in the bag. */
  trade?: (kind: 'buy' | 'sell', characterId: string, item: string, count: number) => void;
  /** Hand something from the bag to a friend, by its key, outside a fight. */
  give?: (characterId: string, item: string, to: string, count: number) => void;
  /** Hands coins to a friend; with null they are split evenly among everybody alive. */
  giveGold?: (characterId: string, to: string | null, gp: number) => void;
  /** Put something on or take it off, outside a fight. */
  equip?: (characterId: string, change: ItemChange) => void;
  /** Attune to a magic item or end the bond, outside a fight. */
  attune?: (characterId: string, change: ItemChange) => void;
  /** Let the rules engine use something by itself, or keep it from doing so. */
  setAutomatic?: (characterId: string, id: AutomaticId, use: AutomaticUse) => void;
  /** At a table with the spell components rule: whether the character ends its turns with a hand empty. */
  setEmptyHand?: (characterId: string, on: boolean) => void;
  /** Make a build choice that a rest opened again. */
  chooseAfterRest?: (characterId: string, choices: RestChoices) => void;
  /** Crafter: make one of the items the last Long Rest offers. */
  craft?: (characterId: string, item: string) => void;
  /** A Wizard copies the spell of a Spell Scroll in the bag into the spellbook. */
  copyScroll?: (characterId: string, item: string) => void;
  /** Give every character below a scenario's first level the Experience Points for it, without starting the scenario. */
  raiseParty?: (scenarioId: string) => void;
  /** Start a scenario at its opening scene, `resume` one where the party left it, or go back to free play with null. Absent when the table cannot choose. */
  startScenario?: (id: string | null, resume?: boolean) => void;
  /** The fight in progress, as the server describes it. */
  combat: CombatView | null;
  /** Send a move in the fight. The rules engine checks it; a refusal comes back as an error. */
  command?: (command: PlayerCommand) => void;
  suggestions: readonly Suggestion[];
  round: RoundStatus | null;
  /** Returns false when the action could not be sent. */
  act(text: string, cast?: SpellCast): boolean;
  /** Take back an action that has not been resolved yet. Absent when the table does not collect rounds. */
  retract?: () => void;
  /** Stop the GM's turn that is running. Absent where the table does not allow it. */
  stopGm?: () => void;
  /** Ask the GM to go on without waiting for the others. */
  proceed?: () => void;
  roll(expression: string, reason?: string): void;
}
