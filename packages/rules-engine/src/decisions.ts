import type { Ability, Skill } from './abilities.ts';
import type { AskedReaction } from './character.ts';
import type { RollMode } from './d20.ts';
import type { Rng } from './rng.ts';

/**
 * What the engine leaves to a player in the middle of resolving something:
 * the d20 Tests of their character are rolled when its player says so, and
 * Heroic Inspiration is spent only when its player chooses to.
 *
 * The engine does not wait. When it has a question nobody has answered yet it
 * throws `PendingRoll`, and whatever it was doing is run again from the start
 * once the answer is in, with the same dice as before. `RollExchange` keeps
 * those dice and the answers.
 */

/** One line of what is added to a d20: a flat number, or a die that is rolled with it. */
export interface RollBonus {
  label: string;
  value?: number;
  dice?: string;
}

/** A die a friend adds to one d20 Test before it is rolled, such as the d4 of Guidance. */
export interface RollAid {
  label: string;
  /** Without a sign, such as "1d4". */
  dice: string;
}

/** The aid as the one who rolls sees it among the bonuses. */
export const aidBonuses = (aid: readonly RollAid[] = []): RollBonus[] => aid.map(({ label, dice }) => ({ label, dice: `+${dice}` }));

/**
 * The d20s a player rolls for their own character: a saving throw, an
 * ability check, an attack roll, a Death Saving Throw and Initiative. Which
 * of them a table leaves to its players is a table rule (`TableRules.playerRolls`).
 */
export const PLAYER_ROLLS = ['save', 'check', 'attack', 'death', 'initiative'] as const;
export type PlayerRoll = (typeof PLAYER_ROLLS)[number];

/** What a player is asked about a feature or a spell their character could use this moment. */
export interface ReactionAsked {
  /** `monster`: a Reaction out of an enemy's stat block, by its `name`. `ready`: what the character holds back with the Ready action, by its `name`. */
  id: AskedReaction | 'monster' | 'ready';
  name?: string;
  /**
   * What just happens. `attack`: `by` attacks `target`, and no die is rolled yet. `hit`: the attack is about to land; without
   * `target`, it has landed on somebody else.
   * `miss`: an attack of `by` on `target` is about to miss. `damage`: `target` is about to take `amount`. `hurt`: `target`
   * has taken it from `by`. `leave`: `by` walks out of reach. `near`: `by` comes into it. `spell`: `by` casts one.
   * `fall`: `target` drops `amount` feet. `failed`: a d20 of `target` just failed. `dying`: `target` is about to make a
   * Death Saving Throw. `struck`: `by`'s own attack has hit `target`. `ended`: `by` has ended its turn next to the creature asked.
   */
  when: 'attack' | 'hit' | 'miss' | 'damage' | 'hurt' | 'leave' | 'near' | 'spell' | 'fall' | 'failed' | 'dying' | 'struck' | 'ended';
  /** Names of the creatures it is about. */
  by?: string;
  target?: string;
  amount?: number;
  /** `failed`: which d20 Test it was, what it came to, and what it had to reach. Without `dc` for an attack roll: the Armor Class is not told. */
  test?: Pick<RollAsked, 'roll' | 'ability' | 'skill' | 'source' | 'target'> & { total: number; dc?: number };
  /** The level of the spell slot it would spend. */
  slot?: number;
  /** Uses of the feature the character has left, this one included. */
  left?: number;
  /** `ready`: names of the friends an area held back would catch as well. */
  caught?: string[];
}

/** A d20 the player is asked about, or a feature they may use on somebody's. */
export interface RollRequest {
  /**
   * The name of the roll: the d20 has not been rolled, and is when the player
   * says so. `inspiration`: it failed, and the player may spend Heroic
   * Inspiration to roll it again. `reaction`: no roll of theirs at all, but
   * whether to use what `reaction` names; what belongs to a roll is empty.
   */
  kind: PlayerRoll | 'inspiration' | 'reaction';
  characterId: string;
  /** What the roll is. */
  roll: PlayerRoll;
  ability?: Ability;
  skill?: Skill;
  /** What the roll is against or for: the spell, the hazard, the weapon. */
  source: string;
  /** An attack roll: the name of the creature it is made against. */
  target?: string;
  /** A saving throw somebody else forces: their name, who need not be the one whose turn it is. */
  by?: string;
  /** Everything added to the die, by where it comes from. */
  bonuses: RollBonus[];
  mode: RollMode;
  advantage: string[];
  disadvantage: string[];
  /** `inspiration`: the roll that failed. */
  failed?: { rolls: number[]; natural: number; total: number };
  /** `reaction`: what could be used, and on what. */
  reaction?: ReactionAsked;
  /** The answer when nobody is there to give one. */
  fallback: boolean;
}

export interface Decisions {
  /** The player's answer: roll it, or spend the Heroic Inspiration. Throws `PendingRoll` while there is none. */
  ask(request: RollRequest): boolean;
  /** Whether a Game Master plays this enemy and is asked before it uses a Reaction. */
  plays?(id: string): boolean;
}

/** The engine stopped at a question for a player. Nothing has changed; run it again with the answer. */
export class PendingRoll extends Error {
  constructor(readonly request: RollRequest) {
    super(`Waiting for ${request.characterId}`);
    this.name = 'PendingRoll';
  }
}

export type ExchangeOutcome<T> = { done: true; value: T } | { done: false; request: RollRequest };

/**
 * One piece of engine work that may stop for a player any number of times.
 * Every run replays the dice of the run before and rolls on from there, so
 * what was rolled before a question stays rolled.
 */
export class RollExchange {
  private readonly dice: Array<{ sides: number; face: number }> = [];
  private readonly answers: Array<{ question: string; value: boolean }> = [];
  private waiting: RollRequest | undefined;

  /**
   * Runs `work`. `attended` says whether someone is there to answer a
   * question; a question nobody attends gets its fallback at once. `plays`
   * names the enemies whose Reactions somebody is asked about too.
   */
  run<T>(live: Rng, attended: (request: RollRequest) => boolean, work: (rng: Rng, decisions: Decisions) => T, plays?: (id: string) => boolean): ExchangeOutcome<T> {
    let die = 0;
    let answer = 0;
    const rng: Rng = {
      die: (sides) => {
        const rolled = this.dice[die];
        if (rolled && rolled.sides !== sides) throw new Error(`A replayed roll took another turn: d${sides} where a d${rolled.sides} was rolled`);
        const face = rolled?.face ?? live.die(sides);
        if (!rolled) this.dice.push({ sides, face });
        die += 1;
        return face;
      },
    };
    const decisions: Decisions = {
      ...(plays ? { plays } : {}),
      ask: (request) => {
        const question = questionOf(request);
        if (answer === this.answers.length) {
          if (attended(request)) throw new PendingRoll(request);
          this.answers.push({ question, value: request.fallback });
        }
        const given = this.answers[answer++]!;
        if (given.question !== question) throw new Error(`A replayed roll took another turn: ${question} where ${given.question} was asked`);
        return given.value;
      },
    };
    try {
      const value = work(rng, decisions);
      this.waiting = undefined;
      return { done: true, value };
    } catch (error) {
      if (!(error instanceof PendingRoll)) throw error;
      this.waiting = error.request;
      return { done: false, request: error.request };
    }
  }

  /** The question the last run stopped at. */
  get request(): RollRequest | undefined {
    return this.waiting;
  }

  /** Answers the question the last run stopped at; run again to go on. */
  answer(value: boolean): void {
    if (!this.waiting) throw new Error('There is no question to answer');
    this.answers.push({ question: questionOf(this.waiting), value });
    this.waiting = undefined;
  }
}

const questionOf = (request: RollRequest): string => `${request.kind} ${request.reaction?.id ?? request.roll} ${request.characterId}`;

/** Without anyone to ask, every question gets its fallback. */
export const decide = (decisions: Decisions | undefined, request: RollRequest): boolean => (decisions ? decisions.ask(request) : request.fallback);

/** A d20 Test as its player sees it before the die is rolled: what it is and everything that goes into it. */
export type RollAsked = Omit<RollRequest, 'kind' | 'failed' | 'fallback'>;

/** Leaves a d20 Test to the player of the character that makes it: the die is rolled once they say so. */
export function askToRoll(decisions: Decisions | undefined, asked: RollAsked): void {
  decide(decisions, { ...asked, kind: asked.roll, fallback: true });
}

/**
 * Asks whether a d20 Test that just failed is rolled again with Heroic
 * Inspiration. `fallback` is the answer when nobody is there to give one.
 */
export const askToReroll = (decisions: Decisions | undefined, asked: RollAsked, failed: NonNullable<RollRequest['failed']>, fallback: boolean): boolean =>
  decide(decisions, { ...asked, kind: 'inspiration', failed, fallback });

/** Asks whether the character uses a feature or a spell the engine would otherwise use for it. With nobody there to answer it is used, as if it had not been asked, unless it would catch friends as well. */
export const askToReact = (decisions: Decisions | undefined, characterId: string, reaction: ReactionAsked): boolean =>
  decide(decisions, { kind: 'reaction', characterId, roll: 'attack', source: reaction.id, bonuses: [], mode: 'normal', advantage: [], disadvantage: [], reaction, fallback: reaction.caught === undefined });
