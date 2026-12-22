import { describe, expect, it } from 'vitest';
import { gmSettings } from './settings.ts';

describe('GM settings', () => {
  it('uses the Claude Code login by default and the key when only a key is given', () => {
    expect(gmSettings({})).toEqual({ provider: 'claude', model: 'claude-sonnet-5-6', effort: 'medium' });
    expect(gmSettings({ ANTHROPIC_API_KEY: 'k' })).toMatchObject({ provider: 'claude-api', apiKey: 'k' });
  });

  it('keeps the login when it is asked for, even with keys around', () => {
    const settings = gmSettings({ GM_PROVIDER: 'claude', ANTHROPIC_API_KEY: 'k', OPENAI_API_KEY: 'o' });
    expect(settings.provider).toBe('claude');
    expect(settings.apiKey).toBeUndefined();
  });

  it('gives each provider its own key and default model', () => {
    const env = { OPENAI_API_KEY: 'o', GEMINI_API_KEY: 'g', XAI_API_KEY: 'x' };
    expect(gmSettings({ ...env, GM_PROVIDER: 'openai' })).toMatchObject({ apiKey: 'o', model: 'gpt-6.2-sol' });
    expect(gmSettings({ ...env, GM_PROVIDER: 'gemini' })).toMatchObject({ apiKey: 'g', model: 'gemini-3.8-flash' });
    expect(gmSettings({ ...env, GM_PROVIDER: 'grok', GM_MODEL: 'grok-4.3' })).toMatchObject({ apiKey: 'x', model: 'grok-4.3' });
  });

  it('needs neither a key nor a model name for a local AI', () => {
    expect(gmSettings({ GM_PROVIDER: 'local', ANTHROPIC_API_KEY: 'k' })).toEqual({ provider: 'local', model: 'auto', effort: 'medium' });
    expect(gmSettings({ GM_PROVIDER: 'local', GM_MODEL: 'gpt-oss-20b', LOCAL_AI_URL: 'http://127.0.0.1:11434/v1', LOCAL_AI_KEY: 'l' })).toMatchObject({ model: 'gpt-oss-20b', baseUrl: 'http://127.0.0.1:11434/v1', apiKey: 'l' });
    expect(() => gmSettings({ GM_PROVIDER: 'local', GM_MODEL: 'claude-sonnet-5-6' })).toThrow(/GM_MODEL/);
    expect(() => gmSettings({ GM_PROVIDER: 'local', LOCAL_AI_URL: 'localhost:1234' })).toThrow(/LOCAL_AI_URL/);
  });

  it('refuses a missing key, an unknown provider and a model of another provider', () => {
    expect(() => gmSettings({ GM_PROVIDER: 'openai' })).toThrow(/OPENAI_API_KEY/);
    expect(() => gmSettings({ GM_PROVIDER: 'toString' })).toThrow(/GM_PROVIDER/);
    expect(() => gmSettings({ GM_PROVIDER: 'grok', XAI_API_KEY: 'x', GM_MODEL: 'claude-sonnet-5-6' })).toThrow(/GM_MODEL/);
  });
});
