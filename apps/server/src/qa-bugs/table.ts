import { seededRng } from '@dnd/rules-engine';
import { DEFAULT_TABLE_SETTINGS, type ServerMessage, type User } from '@dnd/shared';
import type { WebSocket } from 'ws';
import { EventLog } from '../event-log.ts';
import { GM_SEAT_KEY, Game, SETTINGS_KEY } from '../game.ts';
import { Hub } from '../hub.ts';
import { unsavedParty } from '../party-save.ts';
import { hero, knowing, type HeroId } from '../rules/helpers.ts';
import { Seat, ada, bora, quiet } from '../seats.ts';
import { GameStore } from '../store.ts';

const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A Turkish table with Ada in the Game Master's seat; Bora plays every hero named. */
export function humanTable(heroes: Array<[HeroId, level: number, ...spells: string[]]> = [['lira', 5], ['maren', 5]]) {
  const save = unsavedParty();
  const store = new GameStore(save);
  store.set(SETTINGS_KEY, { ...DEFAULT_TABLE_SETTINGS, gm: 'player' });
  store.set(GM_SEAT_KEY, ada.id);
  const game = new Game({ log: new EventLog(save), rng: seededRng(5), store, language: 'tr' });
  const hub = new Hub(game, { id: 'p1', name: 'Masa', members: [ada, bora] }, quiet, async () => ({ narration: '', suggestions: [], durationMs: 0, costUsd: 0 }) as never);
  for (const [id, level, ...spells] of heroes) {
    const { build } = knowing(hero(id, level), ...spells);
    // A Wizard prepares out of its book: what is missing there takes the place of what it no longer prepares.
    const book = build.spellbook ?? [];
    const spare = book.filter((spell) => !build.preparedSpells?.includes(spell) && !spells.includes(spell)).reverse();
    const missing = spells.filter((spell) => !book.includes(spell));
    const filled = book.map((spell) => (spare.indexOf(spell) >= 0 && spare.indexOf(spell) < missing.length ? missing[spare.indexOf(spell)]! : spell));
    game.giveItems(game.createCharacter({ ...build, ...(build.spellbook ? { spellbook: filled } : {}) }, bora.id).id, [], 2000);
  }
  const sit = (user: User, characterId?: string): Seat => {
    const seat = new Seat();
    hub.connect(seat as unknown as WebSocket, user, characterId);
    return seat;
  };
  const gm = sit(ada);
  const player = sit(bora, heroes[0]![0]);
  let asked = 0;
  /** One of the GM's actions, and what came back for it. A roll it waits for is made as if by its player. */
  const act = async (name: string, args: Record<string, unknown>, force = true) => {
    asked += 1;
    const id = asked;
    gm.say({ type: 'gm_action', id, name, args, force });
    for (let waited = 0; waited < 60; waited += 1) {
      const result = gm.got.find((message) => message.type === 'gm_result' && message.id === id);
      if (result) {
        while (game.rollRequest()) game.settleRoll();
        return result as Extract<ServerMessage, { type: 'gm_result' }>;
      }
      if (game.rollRequest()) game.settleRoll();
      await settled();
    }
    throw new Error(`No answer to ${name}`);
  };
  /** Every line the fight log has shown so far. */
  const lines = (): string[] => game.log.recent(500).flatMap((event) => (event.type === 'combat' ? event.lines : event.type === 'character' ? [event.text] : []));
  const fighter = (id: string) => gm.last('combat')!.combat!.combatants.find((c) => c.id === id || c.name === id);
  return { game, hub, gm, player, act, lines, fighter };
}
