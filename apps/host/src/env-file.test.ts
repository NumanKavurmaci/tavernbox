import { parseEnv } from 'node:util';
import { describe, expect, it } from 'vitest';
import { changeEnv } from './env-file.mjs';

describe('changing .env', () => {
  it('changes a line where it stands and leaves every other one alone', () => {
    const text = '# Ayarlarım\nGM_PROVIDER=claude\nANTHROPIC_API_KEY =gizli\n\n# GM_MODEL=\nPORT=8787\n';
    expect(changeEnv(text, { GM_PROVIDER: 'gemini', GEMINI_API_KEY: 'abc', PORT: null })).toBe(
      '# Ayarlarım\nGM_PROVIDER=gemini\nANTHROPIC_API_KEY =gizli\n\n# GM_MODEL=\nGEMINI_API_KEY=abc\n',
    );
  });

  it('keeps one line for a name that was there twice, and understands Windows line ends', () => {
    expect(changeEnv('A=1\r\nB=2\r\nA=3\r\n', { A: '4' })).toBe('A=4\nB=2\n');
    expect(changeEnv('', { A: '1' })).toBe('A=1\n');
  });

  it('writes values that Node reads back unchanged', () => {
    for (const value of ['postgresql://a:p%40ss@host/db?sslmode=require&x=1', 'has # and spaces', "it's", 'say "hi"']) {
      expect(parseEnv(changeEnv('', { VALUE: value })).VALUE).toBe(value);
    }
    expect(() => changeEnv('', { VALUE: 'a\nEVIL=1' })).toThrow();
  });
});
