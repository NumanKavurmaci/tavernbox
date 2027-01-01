import type { ServerMessage } from '@dnd/shared';
import { config } from '../config.ts';
import type { Game } from '../game.ts';
import type { Phrases } from '../phrases.ts';
import type { GmTurnResult, runGmTurn } from './gm.ts';
import { gmTrouble } from './trouble.ts';

interface Logger {
  info(details: object, message: string): void;
  error(details: object, message: string): void;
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

  /** Runs a GM turn now, or right after the one in progress. */
  request(): void {
    if (this.closed) return;
    if (this.running) this.queued = true;
    else void this.run();
  }

  /** No turn starts any more: the table closed, or a player took the seat. A turn that runs is told to its end. */
  stop(): void {
    this.closed = true;
    this.queued = false;
  }

  /** The AI sits down again. */
  open(): void {
    this.closed = false;
  }

  async run(): Promise<void> {
    this.turns += 1;
    const turn = this.turns;
    this.setBusy(true, turn);
    try {
      const result: GmTurnResult = await this.gmTurn(this.game, (text) => this.broadcast({ type: 'narration_delta', text, turn }));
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
      this.logger.error({ err: error }, 'GM turn failed');
      this.broadcast({
        type: 'error',
        code: 'gm-failed',
        message: this.say.gmFailed(gmTrouble(error, config.gm.provider).kind),
      });
    } finally {
      this.setBusy(false, turn);
    }
    if (this.queued) {
      this.queued = false;
      void this.run();
    }
  }

  private setBusy(busy: boolean, turn: number): void {
    this.running = busy;
    this.broadcast({ type: 'gm_status', busy, turn });
  }
}
