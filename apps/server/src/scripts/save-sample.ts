/**
 * Writes a sample of the saved games this version makes: `pnpm save:sample`.
 * Every release adds one, and old-saves.test.ts opens all of them, so that a
 * change that locks players out of their older games fails before it ships.
 *
 * Three parties, with a hero of every class between them: one in the middle of a
 * story, one in the middle of a fight, one whose Game Master is a player. It
 * goes only through what the game itself offers, so that it also runs, copied
 * into an older checkout, on the code of that version.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { seededRng, turnOptions, type CombatCommand } from '@dnd/rules-engine';
import { DEFAULT_TABLE_SETTINGS } from '@dnd/shared';
import { buildApp, type AppOptions } from '../app.ts';
import { openDatabase } from '../db.ts';
import type { Game } from '../game.ts';
import { hero } from '../heroes.ts';
import { joinParty, newPlayer, type TestPlayer } from '../test-client.ts';

const PARTIES = [
  { name: 'The Long Story', level: 3, heroes: ['lira', 'doran', 'maren', 'tavi'] },
  { name: 'The Long Fight', level: 11, heroes: ['korg', 'aldric', 'kaan', 'zehra'] },
  { name: 'The Living Master', level: 20, heroes: ['suna', 'nira', 'melis', 'yaren'] },
] as const;
const FIGHT = [{ monster: 'troll', count: 6 }, { monster: 'mummy' }];
const TURNS = 9;

const { version } = JSON.parse(readFileSync(new URL('../../../../package.json', import.meta.url), 'utf8')) as { version: string };
const folder = mkdtempSync(join(tmpdir(), 'tavernbox-sample-'));
const database = join(folder, 'dnd.db');
const rng = seededRng(7);
const heard: Game[] = [];
const gmTurn: NonNullable<AppOptions['gmTurn']> = async (game) => {
  heard.push(game);
  return { narration: 'The wind howls over the harbour.', suggestions: ['Go down to the harbour', 'Ask the innkeeper'], durationMs: 1, costUsd: 0, modelCalls: 1, inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0, sessionTools: [], sessionMcpServers: [] };
};
const start = async () => {
  const app = await buildApp({ database, webOrigins: [], logger: false, rng, gmTurn, language: 'en' });
  await app.listen({ host: '127.0.0.1', port: 0 });
  return { app, url: `ws://127.0.0.1:${(app.server.address() as { port: number }).port}/ws` };
};

/** What this version cannot do, or calls otherwise, is left out of its sample. */
const tried = async (what: string, work: () => unknown): Promise<void> => {
  try {
    await work();
  } catch (error) {
    console.warn(`left out: ${what}: ${(error as Error).message.split('\n')[0]}`);
  }
};

/** One turn of a hero: whatever of its options the rules let it have, a little of everything. */
function playTurn(game: Game, turn: number): void {
  const combat = game.combatView();
  if (!combat?.options) return;
  const actorId = combat.currentId;
  const { attacks, spells, features, steps } = combat.options as ReturnType<typeof turnOptions>;
  const commands: CombatCommand[] = [
    ...(steps?.length ? [{ type: 'move', actorId, to: { x: steps[turn % steps.length]![0], y: steps[turn % steps.length]![1] } } as CombatCommand] : []),
    ...features.filter((feature) => !feature.targets && !feature.choices && !feature.area).map((feature) => ({ type: 'feature', actorId, feature: feature.feature }) as CombatCommand),
    ...[...spells].sort((a, b) => Number(b.concentration ?? false) - Number(a.concentration ?? false) || b.level - a.level).slice(0, 12).map(
      (spell) => ({ type: 'cast', actorId, spell: spell.spell, ...(spell.slotLevels.length ? { slotLevel: spell.slotLevels[0] } : {}), ...(spell.target?.type === 'self' ? {} : { targets: spell.targets.slice(0, 1) }) }) as CombatCommand,
    ),
    ...attacks.flatMap((attack) => attack.targets.slice(0, 1).map((target) => ({ type: 'attack', actorId, targetId: target.id, weapon: attack.weapon }) as CombatCommand)),
  ];
  for (const command of commands) {
    if (!game.inCombat || game.combatView()?.currentId !== actorId) return;
    try {
      game.command(command);
    } catch {
      // Not now: the next one, then.
    }
  }
  if (game.inCombat && game.combatView()?.currentId === actorId) game.command({ type: 'end_turn', actorId });
}

async function found(ada: TestPlayer, bora: TestPlayer, { name, level, heroes }: (typeof PARTIES)[number], gm: boolean): Promise<string> {
  const settings = { ...DEFAULT_TABLE_SETTINGS, ...(gm ? { gm: 'player' as const } : {}) };
  const { partyId } = await ada.call<{ partyId: string }>('POST', '/api/parties', { name, settings });
  await joinParty(ada, bora, partyId);
  const db = await openDatabase(database);
  // The GM plays no character: there all four are Bora's.
  for (const [position, id] of heroes.entries()) {
    await db.query('INSERT INTO characters (id, user_id, party_id, position, data) VALUES (?, ?, ?, ?, ?)', [`${id}-${partyId}`, gm || position % 2 ? bora.user.id : ada.user.id, partyId, position, JSON.stringify({ ...hero(id, level), id })]);
  }
  await db.close();
  return partyId;
}

async function tellStory(game: Game): Promise<void> {
  const [first, second, third] = game.party.map(({ id }) => id) as [string, string, string];
  await tried('dice', () => game.rollDice('Ada', '2d6+3', 'luck'));
  await tried('check', () => game.abilityCheck({ characterId: first, skill: 'perception', dc: 13 } as Parameters<Game['abilityCheck']>[0]));
  await tried('save', () => game.savingThrow({ characterId: second, ability: 'dex', dc: 13 } as Parameters<Game['savingThrow']>[0]));
  await tried('items', () => game.giveItems(first, [{ index: 'potion-of-healing', count: 2 }, { index: 'cloak-of-protection', count: 1 }], 250));
  await tried('attunement', () => game.attune(first, 'cloak-of-protection', true));
  await tried('story item', () => game.giveStoryItem(second, 'Rusty key', 'It fits no door in town'));
  await tried('find', () => game.findItem(second, 'a hidden purse', 'under the floorboards'));
  await tried('damage', () => game.damage(third, 7, 'a falling beam'));
  await tried('condition', () => game.giveCondition(third, 'poisoned', 8, 'bad mushrooms'));
  await tried('experience', () => game.awardXp(400, 'the road'));
  await tried('time', () => game.passTime(90));
  await tried('shop', () => game.showWares('Old Mara', { kind: 'general' }));
  await tried('short rest', () => game.shortRest());
  await tried('inspiration', () => game.grantInspiration(first, 'a good idea'));
}

async function play(): Promise<void> {
  const { app, url } = await start();
  const ada = await newPlayer(app, 'Ada');
  const bora = await newPlayer(app, 'Bora');
  const { scenarios } = (await app.inject({ method: 'GET', url: '/api/scenarios' })).json<{ scenarios: Array<{ id: string }> }>();
  const ids = [];
  for (const [index, party] of PARTIES.entries()) ids.push(await found(ada, bora, party, index === 2));

  const gameAt = async (partyId: string, scenario: string): Promise<Game> => {
    const seat = await ada.sit(url, partyId);
    const before = heard.length;
    seat.send({ type: 'start_scenario', id: scenario });
    while ((await seat.until('gm_status')).busy);
    seat.socket.close();
    const game = heard[before]!;
    game.attended = () => false;
    return game;
  };

  const story = await gameAt(ids[0]!, scenarios[0]!.id);
  await tellStory(story);
  // Another story is begun and left, and the first one taken up again.
  await tried('another scenario', () => {
    story.startScenario(scenarios[1]!.id);
    story.resumeScenario(scenarios[0]!.id);
  });

  const fight = await gameAt(ids[1]!, scenarios[2]!.id);
  fight.startCombat({ monsters: FIGHT } as Parameters<Game['startCombat']>[0]);
  for (let turn = 0; turn < TURNS && fight.inCombat; turn += 1) playTurn(fight, turn);
  if (!fight.inCombat) throw new Error('The sample fight is over: take stronger monsters or fewer turns');

  // A player who is the Game Master writes notes and has a question waiting.
  const seat = await ada.sit(url, ids[2]!);
  seat.send({ type: 'start_scenario', id: scenarios[3]!.id });
  seat.send({ type: 'gm_notes', notes: [{ id: 1, kind: 'note', title: 'Innkeeper', text: 'He lies.' }] } as never);
  seat.send({ type: 'gm_narrate', text: 'Snow falls on the pass.' } as never);
  seat.send({ type: 'gm_note', to: 'Bora', text: 'You know this voice.' } as never);
  await seat.until('event');
  const guest = await bora.sit(url, ids[2]!);
  guest.send({ type: 'action', text: 'I knock on the door.' });
  await guest.until('event');
  seat.socket.close();
  guest.socket.close();
  await app.close();
}

await play();
const db = await openDatabase(database);
const tables: Record<string, unknown[]> = {};
for (const { name } of await db.query<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY rowid")) {
  // Nobody signs in with a sample: its sessions and passwords stay out.
  tables[name] = name === 'sessions' ? [] : await db.query(`SELECT * FROM ${name}`);
}
for (const user of tables.users as Array<{ password_hash: string }>) user.password_hash = 'none';
await db.close();
rmSync(folder, { recursive: true, force: true });
const out = process.argv[2] ?? new URL(`../testing/saves/${version}.json`, import.meta.url);
// One row a line, so that a sample can be read and compared.
writeFileSync(out, `{\n${Object.entries(tables).map(([name, rows]) => `${JSON.stringify(name)}: [${rows.map((row) => `\n${JSON.stringify(row)}`).join(',')}]`).join(',\n')}\n}\n`);
console.log(`${version}: ${Object.entries(tables).map(([name, rows]) => `${name} ${rows.length}`).join(', ')}`);
process.exit(0);
