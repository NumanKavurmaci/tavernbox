import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';

/** The package for players (apps/host/package) leaves the Claude Agent SDK out, and every other Game Master has to work without it. */
it('needs the Agent SDK only where it is used', () => {
  const source = new URL('../../', import.meta.url);
  const users = readdirSync(source, { recursive: true, encoding: 'utf8' })
    .map((path) => path.replaceAll('\\', '/'))
    .filter((path) => path.endsWith('.ts') && !path.endsWith('.test.ts'))
    .filter((path) => /^import (?!type ).*'@anthropic-ai\/claude-agent-sdk'/m.test(readFileSync(new URL(path, source), 'utf8')));
  expect(users).toEqual(['gm/backends/claude-sdk.ts']);
});
