import { gmPrice } from '../gm/backends/pricing.ts';
import type { GmUsage } from '../gm/backends/types.ts';
import type { QaCase } from './scenes.ts';
import type { PaidBy } from './cost.ts';
import { QaTable, type Check, type Outside, type Turn } from './table.ts';

/**
 * passed / failed: how the GM did. error: the case did not finish, by a fault
 * that says nothing about the GM. skipped: the budget ran out first.
 */
export type Outcome = 'passed' | 'failed' | 'error' | 'skipped';

export interface CaseResult {
  id: string;
  title: string;
  outcome: Outcome;
  checks: Check[];
  turns: Array<Omit<Turn, 'before' | 'after' | 'events'>>;
  /** What the case cost in all, the reading of the prose included. */
  costUsd: number;
  error?: string;
}

export class BudgetError extends Error {}

/** Counts what the run has cost at list price and stops it at the limit. */
export class Budget {
  spentUsd = 0;

  constructor(readonly limitUsd: number) {}

  /**
   * Asked before each paid step, so one GM turn or one reading can run past the
   * limit but no further call starts beyond it.
   */
  check(): void {
    if (this.spentUsd >= this.limitUsd) throw new BudgetError(`Harcama sınırı doldu: $${this.spentUsd.toFixed(3)} / $${this.limitUsd.toFixed(2)}`);
  }

  spend(by: PaidBy, usage: GmUsage): void {
    this.spentUsd += price(by, usage);
  }
}

function price(by: PaidBy, usage: GmUsage): number {
  const cost = gmPrice(by, usage);
  // Without a price the limit would guard nothing.
  if (cost === null) throw new Error(`${by.model} fiyatı bilinmiyor; apps/server/src/gm/backends/pricing.ts içine ekle.`);
  return cost;
}

/** Throws for a model whose cost could not be counted. */
export const checkPriced = (by: PaidBy): void => void price(by, NO_USAGE);

const NO_USAGE: GmUsage = { inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0 };

export interface RunOptions extends Pick<Outside, 'gmTurn' | 'settings' | 'judge'> {
  budget: Budget;
  onResult?(result: CaseResult): void;
}

/** Plays the cases one after the other: they share the prompt cache, which makes the later ones cheaper. */
export async function runCases(cases: readonly QaCase[], { budget, onResult, ...paid }: RunOptions): Promise<CaseResult[]> {
  checkPriced(paid.settings);
  const results: CaseResult[] = [];
  for (const { id, title, seed, run } of cases) {
    const before = budget.spentUsd;
    const table = new QaTable({ ...paid, maySpend: () => budget.check(), spend: (by, usage) => budget.spend(by, usage) }, seed);
    let outcome: Outcome;
    let error: string | undefined;
    try {
      await run(table);
      outcome = table.checks.some((check) => !check.ok && check.severity === 'fail') ? 'failed' : 'passed';
    } catch (caught) {
      outcome = caught instanceof BudgetError ? 'skipped' : 'error';
      error = caught instanceof Error ? caught.message : String(caught);
    }
    const result: CaseResult = {
      id,
      title,
      outcome,
      checks: table.checks,
      turns: table.turns.map(({ prompt, tools, narration, suggestions, cost }) => ({ prompt, tools, narration, suggestions, cost })),
      costUsd: budget.spentUsd - before,
      ...(error !== undefined ? { error } : {}),
    };
    results.push(result);
    onResult?.(result);
  }
  return results;
}
