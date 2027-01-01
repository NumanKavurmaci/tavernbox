import type { ServerMessage } from '@dnd/shared';
import { config } from '../config.ts';
import type { Game } from '../game.ts';
import type { Phrases } from '../phrases.ts';
import { gmPrice } from './backends/pricing.ts';
import type { GmUsage } from './backends/types.ts';
import type { GmTurnResult, runGmTurn } from './gm.ts';
import { gmTrouble } from './trouble.ts';

interface Logger {
  info(details: object, message: string): void;
  error(details: object, message: string): void;
}

/** Fails as soon as the signal is given, and never otherwise. */
const aborted = (signal: AbortSignal): Promise<never> =>
  new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason as Error), { once: true }));

/** The table stopped the turn: its time was up, or a player had enough of it. */
class TurnStopped extends Error {
  constructor(readonly told: string) {
    super(told);
    this.name = 'TurnStopped';
  }
}

/**
 * The Game Master's seat with the AI in it: the one GM turn that may run at a table at a time, and the one that
 * follows it when something happened meanwhile.
 */
export class AiSeat {
  private running = false;
  private turns = 0;
  /** Something happened while the GM was busy that it should narrate next. */
  private queued = false;
  private closed = false;
  /** What players said at the same time and a small model answers one after the other: each puts its line into the log. */
  private readonly waiting: Array<() => void> = [];
  /** Stops the turn that is running. */
  private halt: AbortController | undefined;

  constructor(
    private readonly game: Game,
    private readonly gmTurn: typeof runGmTurn,
    private readonly logger: Logger,
    private readonly say: Phrases,
    private readonly broadcast: (message: ServerMessage) => void,
  ) {}

  /** Whether a turn is running: the players wait for it before they say more. */
  get busy(): boolean {
    return this.running;
  }

  /** Why no turn may begin any more today, by the limits the table set itself; undefined while one may. */
  get barred(): string | undefined {
    const { gmSpendLimit, gmTurnsPerDay } = this.game.settingsView().current;
    const { turns, usd } = this.game.gmUse;
    if (gmTurnsPerDay !== null && turns >= gmTurnsPerDay) return this.say.gmTurnsSpent(gmTurnsPerDay);
    return gmSpendLimit !== null && usd >= gmSpendLimit ? this.say.gmMoneySpent(gmSpendLimit) : undefined;
  }

  /** A player stops the turn that is running. What the GM has done in it so far stays done. */
  cancel(by: string): void {
    this.halt?.abort(new TurnStopped(this.say.gmStopped(by)));
  }

  /** Runs a GM turn now, or right after the one in progress. */
  request(): void {
    if (this.closed) return;
    if (this.running) this.queued = true;
    else void this.run();
  }

  /**
   * Whether lines said at the same time are answered one by one. A model on this computer weighs one line a turn: of
   * several it heard the last alone, and the others were told without their dice and their coins.
   */
  get oneByOne(): boolean {
    return config.gm.provider === 'local';
  }

  /** Answers each of these lines in a turn of its own, after the turn in progress. */
  answerEach(lines: ReadonlyArray<() => void>): void {
    this.waiting.push(...lines);
    if (this.closed) this.sayRest();
    else if (!this.running) this.next();
  }

  /** The next line that waits goes to the log and is answered. False when none does. */
  private next(): boolean {
    const say = this.waiting.shift();
    if (!say) return false;
    say();
    void this.run();
    return true;
  }

  /** Nobody answers the lines that still wait, but what the players wrote is kept. */
  private sayRest(): void {
    for (const say of this.waiting.splice(0)) say();
  }

  /** No turn starts any more: the table closed, or a player took the seat. A turn that runs is told to its end. */
  stop(): void {
    this.closed = true;
    this.queued = false;
    this.sayRest();
  }

  /** The AI sits down again. */
  open(): void {
    this.closed = false;
  }

  async run(): Promise<void> {
    const { barred } = this;
    if (barred) {
      this.sayRest();
      return this.broadcast({ type: 'error', code: 'gm-limit', message: barred });
    }
    this.turns += 1;
    const turn = this.turns;
    this.setBusy(true, turn);
    const halt = new AbortController();
    this.halt = halt;
    const seconds = this.game.settingsView().current.gmTurnLimit;
    // The clock is the GM's: it stands still while the turn waits for a player to roll.
    let left = seconds ?? 0;
    const tick = (): void => {
      if (this.game.rollRequest() === null) left -= 1;
      if (left <= 0) halt.abort(new TurnStopped(this.say.gmTooSlow(seconds!)));
      else clock = setTimeout(tick, 1000);
    };
    let clock = seconds === null ? undefined : setTimeout(tick, 1000);
    /** What the calls of a turn that never ends have cost: one that ends says so itself. */
    let spent = 0;
    let calls = 0;
    const trace = {
      usage: (usage: GmUsage): void => {
        calls += 1;
        spent += gmPrice(config.gm, usage) ?? 0;
      },
      tool: (): void => {},
    };
    try {
      const show = (text: string): void => {
        if (!halt.signal.aborted) this.broadcast({ type: 'narration_delta', text, turn });
      };
      // Stopped, the players go on at once; what the provider still has to say about it is of no interest to anyone.
      const result: GmTurnResult = await Promise.race([this.gmTurn(this.game, show, config.gm, trace, halt.signal), aborted(halt.signal)]);
      if (result.modelCalls > 0) this.game.countGmTurn(result.costUsd);
      this.game.log.append({ type: 'narration', text: result.narration });
      this.game.setSuggestions(result.suggestions);
      this.logger.info(
        {
          ms: result.durationMs,
          modelCalls: result.modelCalls,
          costUsd: result.costUsd,
          inputTokens: result.inputTokens,
          cacheReadTokens: result.cacheReadTokens,
          outputTokens: result.outputTokens,
        },
        'GM turn finished',
      );
    } catch (error) {
      if (calls > 0 || error instanceof TurnStopped) this.game.countGmTurn(spent);
      if (error instanceof TurnStopped) {
        this.game.dropAsked();
        this.logger.info({ turn, costUsd: spent }, 'GM turn stopped');
        this.broadcast({ type: 'error', code: 'gm-stopped', message: error.told });
        return;
      }
      this.logger.error({ err: error }, 'GM turn failed');
      // The next line would fail the same way.
      this.sayRest();
      this.broadcast({
        type: 'error',
        code: 'gm-failed',
        message: this.say.gmFailed(gmTrouble(error, config.gm.provider).kind),
      });
    } finally {
      clearTimeout(clock);
      this.halt = undefined;
      this.setBusy(false, turn);
      if (!this.next() && this.queued) {
        this.queued = false;
        void this.run();
      }
    }
  }

  private setBusy(busy: boolean, turn: number): void {
    this.running = busy;
    this.broadcast({ type: 'gm_status', busy, turn });
  }
}
