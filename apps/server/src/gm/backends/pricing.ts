import type { GmSettings } from '../settings.ts';
import type { GmUsage } from './types.ts';

interface Price {
  /** US dollars per million tokens. */
  input: number;
  cacheRead: number;
  cacheWrite: number;
  /** For tokens kept an hour, where that costs more. */
  longCacheWrite?: number;
  output: number;
}

/**
 * List prices on 2026-12-22 for prompts of normal length, used only to show what
 * a turn cost. The provider's own bill is what counts. Sources:
 * platform.claude.com/docs/en/about-claude/pricing, developers.openai.com/api/docs/pricing,
 * ai.google.dev/gemini-api/docs/pricing, docs.grok.com/developers/pricing.
 */
const PRICES: Record<string, Price> = {
  'claude-fable-5-2': { input: 8, cacheRead: 0.2, cacheWrite: 10, longCacheWrite: 16, output: 40 },
  'claude-opus-5-6': { input: 4, cacheRead: 0.2, cacheWrite: 5, longCacheWrite: 8, output: 20 },
  'claude-sonnet-5-6': { input: 2, cacheRead: 0.1, cacheWrite: 2.5, longCacheWrite: 4, output: 10 },
  // Five times this for a prompt over 100,000 tokens, which a GM turn stays far below.
  'claude-haiku-5-5': { input: 0.1, cacheRead: 0.01, cacheWrite: 0.125, longCacheWrite: 0.2, output: 0.5 },
  'gpt-6.3-astra': { input: 8, cacheRead: 0.4, cacheWrite: 10, output: 40 },
  'gpt-6.2-sol': { input: 2, cacheRead: 0.1, cacheWrite: 2.5, output: 10 },
  'gpt-6.1-terra': { input: 1, cacheRead: 0.05, cacheWrite: 1.25, output: 5 },
  'gpt-6-luna': { input: 0.1, cacheRead: 0.01, cacheWrite: 0.125, output: 0.5 },
  // The price from 2027-01-01; until then it is half of this.
  'gemini-3.8-flash': { input: 1.5, cacheRead: 0.15, cacheWrite: 1.5, output: 7.5 },
  'grok-4.7': { input: 2, cacheRead: 0.5, cacheWrite: 2, output: 6 },
  'grok-4.3': { input: 1.25, cacheRead: 0.2, cacheWrite: 1.25, output: 2.5 },
};

/** What the tokens cost at list price, or null for a model that is not in the table. */
export function listPrice(model: string, usage: GmUsage): number | null {
  const price = PRICES[model];
  if (!price) return null;
  const fresh = usage.inputTokens - usage.cacheReadTokens - usage.cacheWriteTokens;
  const long = usage.longCacheWriteTokens ?? 0;
  return (
    (fresh * price.input +
      usage.cacheReadTokens * price.cacheRead +
      (usage.cacheWriteTokens - long) * price.cacheWrite +
      long * (price.longCacheWrite ?? price.cacheWrite) +
      usage.outputTokens * price.output) /
    1_000_000
  );
}

/** What the GM's own tokens cost: nothing on this computer, the list price elsewhere. */
export const gmPrice = ({ provider, model }: Pick<GmSettings, 'provider' | 'model'>, usage: GmUsage): number | null =>
  provider === 'local' ? 0 : listPrice(model, usage);
