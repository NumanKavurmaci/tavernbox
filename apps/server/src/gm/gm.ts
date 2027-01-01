import { config } from '../config.ts';
import type { Game } from '../game.ts';
import { arenaOptions, arenaTurn } from './arena.ts';
import type { GmBackend, GmTrace } from './backends/types.ts';
import { HISTORY_WINDOW, buildSystemPrompt, buildTurnPrompt } from './prompt.ts';
import type { GmProvider, GmSettings } from './settings.ts';
import { NarrationStream, splitNarration } from './suggestions.ts';
import { onlyWhatWasTold } from './told-only.ts';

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

/**
 * Runs one GM turn with the AI chosen in the settings: it reads the recent log,
 * calls rules tools as needed and narrates. The narration ends with the options
 * for the players, which are cut off the text here and returned on their own.
 * The way from fight to fight in an arena needs no AI at all.
 */
export async function runGmTurn(
  game: Game,
  onDelta: (text: string) => void = () => {},
  settings: GmSettings = config.gm,
  trace?: GmTrace,
  signal?: AbortSignal,
): Promise<GmTurnResult> {
  const started = Date.now();
  const arena = await arenaTurn(game);
  if (arena) {
    onDelta(arena.narration);
    return { ...arena, durationMs: Date.now() - started, costUsd: 0, costKnown: true, modelCalls: 0, inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0, sessionTools: [], sessionMcpServers: [] };
  }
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
    ...(signal ? { signal } : {}),
  });
  const rest = shown.end();
  if (rest) onDelta(rest);
  const told = splitNarration(text);
  // In a fight the players choose from the game's own controls.
  if (game.inCombat) told.suggestions = [];
  else told.suggestions = [...(arenaOptions(game) ?? onlyWhatWasTold(game, told))];
  return { ...told, ...measures, costUsd: costUsd ?? 0, costKnown: costUsd !== null };
}
