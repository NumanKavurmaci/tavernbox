import type { Ability, Skill } from './abilities.ts';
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

/** A d20 the player is asked about. */
export interface RollRequest {
  /**
   * The name of the roll: the d20 has not been rolled, and is when the player
   * says so. `inspiration`: it failed, and the player may spend Heroic
   * Inspiration to roll it again.
   */
  kind: PlayerRoll | 'inspiration';
  characterId: string;
  /** What the roll is. */
  roll: PlayerRoll;
  ability?: Ability;
  skill?: Skill;
  /** What the roll is against or for: the spell, the hazard, the weapon. */
  source: string;
  /** An attack roll: the name of the creature it is made against. */
  target?: string;
  /** Everything added to the die, by where it comes from. */
  bonuses: RollBonus[];
  mode: RollMode;
  advantage: string[];
  disadvantage: string[];
  /** `inspiration`: the roll that failed. */
  failed?: { rolls: number[]; natural: number; total: number };
  /** The answer when nobody is there to give one. */
  fallback: boolean;
}

export interface Decisions {
  /** The player's answer: roll it, or spend the Heroic Inspiration. Throws `PendingRoll` while there is none. */
  ask(request: RollRequest): boolean;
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
   * question; a question nobody attends gets its fallback at once.
   */
  run<T>(live: Rng, attended: (request: RollRequest) => boolean, work: (rng: Rng, decisions: Decisions) => T): ExchangeOutcome<T> {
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

const questionOf = (request: RollRequest): string => `${request.kind} ${request.roll} ${request.characterId}`;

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
