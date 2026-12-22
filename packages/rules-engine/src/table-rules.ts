import { PLAYER_ROLLS, type PlayerRoll } from './decisions.ts';

/**
 * Rules a table can set for itself. The defaults are the rulebook's; a table
 * that plays otherwise hands its own to whoever grants or spends the thing.
 */
export interface TableRules {
  /** Heroic Inspiration one character can hold at a time. */
  heroicInspirationLimit: number;
  /** The d20s the players roll for their own characters. One left out is rolled for them at once. */
  playerRolls: readonly PlayerRoll[];
}

export const DEFAULT_TABLE_RULES: Readonly<TableRules> = { heroicInspirationLimit: 1, playerRolls: PLAYER_ROLLS };
