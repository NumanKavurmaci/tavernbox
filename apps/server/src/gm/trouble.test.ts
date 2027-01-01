import { APIConnectionError, APIError } from '@anthropic-ai/sdk';
import OpenAI from 'openai';
import { expect, it } from 'vitest';
import { PHRASES } from '../phrases.ts';
import { GM_TROUBLES, gmTrouble } from './trouble.ts';

const claude = (status: number, type: string, message: string) => APIError.generate(status, { type: 'error', error: { type, message } }, undefined, new Headers());
const openai = (status: number, code: string, message: string) => OpenAI.APIError.generate(status, { error: { code, message } }, undefined, new Headers());
const failed = (text: string) => new Error(`GM turn failed: ${text}`);

it.each([
  [claude(401, 'authentication_error', 'invalid x-api-key'), 'claude-api', 'key'],
  [claude(400, 'invalid_request_error', 'Your credit balance is too low to access the Anthropic API.'), 'claude-api', 'credit'],
  [claude(429, 'rate_limit_error', 'This request would exceed your rate limit.'), 'claude-api', 'limit'],
  [claude(404, 'not_found_error', 'model: claude-nine'), 'claude-api', 'model'],
  [claude(529, 'overloaded_error', 'Overloaded'), 'claude-api', 'busy'],
  [new APIConnectionError({ cause: Object.assign(new Error('getaddrinfo'), { code: 'ENOTFOUND' }) }), 'claude-api', 'network'],
  [failed('Claude stopped with "refusal"'), 'claude-api', 'refused'],
  [openai(429, 'insufficient_quota', 'You exceeded your current quota, please check your plan and billing details.'), 'openai', 'credit'],
  [openai(429, 'rate_limit_exceeded', 'Rate limit reached for gpt'), 'openai', 'limit'],
  [openai(401, 'invalid_api_key', 'Incorrect API key provided'), 'openai', 'key'],
  [failed('Gemini: The model is overloaded. Please try again later.'), 'gemini', 'busy'],
  [failed('Grok: the stream ended early'), 'grok', 'network'],
  [failed("You've hit your limit · resets 3pm"), 'claude', 'limit'],
  [failed('Invalid API key · Please run /login'), 'claude', 'sign-in'],
  [failed('API Error: 500 {"type":"error"}'), 'claude', 'busy'],
  [new Error('Yerel yapay zekâya ulaşılamadı'), 'local', 'local'],
  [new TypeError('x is not a function'), 'claude-api', 'unknown'],
] as const)('%s', (error, provider, kind) => {
  expect(gmTrouble(error, provider).kind).toBe(kind);
});

it('tells the host what caused it and the table one sentence', () => {
  expect(gmTrouble(new Error('fetch failed', { cause: new Error('certificate has expired') }), 'openai').detail).toBe('fetch failed\ncertificate has expired');
  for (const kind of GM_TROUBLES) for (const say of [PHRASES.tr, PHRASES.en]) expect(say.gmFailed(kind)).toMatch(/^(GM yanıt veremedi|The GM could not answer)\. \S.+\.$/);
});
