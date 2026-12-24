import { createSdkMcpServer, tool } from '@anthropic-ai/claude-agent-sdk';
import type { Game } from '../game.ts';
import { gmActions } from './actions.ts';

export const GM_SERVER_NAME = 'game';

const ok = (text: string) => ({ content: [{ type: 'text' as const, text }] });
const failed = (error: unknown) => ({
  content: [{ type: 'text' as const, text: error instanceof Error ? error.message : String(error) }],
  isError: true,
});

/** Runs a tool body and turns a refusal by the game into an error result the GM can read and act on. */
const attempt = (run: () => string | Promise<string>) => async () => {
  try {
    return ok(await run());
  } catch (error) {
    return failed(error);
  }
};

const always = { alwaysLoad: true } as const;

/**
 * The AI GM's only way to affect the game: what a GM can do (./actions.ts), each as a tool whose refusal comes
 * back as a result the AI can read.
 */
export function buildGmTools(game: Game) {
  return gmActions(game).map((action) => tool(action.name, action.description, action.schema, (args) => attempt(() => action.run(args as never))(), always));
}

const CORE_TOOLS = [
  'ability_check',
  'saving_throw',
  'group_roll',
  'roll_dice',
  'grant_inspiration',
  'start_combat',
  'end_combat',
  'deal_damage',
  'heal',
  'end_condition',
  'rest',
  'award_xp',
  'give_items',
  'find_item',
  'show_wares',
  'trade',
] as const;
/** Offered only while the story may bring a dead character back. */
const RAISING_TOOLS = ['revive_character'] as const;
/** Offered only while a scenario is loaded; without one they would be dead weight in every prompt. */
const SCENARIO_TOOLS = ['start_encounter', 'move_party', 'record_world', 'mark_flag', 'advance_clock', 'grant_reward'] as const;

const qualified = (names: readonly string[]): string[] => names.map((name) => `mcp__${GM_SERVER_NAME}__${name}`);

/** Every tool the GM can ever hold, fully qualified. */
export const GM_TOOL_NAMES = qualified([...CORE_TOOLS, ...RAISING_TOOLS, ...SCENARIO_TOOLS]);

/** The tools of this turn, fully qualified as the Agent SDK expects them in allowedTools. */
export function gmToolNames(game: Game): string[] {
  return qualified([...CORE_TOOLS, ...(game.raisable.length > 0 ? RAISING_TOOLS : []), ...(game.scenario === null ? [] : SCENARIO_TOOLS)]);
}

export function createGmToolServer(game: Game) {
  const tools = buildGmTools(game);
  const expected = gmToolNames(game);
  if (tools.length !== expected.length || tools.some((entry, index) => qualified([entry.name])[0] !== expected[index])) {
    throw new Error('GM tool list and tool names are out of step');
  }
  return createSdkMcpServer({ name: GM_SERVER_NAME, version: '0.1.0', tools });
}
