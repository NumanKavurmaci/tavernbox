import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { SUPPORTED_SPELLS } from '@dnd/rules-engine';
import { ruleTexts } from '@dnd/srd-data';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from './app.ts';

let undo: (() => unknown)[] = [];
afterEach(async () => {
  for (const step of undo.reverse()) await step();
  undo = [];
});

async function start(webDistPath?: string) {
  const app = await buildApp({ database: ':memory:', webOrigins: [], logger: false, ...(webDistPath ? { webDistPath } : {}) });
  undo.push(() => app.close());
  return app;
}

describe('the guide', () => {
  it('lists every spell that has a text, to anyone', async () => {
    const response = await (await start()).inject({ method: 'GET', url: '/api/guide/spells' });
    expect(response.statusCode).toBe(200);
    const spells = response.json() as { index: string; supported: boolean }[];
    expect(spells.map(({ index }) => index).sort()).toEqual(Object.keys(ruleTexts('spells', 'tr')).sort());
    expect(spells.filter(({ supported }) => supported).map(({ index }) => index).sort()).toEqual([...SUPPORTED_SPELLS].sort());
  });

  it('opens the page at every address under /guide', async () => {
    const folder = mkdtempSync(path.join(tmpdir(), 'guide-'));
    undo.push(() => rmSync(folder, { recursive: true }));
    writeFileSync(path.join(folder, 'index.html'), 'the page');
    const app = await start(folder);
    for (const url of ['/guide', '/guide/spells', '/guide/spells/fireball?server=x']) {
      expect((await app.inject({ method: 'GET', url })).body).toBe('the page');
    }
  });
});
