import { loadScenario } from '@dnd/scenarios';
import { config } from '../config.ts';
import type { Game } from '../game.ts';
import type { GmBackend, GmTrace } from './backends/types.ts';
import { HISTORY_WINDOW, buildSystemPrompt, buildTurnPrompt } from './prompt.ts';
import type { GmProvider, GmSettings } from './settings.ts';
import { NarrationStream, splitNarration, withoutUntold, type SplitNarration } from './suggestions.ts';

export interface GmTurnResult {
  narration: string;
  /** Options the GM offers the players for their next step. */
  suggestions: string[];
  durationMs: number;
  /** Time to the first streamed token, when it is known. */
  firstTokenMs?: number;
  /** What the turn costs at API prices; 0 when the price of the model is not known, see `costKnown`. */
  costUsd: number;
  costKnown?: boolean;
  modelCalls: number;
  /** Every input token of the turn, summed over its model calls: fresh, cache writes and cache reads. */
  inputTokens: number;
  /** The part of `inputTokens` that was read from the prompt cache, which costs a small fraction of a fresh token. */
  cacheReadTokens: number;
  /** The part of `inputTokens` that was written to the prompt cache. */
  cacheWriteTokens: number;
  outputTokens: number;
  /** Every tool the GM was given. */
  sessionTools: string[];
  /** Every MCP server the session had connected or was connecting to. */
  sessionMcpServers: string[];
}

/** Loaded when used, so a game run by one AI does not start the libraries of the others. */
const BACKENDS: Record<GmProvider, () => Promise<GmBackend>> = {
  claude: async () => (await import('./backends/claude-sdk.ts')).claudeSdk,
  'claude-api': async () => (await import('./backends/claude-api.ts')).claudeApi,
  openai: async () => (await import('./backends/responses.ts')).openai,
  gemini: async () => (await import('./backends/gemini.ts')).gemini,
  grok: async () => (await import('./backends/responses.ts')).grok,
  local: async () => (await import('./backends/local.ts')).local,
};

/** The options without the people and places of the scenario that the players have not heard of: the GM's notes hold them all from the start. */
function onlyWhatWasTold(game: Game, { narration, suggestions }: SplitNarration): string[] {
  if (!game.scenario || suggestions.length === 0) return suggestions;
  const { id, locationId } = game.scenario;
  const { npcs, locations } = loadScenario(id, game.language);
  const told = game.log.recent(HISTORY_WINDOW).flatMap((event) => (event.type === 'narration' || event.type === 'player_action' ? [event.text] : event.type === 'combat' ? event.lines : []));
  const party = game.party.flatMap(({ build }) => [build.name, build.backstory ?? '']);
  return withoutUntold(
    suggestions,
    [...told, ...party, narration].join('\n'),
    { people: npcs.map((npc) => npc.name), places: locations.filter((place) => place.id !== locationId).map((place) => place.name) },
    game.language,
  );
}

/**
 * Runs one GM turn with the AI chosen in the settings: it reads the recent log,
 * calls rules tools as needed and narrates. The narration ends with the options
 * for the players, which are cut off the text here and returned on their own.
 */
export async function runGmTurn(
  game: Game,
  onDelta: (text: string) => void = () => {},
  settings: GmSettings = config.gm,
  trace?: GmTrace,
): Promise<GmTurnResult> {
  const backend = await BACKENDS[settings.provider]();
  const shown = new NarrationStream();
  const { text, costUsd, ...measures } = await backend({
    game,
    system: buildSystemPrompt(game),
    prompt: buildTurnPrompt(game.log.recent(HISTORY_WINDOW), game),
    settings,
    onText: (delta) => {
      const visible = shown.push(delta);
      if (visible) onDelta(visible);
    },
    ...(trace ? { trace } : {}),
  });
  const rest = shown.end();
  if (rest) onDelta(rest);
  const told = splitNarration(text);
  // In a fight the players choose from the game's own controls.
  if (game.inCombat) told.suggestions = [];
  told.suggestions = onlyWhatWasTold(game, told);
  return { ...told, ...measures, costUsd: costUsd ?? 0, costKnown: costUsd !== null };
}
