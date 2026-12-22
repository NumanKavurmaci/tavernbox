import { EventEmitter } from 'node:events';
import type { ClientMessage, ServerMessage, User } from '@dnd/shared';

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
  leave(): void {
    this.readyState = 3;
    this.emit('close');
  }
  last<T extends ServerMessage['type']>(type: T): Extract<ServerMessage, { type: T }> | undefined {
    return this.got.filter((message): message is Extract<ServerMessage, { type: T }> => message.type === type).at(-1);
  }
}

export const ada: User = { id: 'u-ada', username: 'ada' };
export const bora: User = { id: 'u-bora', username: 'bora' };
/** A logger that says nothing. */
export const quiet = { info: () => {}, error: () => {} };

