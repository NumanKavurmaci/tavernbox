import { ServerMessageSchema, type ClientMessage, type ServerMessage, type Session } from '@dnd/shared';
import type { FastifyInstance } from 'fastify';
import { WebSocket } from 'ws';

/** A test client that queues incoming messages so none are missed between awaits. */
export function client(url: string, headers: Record<string, string> = {}) {
  const socket = new WebSocket(url, { headers });
  const queue: ServerMessage[] = [];
  const waiting: Array<(message: ServerMessage) => void> = [];
  socket.on('message', (data) => {
    const message = ServerMessageSchema.parse(JSON.parse(String(data)));
    const next = waiting.shift();
    if (next) next(message);
    else queue.push(message);
  });
  const next = () => {
    const ready = queue.shift();
    return ready ? Promise.resolve(ready) : new Promise<ServerMessage>((resolve) => waiting.push(resolve));
  };
  return {
    socket,
    opened: new Promise<void>((resolve, reject) => {
      socket.once('open', () => resolve());
      socket.once('error', reject);
    }),
    closed: new Promise<number>((resolve) => socket.once('close', resolve)),
    send: (message: ClientMessage) => socket.send(JSON.stringify(message)),
    next,
    /** Skips messages until one of this type comes. */
    async until<Type extends ServerMessage['type']>(type: Type): Promise<Extract<ServerMessage, { type: Type }>> {
      for (;;) {
        const message = await next();
        if (message.type === type) return message as Extract<ServerMessage, { type: Type }>;
      }
    },
  };
}

export type Client = ReturnType<typeof client>;

export interface TestPlayer extends Session {
  /** A request as this player. Throws when the server refuses it. */
  call<T>(method: 'GET' | 'POST' | 'DELETE', url: string, payload?: object): Promise<T>;
  /** Connects to a party's table and waits until the player is seated. */
  sit(url: string, partyId: string, characterId?: string): Promise<Client & { welcome: Extract<ServerMessage, { type: 'welcome' }> }>;
}

export async function newPlayer(app: FastifyInstance, username: string, via: 'register' | 'login' = 'register'): Promise<TestPlayer> {
  const answer = await app.inject({ method: 'POST', url: `/api/auth/${via}`, payload: { username, password: `${username}-parolası` } });
  if (answer.statusCode !== 200) throw new Error(answer.body);
  const session = answer.json<Session>();
  return {
    ...session,
    async call<T>(method: 'GET' | 'POST' | 'DELETE', url: string, payload?: object) {
      const response = await app.inject({ method, url, headers: { authorization: `Bearer ${session.token}` }, ...(payload ? { payload } : {}) });
      if (response.statusCode !== 200) throw new Error(response.json<{ code: string }>().code);
      return response.json<T>();
    },
    async sit(url, partyId, characterId) {
      const seat = client(url);
      await seat.opened;
      seat.send({ type: 'hello', token: session.token, partyId, ...(characterId ? { characterId } : {}) });
      const welcome = await seat.until('welcome');
      // Arriving tells the whole table, the newcomer included.
      await seat.until('party');
      return { ...seat, welcome };
    },
  };
}

export const newParty = async (player: TestPlayer, name = 'Deneme partisi'): Promise<string> =>
  (await player.call<{ partyId: string }>('POST', '/api/parties', { name })).partyId;

export async function joinParty(host: TestPlayer, guest: TestPlayer, partyId: string): Promise<void> {
  const { parties } = await host.call<{ parties: Array<{ id: string; slug: string; signupCode: string }> }>('GET', '/api/me');
  const { slug, signupCode } = parties.find((party) => party.id === partyId)!;
  await guest.call('POST', '/api/parties/join', { game: slug, code: signupCode });
}
