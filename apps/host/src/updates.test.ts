import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { Project } from './project.mjs';
import { Updates, compareVersions, issuePage } from './updates.mjs';

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'dnd-updates-'));
  writeFileSync(join(root, 'package.json'), '{"version":"1.0.14-alpha"}');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const look = async (releases: unknown, { ok = true, values = {} } = {}) => {
  let asked = 0;
  const ask = (async () => {
    asked += 1;
    if (releases instanceof Error) throw releases;
    return { ok, json: async () => releases };
  }) as unknown as typeof fetch;
  const updates = new Updates(new Project(root), { values: () => values }, { ask });
  await updates.look();
  return { newer: updates.newer, asked };
};
const tags = (...names: string[]) => names.map((tag_name) => ({ tag_name, draft: false }));

it('puts versions in order', () => {
  const inOrder = ['1.0.9-alpha', '1.0.10-alpha', '1.1.0-alpha', '1.1.0-beta', '1.1.0', '1.1.1-alpha', '2.0.0'];
  expect([...inOrder].reverse().sort(compareVersions)).toEqual(inOrder);
});

it('tells of a newer version only', async () => {
  expect((await look(tags('v1.0.9-alpha', 'v1.1.0-beta', 'v1.0.15-alpha'))).newer).toBe('1.1.0-beta');
  expect((await look(tags('v1.0.14-alpha', 'v1.0.9-alpha'))).newer).toBeNull();
  expect((await look([{ tag_name: 'v2.0.0', draft: true }])).newer).toBeNull();
  // A name that is no version cannot get into the address that is opened.
  expect((await look(tags('v9.9.9/../../evil', 'latest'))).newer).toBeNull();
});

it('says nothing when GitHub does not answer, and asks nothing when told not to', async () => {
  expect((await look(new Error('offline'))).newer).toBeNull();
  expect((await look([], { ok: false })).newer).toBeNull();
  expect(await look(tags('v2.0.0'), { values: { UPDATE_CHECK: ' Off ' } })).toEqual({ newer: null, asked: 0 });
});

it('opens the form with the version filled in', () => {
  expect(issuePage('1.0.14-alpha')).toBe('https://github.com/NumanKavurmaci/tavernbox/issues/new?template=bug_report.yml&version=1.0.14-alpha');
});
