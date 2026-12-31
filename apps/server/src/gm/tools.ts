import type { SdkMcpToolDefinition } from '@anthropic-ai/claude-agent-sdk';
import type { Game } from '../game.ts';
import { gmActions, takesItems } from './actions.ts';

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

/**
 * The AI GM's only way to affect the game: what a GM can do (./actions.ts), each as a tool whose refusal comes
 * back as a result the AI can read. They are plain objects: the package for players has no Claude Agent SDK.
 */
export function buildGmTools(game: Game): SdkMcpToolDefinition[] {
  return gmActions(game).map((action) => ({
    name: action.name,
    description: action.description,
    inputSchema: action.schema,
    handler: (args: unknown) => attempt(() => action.run(args as never))(),
  }));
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

/** Offered only at a table with the spell components rule, where a caster can lose what it casts with. */
const TAKING_TOOLS = ['take_items'] as const;

const qualified = (names: readonly string[]): string[] => names.map((name) => `mcp__${GM_SERVER_NAME}__${name}`);

/** Every tool the GM can hold at a table without the spell components rule, fully qualified. */
export const GM_TOOL_NAMES = qualified([...CORE_TOOLS, ...RAISING_TOOLS, ...SCENARIO_TOOLS]);

/** The tools of this turn, fully qualified as the Agent SDK expects them in allowedTools. */
export function gmToolNames(game: Game): string[] {
  return qualified([...CORE_TOOLS, ...(game.raisable.length > 0 ? RAISING_TOOLS : []), ...(game.scenario === null ? [] : SCENARIO_TOOLS), ...(takesItems(game) ? TAKING_TOOLS : [])]);
}
