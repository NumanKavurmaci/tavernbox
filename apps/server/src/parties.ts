import { randomUUID } from 'node:crypto';
import { CLASSES, cryptoRng, type Character, type Rng } from '@dnd/rules-engine';
import { tableSettings, type AccountHome, type CharacterOfLeaver, type HeroSummary, type Invite, type TableDoor, type TableSettings, type TableSettingsView, type User } from '@dnd/shared';
import type { FastifyBaseLogger } from 'fastify';
import { AccountError, FailureLimit } from './accounts.ts';
import type { Database } from './db.ts';
import { EventLog } from './event-log.ts';
import { GM_SEAT_KEY, Game, PENDING_SETTINGS_KEY, SETTINGS_KEY } from './game.ts';
import type { runGmTurn } from './gm/gm.ts';
import { Hub } from './hub.ts';
import { freeSlug, newSignupCode, signupCodeKey, slugOf } from './invites.ts';
import { loadParty, type PartySave, type SavedHero } from './party-save.ts';
import type { Language } from './phrases.ts';
import { GameStore } from './store.ts';

/** A party that is loaded and can be played. */
export interface Table {
  save: PartySave;
  game: Game;
  hub: Hub;
}

export interface PartiesOptions {
  db: Database;
  logger: FastifyBaseLogger;
  rng?: Rng | undefined;
  gmTurn?: typeof runGmTurn | undefined;
  seedParty?: boolean | undefined;
  /** Whether everyone who knows a table's address may sit down, without its signup code. */
  openTables?: boolean | undefined;
  /** The language the games are played in. GAME_LANGUAGE in .env when left out. */
  language?: Language | undefined;
}

/** The users whom the founder took out of the party, among the single values of its saved game. */
const REMOVED_KEY = 'removed-members';

/** Players at a table. */
const MAX_MEMBERS = 4;
/** A player who is the Game Master sits beside them and plays no character. */
const MAX_WITH_GM = MAX_MEMBERS + 1;

const className = (classId: string): string => CLASSES[classId as keyof typeof CLASSES]?.name ?? classId;

const hero = ({ name, classId, level, classes }: SavedHero): HeroSummary => {
  const first = { classId, level: (classes ?? []).reduce((left, part) => left - part.level, level) };
  return {
    name,
    className: className(classId),
    level,
    ...(classes?.length ? { classLine: [first, ...classes].map((part) => `${className(part.classId)} ${part.level}`).join(' / ') } : {}),
  };
};

function groupBy<Row, Key>(rows: readonly Row[], key: (row: Row) => Key): Map<Key, Row[]> {
  const groups = new Map<Key, Row[]>();
  for (const row of rows) groups.set(key(row), [...(groups.get(key(row)) ?? []), row]);
  return groups;
}

/** What a player reads when their connection closes because they are no longer in the party. */
function goodbye(left: boolean, character: CharacterOfLeaver | undefined): string {
  if (left) return character === 'goes' ? 'Bu masadan ayrıldın. Karakterin seninle gelir.' : character === 'stays' ? 'Bu masadan ayrıldın. Karakterin masada kaldı.' : 'Bu masadan ayrıldın.';
  return character === 'goes' ? 'Partiyi kuran seni bu masadan çıkardı. Karakterin sende kalır.' : character === 'stays' ? 'Partiyi kuran seni bu masadan çıkardı. Karakterin masada kaldı.' : 'Partiyi kuran seni bu masadan çıkardı.';
}

const EXCERPT = 180;
const excerpt = (text: string): string => {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > EXCERPT ? `${line.slice(0, EXCERPT).replace(/\s\S*$/, '')}…` : line;
};

/**
 * Every party, stored and running. A party's table opens from its saved game
 * the first time someone needs it, and stays open until the server stops.
 */
export class Parties {
  private readonly tables = new Map<string, Promise<Table>>();
  /** Parties being deleted: nobody opens their table meanwhile. */
  private readonly leaving = new Set<string>();
  private readonly db: Database;
  /** Wrong signup codes, by table: a short code cannot be found by trying. */
  private readonly codeFailures = new FailureLimit(20, 15 * 60 * 1000);

  /** Whether tables take players without a signup code. */
  readonly areOpen: boolean;

  constructor(private readonly options: PartiesOptions) {
    this.db = options.db;
    this.areOpen = options.openTables ?? false;
  }

  /* ------------------------------ tables ------------------------------ */

  /** The running table of a party the user is a member of. */
  async tableFor(user: User, partyId: string): Promise<Table> {
    const [member] = await this.db.query('SELECT user_id FROM party_members WHERE party_id = ? AND user_id = ?', [partyId, user.id]);
    if (this.leaving.has(partyId)) throw this.deleted();
    if (!member) throw new AccountError('no-party', 'Bu partide değilsin.', 404);
    return this.open(partyId);
  }

  private open(partyId: string): Promise<Table> {
    let table = this.tables.get(partyId);
    if (!table) {
      table = this.load(partyId);
      this.tables.set(partyId, table);
      // A table that could not be read is tried again the next time.
      table.catch(() => this.tables.delete(partyId));
    }
    return table;
  }

  private async load(partyId: string): Promise<Table> {
    const { logger, rng, gmTurn, seedParty, language } = this.options;
    const save = await loadParty(
      this.db,
      partyId,
      (error) => logger.error({ err: error, partyId }, 'Saving the game failed, trying again'),
      (error, seq) => logger.error({ err: error, partyId, seq }, 'A line of the log could not be read and is left out'),
    );
    const game = new Game({
      log: new EventLog(save),
      rng: rng ?? cryptoRng(),
      store: new GameStore(save),
      ...(seedParty !== undefined ? { seedParty } : {}),
      ...(language !== undefined ? { language } : {}),
    });
    const hub = new Hub(game, await this.info(partyId), logger, gmTurn);
    return { save, game, hub };
  }

  private async info(partyId: string) {
    const [[party], members] = await Promise.all([
      this.db.query<{ id: string; name: string }>('SELECT id, name FROM parties WHERE id = ?', [partyId]),
      this.db.query<User>(
        'SELECT users.id, users.username FROM party_members JOIN users ON users.id = party_members.user_id WHERE party_id = ? ORDER BY joined_at',
        [partyId],
      ),
    ]);
    if (!party) throw new AccountError('no-party', 'Bu parti bulunamadı.', 404);
    return { ...party, members };
  }

  private async openSaves(): Promise<PartySave[]> {
    const tables = await Promise.allSettled(this.tables.values());
    return tables.flatMap((table) => (table.status === 'fulfilled' ? [table.value.save] : []));
  }

  /** Waits until the database holds what the running tables have done so far. */
  private async settle(): Promise<void> {
    await Promise.all((await this.openSaves()).map((save) => save.flush()));
  }

  /** Stores everything that is still waiting to be written. */
  async close(): Promise<void> {
    await Promise.all((await this.openSaves()).map((save) => save.close()));
  }

  /* ------------------------------ membership ------------------------------ */

  async create(user: User, name: string, settings?: TableSettings): Promise<{ partyId: string; slug: string }> {
    const partyId = randomUUID();
    const now = new Date().toISOString();
    const wanted = slugOf(name);
    const near = await this.db.query<{ slug: string }>('SELECT slug FROM parties WHERE slug LIKE ?', [`${wanted}%`]);
    const slug = freeSlug(wanted, new Set(near.map((row) => row.slug)));
    await this.db.batch([
      { sql: 'INSERT INTO parties (id, name, slug, signup_code, created_at) VALUES (?, ?, ?, ?, ?)', params: [partyId, name, slug, newSignupCode(), now] },
      { sql: 'INSERT INTO party_members (party_id, user_id, joined_at) VALUES (?, ?, ?)', params: [partyId, user.id, now] },
      // How the table plays is part of its saved game: a table founded without settings plays by the defaults.
      ...(settings ? [{ sql: 'INSERT INTO party_state (party_id, key, value) VALUES (?, ?, ?)', params: [partyId, SETTINGS_KEY, JSON.stringify(settings)] }] : []),
      // Where a player is the Game Master, whoever founds the table sits in that seat first.
      ...(settings?.gm === 'player' ? [{ sql: 'INSERT INTO party_state (party_id, key, value) VALUES (?, ?, ?)', params: [partyId, GM_SEAT_KEY, JSON.stringify(user.id)] }] : []),
    ]);
    return { partyId, slug };
  }

  /** What stands on a table's door: enough to know it is the right one. */
  async door(slug: string): Promise<TableDoor> {
    const [party] = await this.db.query<{ slug: string; name: string }>('SELECT slug, name FROM parties WHERE slug = ?', [slug.toLowerCase()]);
    if (!party) throw this.unknown();
    return { ...party, open: this.areOpen };
  }

  /** The party whose table has this address, when it is open or the code is its own. */
  async invited(slug: string, code = ''): Promise<string> {
    if (this.areOpen) {
      const [open] = await this.db.query<{ id: string }>('SELECT id FROM parties WHERE slug = ?', [slug]);
      if (!open) throw this.unknown();
      return open.id;
    }
    this.codeFailures.check(slug);
    const [party] = await this.db.query<{ id: string; signup_code: string }>('SELECT id, signup_code FROM parties WHERE slug = ?', [slug]);
    if (!party || signupCodeKey(party.signup_code) !== signupCodeKey(code)) {
      this.codeFailures.fail(slug);
      throw new AccountError('wrong-code', 'Bu masanın kayıt kodu yanlış. Yeni davet linkini ev sahibinden iste.', 403);
    }
    return party.id;
  }

  /** Changes a table's address and signup code. Only the player who founded the party may. */
  async setInvite(user: User, partyId: string, { slug, signupCode }: Invite): Promise<void> {
    const { members } = await this.info(partyId);
    if (members[0]?.id !== user.id) throw new AccountError('not-founder', 'Masanın adresini ve kodunu yalnızca partiyi kuran değiştirebilir.', 403);
    const [other] = await this.db.query('SELECT id FROM parties WHERE slug = ? AND id <> ?', [slug, partyId]);
    if (other) throw new AccountError('slug-taken', 'Bu adres başka bir masanın. Başka bir ad dene.', 409);
    await this.db.query('UPDATE parties SET slug = ?, signup_code = ? WHERE id = ?', [slug, signupCode, partyId]);
  }

  /**
   * Changes how a table plays. Only whoever rules it may: the player who is its Game Master, or else the player who
   * founded the party. A fight going on is played out under the settings it began with.
   */
  async setSettings(user: User, partyId: string, settings: TableSettings): Promise<TableSettingsView> {
    const { members } = await this.info(partyId);
    const { game } = await this.tableFor(user, partyId);
    if (game.humanGm && game.gmSeat !== null ? game.gmSeat !== user.id : members[0]?.id !== user.id) {
      throw new AccountError('not-founder', game.humanGm ? 'Masa ayarlarını yalnızca Game Master değiştirebilir.' : 'Masa ayarlarını yalnızca partiyi kuran değiştirebilir.', 403);
    }
    return game.changeSettings(settings);
  }

  /** How many members the party takes: one more where a player is the Game Master. */
  private async seats(partyId: string): Promise<number> {
    const open = await this.tables.get(partyId)?.catch(() => undefined);
    if (open) return open.game.humanGm ? MAX_WITH_GM : MAX_MEMBERS;
    const [row] = await this.db.query<{ value: string }>('SELECT value FROM party_state WHERE party_id = ? AND key = ?', [partyId, SETTINGS_KEY]);
    return row && tableSettings(JSON.parse(row.value)).gm === 'player' ? MAX_WITH_GM : MAX_MEMBERS;
  }

  /**
   * Deletes a party and its saved game for good. Only the player who founded it
   * may. Whoever sits at the table is sent away; characters stay with their
   * players, as they are now, free to join another party.
   */
  async remove(user: User, partyId: string): Promise<void> {
    const { members } = await this.info(partyId);
    if (members[0]?.id !== user.id) throw new AccountError('not-founder', 'Masayı yalnızca partiyi kuran silebilir.', 403);
    if (this.leaving.has(partyId)) throw this.deleted();
    this.leaving.add(partyId);
    try {
      // A table that cannot be read any more can still be deleted.
      const table = await this.tables.get(partyId)?.catch(() => undefined);
      if (table) {
        table.hub.close(this.deleted().message);
        await table.save.flush();
        table.save.discard();
      }
      await this.db.batch([
        { sql: 'DELETE FROM characters WHERE party_id = ? AND user_id IS NULL', params: [partyId] },
        { sql: 'UPDATE characters SET party_id = NULL WHERE party_id = ?', params: [partyId] },
        ...['party_events', 'party_state', 'adventures', 'party_members'].map((name) => ({ sql: `DELETE FROM ${name} WHERE party_id = ?`, params: [partyId] })),
        { sql: 'DELETE FROM parties WHERE id = ?', params: [partyId] },
      ]);
    } finally {
      // Had the database refused, the table would open again from what is stored.
      this.tables.delete(partyId);
      this.leaving.delete(partyId);
    }
  }

  /**
   * Ends a membership: the player's own, or for the founder anyone's. What becomes of their characters is a setting of
   * the table, and at one that asks each time `choice` says it. One that goes leaves a fight when it is over. Whoever was taken out cannot sit down again until the founder lets them in,
   * because on an open table the link alone would bring them back. The founder cannot leave, only delete the table.
   */
  async removeMember(user: User, partyId: string, username: string, choice?: CharacterOfLeaver): Promise<void> {
    const { hub, save, game } = await this.tableFor(user, partyId);
    const { members } = await this.info(partyId);
    const founder = members[0]?.id === user.id;
    const member = members.find((each) => each.username === username);
    const leaves = member?.id === user.id;
    if (!founder && !leaves) throw new AccountError('not-founder', 'Oyuncuları masadan yalnızca partiyi kuran çıkarabilir.', 403);
    if (!member) throw new AccountError('no-party', 'Bu oyuncu artık bu masada değil.', 404);
    if (founder && leaves) throw new AccountError('invalid', 'Partiyi kuran masadan ayrılamaz. İstersen masayı silebilirsin.', 409);
    const has = game.party.some(({ id }) => game.ownerOf(id) === member.id);
    const rule = game.settingsView().current.leavers;
    if (has && rule === 'ask' && !choice) throw new AccountError('invalid', 'Karakterin gideceğini mi kalacağını mı seç.');
    const stays = rule === 'stays' || (rule === 'ask' && choice === 'stays');
    const removed = leaves ? undefined : [...new Set([...(await this.removedFrom(partyId)), member.id])];
    await this.db.batch([
      { sql: 'DELETE FROM party_members WHERE party_id = ? AND user_id = ?', params: [partyId, member.id] },
      ...(removed ? [this.keepRemoved(partyId, removed)] : []),
    ]);
    hub.dismiss(member, members.filter((each) => each !== member), goodbye(leaves, has ? (stays ? 'stays' : 'goes') : undefined), stays);
    // The characters leave a moment later, unless there is a fight.
    await new Promise((resolve) => setImmediate(resolve));
    await save.flush();
  }

  /** Lets a player whom the founder took out come back. They sit down again the way anyone does. */
  async readmit(user: User, partyId: string, username: string): Promise<void> {
    const { members } = await this.info(partyId);
    if (members[0]?.id !== user.id) throw new AccountError('not-founder', 'Oyuncuları masaya yalnızca partiyi kuran geri alabilir.', 403);
    const [known] = await this.db.query<{ id: string }>('SELECT id FROM users WHERE username = ?', [username]);
    const removed = await this.removedFrom(partyId);
    await this.db.batch([this.keepRemoved(partyId, removed.filter((id) => id !== known?.id))]);
  }

  private async removedFrom(partyId: string): Promise<string[]> {
    const [row] = await this.db.query<{ value: string }>('SELECT value FROM party_state WHERE party_id = ? AND key = ?', [partyId, REMOVED_KEY]);
    return row ? (JSON.parse(row.value) as string[]) : [];
  }

  private keepRemoved(partyId: string, removed: readonly string[]) {
    return {
      sql: 'INSERT INTO party_state (party_id, key, value) VALUES (?, ?, ?) ON CONFLICT (party_id, key) DO UPDATE SET value = excluded.value',
      params: [partyId, REMOVED_KEY, JSON.stringify(removed)],
    };
  }

  private deleted(): AccountError {
    return new AccountError('no-party', 'Bu masa silindi.', 404);
  }

  /** Refuses when no one else fits at the table. */
  async checkSeat(partyId: string): Promise<void> {
    const most = await this.seats(partyId);
    if ((await this.info(partyId)).members.length >= most) throw this.full(most);
  }

  private unknown(): AccountError {
    return new AccountError('no-party', 'Bu adreste bir masa yok. Davet linkini kontrol et.', 404);
  }

  private full(most: number): AccountError {
    return new AccountError('party-full', most > MAX_MEMBERS ? `Bu masa dolu: en çok ${MAX_MEMBERS} oyuncu ve bir Game Master olabilir.` : `Bu masa dolu: en çok ${MAX_MEMBERS} oyuncu olabilir.`, 409);
  }

  /** Makes the user a member of the party. Doing it again changes nothing. */
  async seat(user: User, partyId: string): Promise<void> {
    if ((await this.removedFrom(partyId)).includes(user.id)) throw new AccountError('no-party', 'Partiyi kuran seni bu masadan çıkardı. Geri dönmek için ona yaz.', 403);
    const most = await this.seats(partyId);
    await this.db.query(
      `INSERT INTO party_members (party_id, user_id, joined_at)
       SELECT CAST(? AS TEXT), CAST(? AS TEXT), CAST(? AS TEXT) WHERE (SELECT COUNT(*) FROM party_members WHERE party_id = ?) < ?
       ON CONFLICT (party_id, user_id) DO NOTHING`,
      [partyId, user.id, new Date().toISOString(), partyId, most],
    );
    const { members } = await this.info(partyId);
    if (!members.some((member) => member.id === user.id)) throw this.full(most);
    const table = this.tables.get(partyId);
    if (table) (await table).hub.setMembers(members);
  }

  /* ------------------------------ characters ------------------------------ */

  /** Brings a character the user keeps outside any party into one; with `replaces`, into the place of the user's dead character there. */
  async bringCharacter(user: User, partyId: string, characterId: string, replaces?: string): Promise<void> {
    const { game } = await this.tableFor(user, partyId);
    if (game.gmSeat === user.id) throw new AccountError('invalid', 'Game Master karakter oynamaz. Karakter getirmek için önce GM koltuğunu devret.', 409);
    game.checkRoom(user.id, replaces);
    await this.settle();
    // Taking the row and checking that it is free are one statement: two parties cannot both get the character.
    const [row] = await this.db.query<{ data: string }>(
      'UPDATE characters SET party_id = ? WHERE id = ? AND user_id = ? AND party_id IS NULL RETURNING data',
      [partyId, characterId, user.id],
    );
    if (!row) throw new AccountError('no-character', 'Bu karakter başka bir partide ya da artık yok.', 409);
    try {
      game.addCharacter({ uid: characterId, ownerId: user.id, character: JSON.parse(row.data) as Character }, replaces);
    } catch (error) {
      await this.db.query('UPDATE characters SET party_id = NULL WHERE id = ?', [characterId]);
      throw error;
    }
  }

  /** The user's characters as they stand now, in a party or outside one. */
  async charactersOf(user: User): Promise<Array<{ uid: string; character: Character }>> {
    await this.settle();
    const rows = await this.db.query<{ id: string; data: string }>('SELECT id, data FROM characters WHERE user_id = ? ORDER BY position', [user.id]);
    return rows.map(({ id, data }) => ({ uid: id, character: JSON.parse(data) as Character }));
  }

  /** Deletes a character for good. One that is in a party has to leave it first. */
  async deleteCharacter(user: User, characterId: string): Promise<void> {
    await this.settle();
    const deleted = await this.db.query('DELETE FROM characters WHERE id = ? AND user_id = ? AND party_id IS NULL RETURNING id', [characterId, user.id]);
    if (deleted.length === 0) throw new AccountError('no-character', 'Bu karakter bir partide ya da artık yok. Partideyse önce partiden çıkar.', 409);
  }

  /* ------------------------------ what a user has ------------------------------ */

  async home(user: User): Promise<Omit<AccountHome, 'publicUrl'>> {
    await this.settle();
    // The user's parties, and with `mine` every row of a table that belongs to one of them.
    const mine = 'IN (SELECT party_id FROM party_members WHERE user_id = ?)';
    const [parties, members, characters, narrations, fights, adventures, openTables, settings] = await Promise.all([
      this.db.query<{ id: string; name: string; slug: string; signup_code: string; created_at: string; last_at: string | null }>(
        `SELECT id, name, slug, signup_code, created_at, (SELECT MAX(at) FROM party_events WHERE party_id = parties.id) AS last_at FROM parties WHERE id ${mine}`,
        [user.id],
      ),
      this.db.query<{ party_id: string; user_id: string; username: string }>(
        `SELECT party_id, user_id, username FROM party_members JOIN users ON users.id = user_id WHERE party_id ${mine} ORDER BY joined_at`,
        [user.id],
      ),
      this.db.query<{ id: string; user_id: string | null; party_id: string | null; data: string }>(
        `SELECT id, user_id, party_id, data FROM characters WHERE user_id = ? OR party_id ${mine} ORDER BY position`,
        [user.id, user.id],
      ),
      this.db.query<{ party_id: string; payload: string }>(
        `SELECT party_id, payload FROM party_events AS e WHERE party_id ${mine}
         AND seq = (SELECT MAX(seq) FROM party_events WHERE party_id = e.party_id AND type = 'narration')`,
        [user.id],
      ),
      this.db.query<{ party_id: string }>(`SELECT party_id FROM party_state WHERE key = 'encounter' AND party_id ${mine}`, [user.id]),
      this.db.query<{ id: string; party_id: string; title: string; heroes: string; started_at: string; ended_at: string | null }>(
        `SELECT id, party_id, title, heroes, started_at, ended_at FROM adventures WHERE party_id ${mine} ORDER BY started_at DESC`,
        [user.id],
      ),
      this.areOpen
        ? this.db.query<{ slug: string; name: string }>(
            `SELECT slug, name FROM parties WHERE NOT id ${mine} AND (SELECT COUNT(*) FROM party_members WHERE party_id = parties.id) < ?
             AND NOT EXISTS (SELECT 1 FROM party_state WHERE party_id = parties.id AND key = ? AND value LIKE ?) ORDER BY created_at`,
            [user.id, MAX_MEMBERS, REMOVED_KEY, `%"${user.id}"%`],
          )
        : [],
      this.db.query<{ party_id: string; key: string; value: string }>(
        `SELECT party_id, key, value FROM party_state WHERE key IN (?, ?, ?, ?) AND party_id ${mine}`,
        [SETTINGS_KEY, PENDING_SETTINGS_KEY, GM_SEAT_KEY, REMOVED_KEY, user.id],
      ),
    ]);
    // A table from before the settings existed has none saved and plays by the defaults.
    const saved = (partyId: string, key: string): unknown => {
      const row = settings.find((entry) => entry.party_id === partyId && entry.key === key);
      return row ? JSON.parse(row.value) : undefined;
    };
    const removedIds = [...new Set(settings.filter((row) => row.key === REMOVED_KEY).flatMap((row) => JSON.parse(row.value) as string[]))];
    const names = new Map(
      removedIds.length === 0
        ? []
        : (await this.db.query<User>(`SELECT id, username FROM users WHERE id IN (${removedIds.map(() => '?').join(', ')})`, removedIds)).map(({ id, username }) => [id, username] as const),
    );
    const partyName = new Map(parties.map((party) => [party.id, party.name]));
    const membersOf = groupBy(members, (row) => row.party_id);
    const charactersOf = groupBy(characters, (row) => row.party_id);
    const summary = (data: string) => hero((JSON.parse(data) as Character).build);

    return {
      user,
      open: this.areOpen,
      openTables,
      parties: parties
        .map((party) => {
          const narration = narrations.find((row) => row.party_id === party.id);
          const isFounder = membersOf.get(party.id)?.[0]?.user_id === user.id;
          const current = tableSettings(saved(party.id, SETTINGS_KEY));
          // The seat of a table where a player is the Game Master; with the AI there, or the seat empty, the founder rules.
          const gm = current.gm === 'player' ? membersOf.get(party.id)?.find((row) => row.user_id === saved(party.id, GM_SEAT_KEY)) : undefined;
          return {
            id: party.id,
            name: party.name,
            slug: party.slug,
            signupCode: party.signup_code,
            isFounder,
            mayRule: gm ? gm.user_id === user.id : isFounder,
            gm: gm?.username ?? null,
            settings: {
              current,
              pending: saved(party.id, PENDING_SETTINGS_KEY) === undefined ? null : tableSettings(saved(party.id, PENDING_SETTINGS_KEY)),
            },
            members: (membersOf.get(party.id) ?? []).map((row) => row.username),
            ...(isFounder ? { removed: ((saved(party.id, REMOVED_KEY) as string[] | undefined) ?? []).flatMap((id) => names.get(id) ?? []) } : {}),
            characters: (charactersOf.get(party.id) ?? []).map((row) => summary(row.data)),
            adventure: adventures.find((row) => row.party_id === party.id && row.ended_at === null)?.title ?? null,
            inCombat: fights.some((row) => row.party_id === party.id),
            lastPlayedAt: party.last_at,
            lastStory: narration ? excerpt((JSON.parse(narration.payload) as { text: string }).text) : null,
            createdAt: party.created_at,
          };
        })
        .sort((a, b) => (b.lastPlayedAt ?? b.createdAt).localeCompare(a.lastPlayedAt ?? a.createdAt)),
      characters: characters
        .filter((row) => row.user_id === user.id)
        .map((row) => ({
          id: row.id,
          ...summary(row.data),
          dead: (JSON.parse(row.data) as Character).dead,
          party: row.party_id ? { id: row.party_id, name: partyName.get(row.party_id) ?? '' } : null,
        })),
      adventures: adventures.map((row) => ({
        id: row.id,
        title: row.title,
        partyName: partyName.get(row.party_id) ?? '',
        heroes: Object.values(JSON.parse(row.heroes) as Record<string, SavedHero>).map(hero),
        startedAt: row.started_at,
        endedAt: row.ended_at,
      })),
    };
  }
}
