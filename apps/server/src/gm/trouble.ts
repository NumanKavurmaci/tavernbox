import type { GmSettings } from './settings.ts';

/** Why the Game Master did not answer. Each has a sentence for the table (phrases.ts) and advice for the host (apps/host/src/gm.mjs). */
export const GM_TROUBLES = ['sign-in', 'key', 'credit', 'limit', 'busy', 'model', 'refused', 'network', 'local', 'unknown'] as const;
export type GmTroubleKind = (typeof GM_TROUBLES)[number];

export interface GmTrouble {
  kind: GmTroubleKind;
  /** What the provider or the program said, for the host alone. */
  detail: string;
}

const MAX_DETAIL = 1000;

const UNREACHABLE = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EHOSTUNREACH', 'ENETUNREACH', 'EPIPE', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_SOCKET']);

/** An error and what caused it, outermost first: a failed connection hides its reason some levels down. */
function chain(error: unknown): Error[] {
  const errors: Error[] = [];
  for (let at = error; at instanceof Error && errors.length < 5; at = at.cause) errors.push(at);
  return errors;
}

/**
 * Tells from what was thrown why a turn failed. The providers' libraries give a
 * status; Claude Code and a stream that broke off give only words, and an empty
 * account answers with the same status as one that asked too often, so the words
 * are read first.
 */
function kindOf(error: unknown, provider: GmSettings['provider']): GmTroubleKind {
  const errors = chain(error);
  // Everything that goes wrong between the game and a model on the host's own computer is mended there.
  if (provider === 'local') return 'local';
  const words = errors.map((each) => each.message).join('\n');
  const status = errors.map((each) => (each as { status?: unknown }).status).find((each) => typeof each === 'number') ?? Number(/\b(?:API Error|status(?: code)?)[: ]+(\d{3})\b/i.exec(words)?.[1]);
  const signIn = provider === 'claude';

  if (/credit balance|insufficient[_ ](?:quota|credits|funds)|exceeded your current quota|billing|payment required|run out of credits|spending limit/i.test(words) || status === 402) return 'credit';
  if (/usage limit|rate[_ -]?limit|hit your (?:\w+ )?limit|limit reached|too many requests|RESOURCE_EXHAUSTED/i.test(words) || status === 429) return 'limit';
  if (/api[_ ]key|authentication|unauthorized|not logged in|please run \/login|oauth token|log in again/i.test(words) || status === 401 || status === 403) return signIn ? 'sign-in' : 'key';
  if (/model.{0,80}(?:not found|does not exist|not available|no access|not supported)|not_found_error|issue with the selected model/i.test(words) || status === 404) return 'model';
  if (/refus|content[_ ]filter|safety|prohibited/i.test(words)) return 'refused';
  if (/overloaded|service unavailable|internal server error|high demand|bad gateway/i.test(words) || (typeof status === 'number' && status >= 500)) return 'busy';
  if (errors.some((each) => UNREACHABLE.has(String((each as { code?: unknown }).code))) || /connection error|fetch failed|timed out|socket hang up|network|stream ended early|unable to connect/i.test(words)) return 'network';
  return 'unknown';
}

export function gmTrouble(error: unknown, provider: GmSettings['provider']): GmTrouble {
  const said = chain(error).map((each) => each.message).filter(Boolean);
  return { kind: kindOf(error, provider), detail: (said.length > 0 ? [...new Set(said)].join('\n') : String(error)).slice(0, MAX_DETAIL) };
}
