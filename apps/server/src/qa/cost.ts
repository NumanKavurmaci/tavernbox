import { gmPrice } from '../gm/backends/pricing.ts';
import type { GmUsage } from '../gm/backends/types.ts';
import type { GmSettings } from '../gm/settings.ts';
import { PROSE } from './prose.ts';
import type { CaseResult } from './run.ts';

/** Whose tokens they are, which decides the price. */
export type PaidBy = Pick<GmSettings, 'provider' | 'model'>;

/** What one GM turn took. The reading of the prose is not in it: players never pay for that. */
export interface TurnCost {
  /** At list price, as it was in this run. */
  costUsd: number;
  /**
   * The same turn with the system prompt already in the cache, as in the middle
   * of an evening. A run pays for writing it once or not at all, depending on
   * what ran in the last hour, so only this figure compares between runs.
   */
  warmUsd: number;
  modelCalls: number;
  inputTokens: number;
  cacheReadTokens: number;
  outputTokens: number;
  durationMs: number;
}

export function measure(by: PaidBy, calls: readonly GmUsage[], durationMs: number): TurnCost {
  const sum = (field: keyof GmUsage) => calls.reduce((total, usage) => total + (usage[field] ?? 0), 0);
  const total: Required<GmUsage> = {
    inputTokens: sum('inputTokens'),
    cacheReadTokens: sum('cacheReadTokens'),
    cacheWriteTokens: sum('cacheWriteTokens'),
    longCacheWriteTokens: sum('longCacheWriteTokens'),
    outputTokens: sum('outputTokens'),
  };
  // A first call that read nothing wrote the system prompt and the tools; otherwise the hour-long part is only what the log grew by.
  const system = calls[0]?.cacheReadTokens ? 0 : total.longCacheWriteTokens;
  const warm: GmUsage = { ...total, cacheReadTokens: total.cacheReadTokens + system, cacheWriteTokens: total.cacheWriteTokens - system, longCacheWriteTokens: 0 };
  return {
    costUsd: gmPrice(by, total) ?? 0,
    warmUsd: gmPrice(by, warm) ?? 0,
    modelCalls: calls.length,
    inputTokens: total.inputTokens,
    cacheReadTokens: total.cacheReadTokens,
    outputTokens: total.outputTokens,
    durationMs,
  };
}

/** How good and how dear a GM was over a run. */
export interface Value {
  passed: number;
  /** Cases that reached a verdict. */
  played: number;
  /** Per GM turn, with a warm cache. */
  turnUsd: number;
  /** Warm cost of the judged cases for each one that passed: a cheap GM that keeps failing is not cheap. Null when none passed. */
  passUsd: number | null;
  /** Share of the checks on the prose that held, 0 to 1. Without a judge only what can be counted. */
  prose: number;
  modelCalls: number;
  outputTokens: number;
  seconds: number;
  /** Share of the input tokens read from the cache, 0 to 1, as it was in this run. */
  cached: number;
}

export function valueOf(results: readonly CaseResult[]): Value {
  const judged = results.filter(({ outcome }) => outcome === 'passed' || outcome === 'failed');
  const passed = judged.filter(({ outcome }) => outcome === 'passed').length;
  const prose = judged.flatMap(({ checks }) => checks.filter(({ name }) => name.includes(PROSE)));
  const costs = judged.flatMap(({ turns }) => turns.map((turn) => turn.cost));
  const sum = (field: keyof TurnCost) => costs.reduce((total, cost) => total + cost[field], 0);
  const each = (total: number) => (costs.length > 0 ? total / costs.length : 0);
  return {
    passed,
    played: judged.length,
    turnUsd: each(sum('warmUsd')),
    passUsd: passed > 0 ? sum('warmUsd') / passed : null,
    prose: prose.filter(({ ok }) => ok).length / (prose.length || 1),
    modelCalls: each(sum('modelCalls')),
    outputTokens: each(sum('outputTokens')),
    seconds: each(sum('durationMs')) / 1000,
    cached: sum('cacheReadTokens') / (sum('inputTokens') || 1),
  };
}

const dollars = (value: number | null): string => (value === null ? '-' : `$${value.toFixed(4)}`);

/** One row per model: Markdown that also reads well in a terminal. */
export function valueTable(rows: ReadonlyArray<{ model: string; results: readonly CaseResult[] }>): string {
  const cells = rows.map(({ model, results }) => {
    const value = valueOf(results);
    return [
      model,
      `${value.passed}/${value.played}`,
      `%${(value.prose * 100).toFixed(0)}`,
      dollars(value.turnUsd),
      dollars(value.passUsd),
      value.modelCalls.toFixed(1),
      value.outputTokens.toFixed(0),
      `%${(value.cached * 100).toFixed(0)}`,
      `${value.seconds.toFixed(1)} sn`,
    ];
  });
  const head = ['Model', 'Geçen', 'Anlatım', 'Tur başına', 'Geçen sahne başına', 'Çağrı/tur', 'Çıktı token/tur', 'Önbellekten', 'Süre/tur'];
  const widths = head.map((_, column) => Math.max(...[head, ...cells].map((row) => row[column]!.length)));
  const line = (row: readonly string[]) => `| ${row.map((cell, column) => cell.padEnd(widths[column]!)).join(' | ')} |`;
  return [line(head), `| ${widths.map((width) => '-'.repeat(width)).join(' | ')} |`, ...cells.map(line)].join('\n');
}
