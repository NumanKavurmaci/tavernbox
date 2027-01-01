import type { Game } from '../../game.ts';
import type { TurnPrompt } from '../prompt.ts';
import type { GmSettings } from '../settings.ts';

/**
 * Watches a turn as it happens: what each model call used and what each tool
 * was asked and answered, also in a turn that fails later. The Agent SDK runs
 * its own loop and reports only the usage.
 */
export interface GmTrace {
  usage(usage: GmUsage): void;
  tool(call: { name: string; args: unknown; text: string; isError: boolean }): void;
}

/** What one GM turn hands to the AI that runs it. */
export interface GmRequest {
  game: Game;
  system: string;
  prompt: TurnPrompt;
  settings: GmSettings;
  /** Receives the raw text as it streams, with the option marker still in it. */
  onText: (text: string) => void;
  trace?: GmTrace;
  /** Aborted when the table stops the turn: no more model calls, and no tool is run any more. */
  signal?: AbortSignal;
}

export interface GmUsage {
  /** Every input token, cached or not. */
  inputTokens: number;
  /** The part of `inputTokens` read from the prompt cache. */
  cacheReadTokens: number;
  /** The part of `inputTokens` written to the prompt cache. */
  cacheWriteTokens: number;
  /** The part of `cacheWriteTokens` kept for an hour, which Claude charges more for. */
  longCacheWriteTokens?: number;
  /** Output tokens, reasoning included. */
  outputTokens: number;
}

export interface GmReply extends GmUsage {
  /** The whole text of the turn, with the option marker still in it. */
  text: string;
  durationMs: number;
  firstTokenMs?: number;
  /** Null when the price of the model is not known. */
  costUsd: number | null;
  modelCalls: number;
  sessionTools: string[];
  sessionMcpServers: string[];
}

/** One way to reach an AI: runs a whole turn, tool calls included. */
export type GmBackend = (request: GmRequest) => Promise<GmReply>;

/** A turn is normally one or two rounds of tool calls and a narration. */
export const MAX_MODEL_CALLS = 10;
