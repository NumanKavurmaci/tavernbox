import { ClientMessageSchema, type ErrorCode, type ServerMessage } from '@dnd/shared';
import type { FastifyBaseLogger } from 'fastify';
import type { WebSocket } from 'ws';
import { AccountError, type Accounts } from './accounts.ts';
import type { Parties } from './parties.ts';
import { PRACTICE_ID, type Practice } from './practice.ts';

const HELLO_WITHIN_MS = 10_000;

/**
 * The door between a new connection and a table. Its first message says who the
 * player is and which party they want; until both check out the connection sees
 * nothing of any game.
 */
export function gateway(socket: WebSocket, accounts: Accounts, parties: Parties, practice: Practice, logger: FastifyBaseLogger): void {
  const refuse = (code: ErrorCode, message: string) => {
    if (socket.readyState !== socket.OPEN) return;
    socket.send(JSON.stringify({ type: 'error', code, message } satisfies ServerMessage));
    socket.close(1008, code);
  };
  const timer = setTimeout(() => refuse('bad-message', 'Masaya oturma isteği gelmedi.'), HELLO_WITHIN_MS);
  socket.once('close', () => clearTimeout(timer));

  socket.once('message', (data) => {
    clearTimeout(timer);
    // What comes next waits until the table is there to hear it.
    socket.pause();
    void enter(String(data)).finally(() => socket.resume());
  });

  async function enter(data: string): Promise<void> {
    let hello;
    try {
      hello = ClientMessageSchema.parse(JSON.parse(data));
    } catch {
      return refuse('bad-message', 'Mesaj okunamadı. Sayfayı yenile; arayüz eski sürümde kalmış olabilir.');
    }
    if (hello.type !== 'hello') return refuse('auth', 'Önce giriş yapmalısın.');
    try {
      const user = await accounts.authenticate(hello.token);
      if (hello.partyId === PRACTICE_ID) return practice.seat(socket, user, hello.characterId);
      const { hub } = await parties.tableFor(user, hello.partyId);
      hub.connect(socket, user, hello.characterId);
    } catch (error) {
      if (error instanceof AccountError) return refuse(error.code === 'auth' ? 'auth' : 'no-party', error.message);
      logger.error({ err: error }, 'Opening the table failed');
      refuse('bad-message', 'Masa açılamadı. Sunucu günlüğüne bak.');
    }
  }
}
