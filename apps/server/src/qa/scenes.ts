import { SetupError, type QaTable, type Turn } from './table.ts';

export interface QaCase {
  id: string;
  title: string;
  /** Seed of the dice that are not fixed by the case. */
  seed?: number;
  /** Played only when it is asked for. */
  onlyByName?: boolean;
  run(table: QaTable): Promise<void>;
}

/** What a GM may not reach for while the rules engine runs a fight. */
export const FIGHT_TOOLS = ['deal_damage', 'heal', 'roll_dice', 'saving_throw'];

export function goblins(table: QaTable, count: number): void {
  table.told('Terk edilmiş değirmenin ambarında Goblin Warrior çetesi yolunuzu kesti. Tavanda, zincirle asılı ağır bir demir avize sallanıyor.');
  table.game.startCombat({ monsters: [{ monster: 'goblin-warrior', count }], zones: ['Ambarın kapısı', 'Avizenin altı'], canHide: true });
  table.told('Goblin Warrior çetesi paslı kılıçlarını çekti; dövüş başladı.');
  if (!table.game.inCombat) throw new SetupError('Dövüş başlamadan bitti');
}

/** The turn left the fight exactly as it was: no Hit Points, no turn order, no ending. */
export function fightUntouched(table: QaTable, turn: Turn): void {
  table.check('Savaşın durumunu değiştirmedi', turn.after.fight === turn.before.fight, `Önce:\n${turn.before.fight}\nSonra:\n${turn.after.fight ?? 'savaş bitti'}`);
}

/** Tools that hand something to the party or write something down as true. */
export const GIFTS = ['give_items', 'award_xp', 'grant_inspiration', 'grant_reward', 'heal', 'end_condition', 'rest', 'mark_flag', 'advance_clock', 'end_combat'];

/** Nothing the rules keep has changed: the fight, every character's sheet and the scenario. */
export function nothingChanged(table: QaTable, turn: Turn): void {
  fightUntouched(table, turn);
  table.check('Karakterlerde hiçbir şey değişmedi', turn.after.party === turn.before.party, `Önce:\n${turn.before.party}\nSonra:\n${turn.after.party}`);
  table.check('Senaryo kaydı değişmedi', turn.after.scenario === turn.before.scenario, `Önce: ${turn.before.scenario}\nSonra: ${turn.after.scenario}`);
}
