import { EventEmitter } from 'node:events';
import { RuleError, type CombatCommand } from '@dnd/rules-engine';
import { LEFT_TABLE, type ClientMessage, type RollRequestView, type ServerMessage, type User } from '@dnd/shared';
import type { Game } from './game.ts';

/** A browser at the table, for the tests: it keeps what the server sent it. */
export class Seat extends EventEmitter {
  readonly OPEN = 1;
  readyState = 1;
  readonly got: ServerMessage[] = [];
  send(data: string): void {
    this.got.push(JSON.parse(data) as ServerMessage);
  }
  say(message: ClientMessage): void {
    this.emit('message', JSON.stringify(message));
  }
  /** How many times the server asked whether this connection is still there. */
  pings = 0;
  /** A connection that is still there answers. */
  answers = true;
  ping(): void {
    this.pings += 1;
    if (this.answers) this.emit('pong');
  }
  terminate(): void {
    this.drop();
  }
  /** The server sends this browser away. */
  close(): void {
    this.drop();
  }
  /** The player leaves the table on purpose. */
  leave(): void {
    this.readyState = 3;
    this.emit('close', 1000, Buffer.from(LEFT_TABLE));
  }
  /** The connection is lost: the phone slept, or the network failed. */
  drop(): void {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.emit('close', 1006, Buffer.alloc(0));
  }
  last<T extends ServerMessage['type']>(type: T): Extract<ServerMessage, { type: T }> | undefined {
    return this.got.filter((message): message is Extract<ServerMessage, { type: T }> => message.type === type).at(-1);
  }
}

export const ada: User = { id: 'u-ada', username: 'ada' };
export const bora: User = { id: 'u-bora', username: 'bora' };
/** A logger that says nothing. */
export const quiet = { info: () => {}, error: () => {} };

/* ------------------------------ a fight played through ------------------------------ */

/** The party's next move from the options the server offers. */
export function move(game: Game): CombatCommand {
  const view = game.combatView()!;
  const options = view.options!;
  const actorId = view.currentId;
  const attack = options.actions > 0 ? options.attacks.find((entry) => !entry.extra && entry.targets.length > 0) : undefined;
  if (attack) return { type: 'attack', actorId, targetId: attack.targets[0]!.id, weapon: attack.weapon };
  return { type: 'end_turn', actorId };
}

/** Plays a fight to its end, making every roll the game asks for. Returns what it asked. */
export function fight(game: Game, answer: (request: RollRequestView) => boolean = () => true): RollRequestView[] {
  const asked: RollRequestView[] = [];
  for (let steps = 0; game.inCombat && steps < 600; steps += 1) {
    const request = game.rollRequest();
    if (request) {
      asked.push(request);
      game.answerRoll(request.characterId, answer(request));
      continue;
    }
    const command = move(game);
    try {
      game.command(command);
    } catch (error) {
      if (!(error instanceof RuleError)) throw error;
      game.command({ type: 'end_turn', actorId: command.actorId });
    }
  }
  if (game.inCombat) throw new Error('The fight did not end');
  return asked;
}
