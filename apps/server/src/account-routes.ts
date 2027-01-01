import { BringCharacterSchema, InviteSchema, JoinPartySchema, LeaveSchema, LoginSchema, NewTableSchema, PracticeSetupSchema, RegisterSchema, TableSettingsSchema, type AccountHome, type PracticeOptions, type SignupInfo, type TableDoor } from '@dnd/shared';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { AccountError, type Accounts } from './accounts.ts';
import { GameError } from './game.ts';
import type { Parties } from './parties.ts';
import type { Practice } from './practice.ts';

/** Headers a tunnel or proxy adds. A request that carries one did not start on this computer, whatever its address says. */
const FORWARDED = ['x-forwarded-for', 'forwarded', 'cf-connecting-ip', 'x-real-ip'];

function fromThisComputer(request: FastifyRequest): boolean {
  return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.ip) && FORWARDED.every((name) => request.headers[name] === undefined);
}

function read<Schema extends z.ZodType>(schema: Schema, body: unknown): z.output<Schema> {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new AccountError('invalid', parsed.error.issues[0]?.message ?? 'Bilgiler eksik ya da hatalı.');
  return parsed.data;
}

/** What a player's page says about an error in it. It lands in the log as it came, so its size is bounded. */
const CrashSchema = z.object({
  message: z.string().min(1).max(500),
  stack: z.string().max(6000),
  version: z.string().max(40),
  page: z.string().max(200),
  browser: z.string().max(300),
});
/** Errors of one player that are written down in an hour; a screen that breaks over and over must not fill the disk. */
const CRASHES_PER_HOUR = 20;

const bearer = (request: FastifyRequest): string | undefined => /^Bearer (\S+)$/i.exec(request.headers.authorization ?? '')?.[1];

/** Registering, signing in, and what a signed-in user has: parties, characters and adventures. */
export function accountRoutes(app: FastifyInstance, accounts: Accounts, parties: Parties, practice: Practice, publicUrl: () => string | undefined = () => undefined): void {
  app.register(async (routes) => {
    routes.setErrorHandler((error, request, reply: FastifyReply) => {
      if (error instanceof AccountError) return reply.code(error.status).send({ code: error.code, error: error.message });
      if (error instanceof GameError) {
        return reply.code(409).send({
          code: 'party-busy',
          error: error.code === 'in-combat' ? 'Bu parti savaşta. Savaş bitince yeniden dene.' : 'Bu partide yer yok: en çok 4 karakter olabilir.',
        });
      }
      const status = (error as { statusCode?: number }).statusCode ?? 500;
      if (status >= 500) request.log.error({ err: error }, 'Account request failed');
      return reply.code(status).send({ code: 'invalid', error: status >= 500 ? 'Sunucuda beklenmeyen bir hata oldu.' : 'İstek okunamadı.' });
    });

    const signedIn = (request: FastifyRequest) => accounts.authenticate(bearer(request));

    /** Without an invitation. The host registers first, on the computer the server runs on. */
    const mayRegister = async (request: FastifyRequest) => fromThisComputer(request) || (parties.areOpen && !(await accounts.isEmpty()));

    routes.get('/api/auth/signup', async (request): Promise<SignupInfo> => ({ open: await mayRegister(request) }));
    routes.get<{ Params: { slug: string } }>('/api/games/:slug', async (request): Promise<TableDoor> => parties.door(request.params.slug));
    // A friend registers for the table they were invited to, and is seated there in the same step.
    routes.post('/api/auth/register', async (request) => {
      const { game, code, ...account } = read(RegisterSchema, request.body);
      if (game === undefined) {
        if (!(await mayRegister(request))) {
          throw new AccountError('signup-closed', 'Kayıt olmak için bir masanın davet linki gerekir. Linki ev sahibinden iste.', 403);
        }
        return accounts.register(account);
      }
      if (!fromThisComputer(request) && (await accounts.isEmpty())) {
        throw new AccountError('signup-closed', 'Ev sahibi henüz kaydolmadı. Önce onun kaydolması gerekir.', 403);
      }
      const partyId = await parties.invited(game, code);
      await parties.checkSeat(partyId);
      const session = await accounts.register(account);
      await parties.seat(session.user, partyId);
      return session;
    });
    routes.post('/api/auth/login', async (request) => accounts.login(read(LoginSchema, request.body)));
    routes.post('/api/auth/logout', async (request) => {
      const token = bearer(request);
      if (token) await accounts.logout(token);
      return { ok: true };
    });

    const crashes = new Map<string, number>();
    let crashesSince = Date.now();
    // A friend's screen that broke: the host finds the reason in the table's log.
    routes.post('/api/crash', async (request) => {
      const { id } = await signedIn(request);
      const crash = read(CrashSchema, request.body);
      if (Date.now() - crashesSince > 60 * 60 * 1000) {
        crashes.clear();
        crashesSince = Date.now();
      }
      const count = (crashes.get(id) ?? 0) + 1;
      crashes.set(id, count);
      if (count <= CRASHES_PER_HOUR) request.log.error({ crash, player: id }, 'A screen of a player broke');
      return { ok: true };
    });

    routes.get('/api/me', async (request): Promise<AccountHome> => ({ ...(await parties.home(await signedIn(request))), publicUrl: publicUrl() ?? null }));
    // A fight without a Game Master, for trying the rules out; the player then sits down at it over /ws.
    routes.get('/api/practice', async (request): Promise<PracticeOptions> => practice.options(await signedIn(request)));
    routes.post('/api/practice', async (request) => {
      const user = await signedIn(request);
      await practice.prepare(user, read(PracticeSetupSchema, request.body));
      return { ok: true };
    });
    routes.post('/api/parties', async (request) => {
      const { name, settings } = read(NewTableSchema, request.body);
      return parties.create(await signedIn(request), name, settings);
    });
    routes.post<{ Params: { partyId: string } }>('/api/parties/:partyId/settings', async (request) =>
      parties.setSettings(await signedIn(request), request.params.partyId, read(TableSettingsSchema, request.body)),
    );
    routes.post('/api/parties/join', async (request) => {
      const user = await signedIn(request);
      const { game, code } = read(JoinPartySchema, request.body);
      const partyId = await parties.invited(game, code);
      await parties.seat(user, partyId);
      return { partyId };
    });
    routes.post<{ Params: { partyId: string } }>('/api/parties/:partyId/invite', async (request) => {
      await parties.setInvite(await signedIn(request), request.params.partyId, read(InviteSchema, request.body));
      return { ok: true };
    });
    routes.delete<{ Params: { partyId: string } }>('/api/parties/:partyId', async (request) => {
      await parties.remove(await signedIn(request), request.params.partyId);
      return { ok: true };
    });
    /** A player leaves a party, or its founder takes one out. */
    routes.delete<{ Params: { partyId: string; username: string } }>('/api/parties/:partyId/members/:username', async (request) => {
      const user = await signedIn(request);
      const { character } = read(LeaveSchema, request.query);
      await parties.removeMember(user, request.params.partyId, request.params.username, character);
      return { ok: true };
    });
    /** Lets one who was taken out come back. */
    routes.delete<{ Params: { partyId: string; username: string } }>('/api/parties/:partyId/removed/:username', async (request) => {
      await parties.readmit(await signedIn(request), request.params.partyId, request.params.username);
      return { ok: true };
    });
    routes.post<{ Params: { partyId: string; characterId: string } }>('/api/parties/:partyId/characters/:characterId', async (request) => {
      // The body is optional: `replaces` names the user's dead character whose place the one brought in takes.
      const { replaces } = read(BringCharacterSchema, request.body ?? {});
      await parties.bringCharacter(await signedIn(request), request.params.partyId, request.params.characterId, replaces);
      return { ok: true };
    });
    routes.delete<{ Params: { characterId: string } }>('/api/characters/:characterId', async (request) => {
      await parties.deleteCharacter(await signedIn(request), request.params.characterId);
      return { ok: true };
    });
  });
}
