import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AccountHome } from '@dnd/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Accounts } from './accounts.ts';
import { buildApp } from './app.ts';
import { databaseInfo } from './db-copy.ts';
import { openDatabase } from './db.ts';
import { loadParty } from './party-save.ts';
import { newestFormat } from './save-format.ts';
import { client, newPlayer } from './test-client.ts';
import { SAMPLES, formatOf, readSample, restoreSample } from './testing/samples.ts';
import { backupBeforeUpdate } from './update-backup.ts';

let folder: string;
const cleanUp: Array<() => Promise<unknown>> = [];
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'dnd-old-'));
});
afterEach(async () => {
  for (const step of cleanUp.splice(0).reverse()) await step();
  rmSync(folder, { recursive: true, force: true });
});

async function start(database: string) {
  const app = await buildApp({ database, webOrigins: [], logger: false, language: 'en', version: 'this-one' });
  await app.listen({ host: '127.0.0.1', port: 0 });
  let open = true;
  const stop = async () => {
    if (open) await app.close();
    open = false;
  };
  cleanUp.push(stop);
  return { app, stop, url: `ws://127.0.0.1:${(app.server.address() as AddressInfo).port}/ws` };
}

it('has a sample of the newest form of the saves', () => {
  // A step was added to SAVE_STEPS: run `pnpm save:sample` and keep the file it writes.
  expect(Math.max(...SAMPLES.map((version) => formatOf(readSample(version))))).toBe(newestFormat());
});

describe.each(SAMPLES)('a game saved by %s', (version) => {
  it('goes on where it stopped', { timeout: 20_000 }, async () => {
    const database = join(folder, 'dnd.db');
    await restoreSample(version, database);
    const sample = readSample(version);
    const db = await openDatabase(database);
    for (const name of ['Ada', 'Bora']) await new Accounts(db).resetPassword(name, `${name}-parolası`);
    // Every line of every log can be read.
    const unreadable: unknown[] = [];
    for (const { id } of sample.parties!) {
      const save = await loadParty(db, String(id), undefined, (error) => unreadable.push(error));
      expect(save.loaded.events).toHaveLength(sample.party_events!.filter((row) => row.party_id === id).length);
    }
    expect(unreadable).toEqual([]);
    await db.close();

    const first = await start(database);
    const ada = await newPlayer(first.app, 'Ada', 'login');
    const home = await ada.call<AccountHome>('GET', '/api/me');
    expect(home.parties.map(({ name, members, characters }) => [name, members, characters.length]).sort()).toEqual([
      ['The Living Master', ['Ada', 'Bora'], 4],
      ['The Long Fight', ['Ada', 'Bora'], 4],
      ['The Long Story', ['Ada', 'Bora'], 4],
    ]);
    const party = (name: string) => home.parties.find((entry) => entry.name === name)!;

    const story = await ada.sit(first.url, party('The Long Story').id);
    expect(story.welcome.party.map(({ sheet }) => [sheet.name, sheet.level])).toEqual([['Lira', 3], ['Doran', 3], ['Maren', 3], ['Tavi', 3]]);
    expect(story.welcome.scenario).not.toBeNull();
    expect(story.welcome.shelved).toHaveLength(1);
    expect(JSON.stringify(story.welcome.party)).toContain('Rusty key');
    // The next line of the log follows the last one saved.
    story.send({ type: 'roll', expression: 'd20' });
    expect((await story.until('event')).event.seq).toBe(Math.max(...story.welcome.history.map(({ seq }) => seq)) + 1);

    // What is for the Game Master alone comes right after the welcome, so this one waits for no more than that.
    const master = client(first.url);
    await master.opened;
    master.send({ type: 'hello', token: ada.token, partyId: party('The Living Master').id });
    expect((await master.until('welcome')).table.gm).toBe('Ada');
    expect((await master.until('gm_inbox')).inbox).toMatchObject([{ kind: 'scenario' }, { kind: 'action', text: 'I knock on the door.' }]);
    expect((await master.until('gm_notes')).notes).toMatchObject([{ title: 'Innkeeper' }]);

    const saved = JSON.parse(String(sample.party_state!.find((row) => row.key === 'encounter')!.value)) as { round: number; combatants: Record<string, { hp: number }> };
    const fight = await ada.sit(first.url, party('The Long Fight').id);
    const combat = fight.welcome.combat!;
    expect(combat.round).toBe(saved.round);
    const heroes = combat.combatants.filter(({ id }) => fight.welcome.party.some((hero) => hero.id === id));
    expect(heroes).toHaveLength(4);
    for (const { id, hp } of heroes) expect(hp, id).toBe(saved.combatants[id]!.hp);
    // Whoever's turn it is ends it, and the fight goes on from there: the enemies play theirs.
    fight.send({ type: 'command', command: { type: 'end_turn', actorId: combat.currentId } });
    for (let passed = false; !passed; ) {
      const message = await fight.next();
      // A roll the enemies' turns ask for is made.
      if (message.type === 'roll_request' && message.request) fight.send({ type: 'answer_roll', characterId: message.request.characterId, accept: true });
      passed = message.type === 'combat' && message.combat?.currentId !== combat.currentId;
    }

    // And once more, from what this version wrote.
    await first.stop();
    const second = await start(database);
    const again = await (await newPlayer(second.app, 'Ada', 'login')).sit(second.url, party('The Long Fight').id);
    expect(again.welcome.combat!.round).toBeGreaterThanOrEqual(combat.round);
    expect(await databaseInfo(database)).toMatchObject({ format: newestFormat(), version: 'this-one', users: ['Ada', 'Bora'] });
  });
});

it('opens a table with a line in its log that cannot be read, and numbers the next line after it', async () => {
  const database = join(folder, 'dnd.db');
  await restoreSample('1.0.14-alpha', database);
  const db = await openDatabase(database);
  const [party] = await db.query<{ id: string; last: number }>("SELECT id, (SELECT MAX(seq) FROM party_events WHERE party_id = parties.id) AS last FROM parties WHERE name = 'The Long Story'");
  await db.query("UPDATE party_events SET type = 'unheard-of' WHERE party_id = ? AND seq = ?", [party!.id, party!.last]);
  await new Accounts(db).resetPassword('Ada', 'Ada-parolası');
  await db.close();
  const { app, url } = await start(database);
  const seat = await (await newPlayer(app, 'Ada', 'login')).sit(url, party!.id);
  expect(seat.welcome.history.at(-1)!.seq).toBe(party!.last - 1);
  seat.send({ type: 'roll', expression: 'd20' });
  expect((await seat.until('event')).event.seq).toBe(party!.last + 1);
});

describe('the backup before an update', () => {
  const backups = () => (existsSync(join(folder, 'backups')) ? readdirSync(join(folder, 'backups')) : []);

  it('is made once for each new version, before it touches the saves', async () => {
    const database = join(folder, 'dnd.db');
    await restoreSample('1.0.0-alpha', database);
    const at = new Date(2027, 0, 2, 3, 4, 5);
    const { file } = await backupBeforeUpdate(database, 'this-one', join(folder, 'backups'), at);
    expect(backups()).toEqual(['table-20270102-030405-before-update.db']);
    expect(await databaseInfo(file!)).toMatchObject({ version: null, users: ['Ada', 'Bora'], characters: 12 });
    // Until a game has been opened by this version, the copy is still due.
    await backupBeforeUpdate(database, 'this-one', join(folder, 'backups'), at);
    expect(backups()).toHaveLength(2);
    await (await start(database)).stop();
    expect(await backupBeforeUpdate(database, 'this-one', join(folder, 'backups'), at)).toEqual({});
    expect(await backupBeforeUpdate(database, 'the-next-one', join(folder, 'backups'), at)).toMatchObject({ file: expect.stringContaining('-before-update-3.db') });
  });

  it('is not made where there is nothing to lose', async () => {
    expect(await backupBeforeUpdate(join(folder, 'none.db'), 'this-one', join(folder, 'backups'))).toEqual({});
    await (await openDatabase(join(folder, 'empty.db'))).close();
    expect(await backupBeforeUpdate(join(folder, 'empty.db'), 'this-one', join(folder, 'backups'))).toEqual({});
    expect(backups()).toEqual([]);
  });

  it('does not keep anyone from playing when it fails and the saves keep their form', async () => {
    const database = join(folder, 'dnd.db');
    await restoreSample('1.0.14-alpha', database);
    // A file stands where the folder should be made.
    await expect(backupBeforeUpdate(database, 'this-one', join(database, 'backups'))).resolves.toMatchObject({ failed: expect.anything() });
  });
});
