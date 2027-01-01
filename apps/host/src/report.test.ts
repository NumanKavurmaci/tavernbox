import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { homedir, hostname, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Host } from './host.mjs';
import { earlierLogs, newLog } from './logs.mjs';
import { reportText, withoutSecrets, writeReport } from './report.mjs';

let root: string;
beforeEach(() => {
  root = `${mkdtempSync(join(tmpdir(), 'dnd-report-'))}/`;
  writeFileSync(`${root}package.json`, '{"version":"1.0.15-alpha"}');
  mkdirSync(`${root}data/logs`, { recursive: true });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(root, { recursive: true, force: true });
});

it('keeps the logs of the last times', () => {
  const file = `${root}data/logs/table.log`;
  for (let day = 1; day <= 13; day += 1) {
    newLog(file);
    writeFileSync(file, `day ${day}`, { flag: 'a' });
    utimesSync(file, new Date(2027, 0, day), new Date(2027, 0, day));
  }
  expect(readFileSync(file, 'utf8')).toBe('day 13');
  const earlier = earlierLogs(file);
  expect(earlier.map((path) => readFileSync(path, 'utf8'))).toEqual(Array.from({ length: 10 }, (_, index) => `day ${12 - index}`));
  // Another kind of log is not counted among them.
  writeFileSync(`${root}data/logs/tunnel.log`, 'x');
  newLog(`${root}data/logs/tunnel.log`);
  expect(earlierLogs(file)).toEqual(earlier);
});

it('writes a report without a key, a password, an invitation or a name in it', () => {
  // Put together here, so that a scan for real keys does not stop at this file.
  const key = ['sk', 'ant', 'api03', 'Zx9'.repeat(12)].join('-');
  const other = ['AI', 'za', 'Q7w'.repeat(12)].join('');
  const database = `postgresql://${'ada_owner'}:${'npg'}_p4ssw0rdp4ss@ep-quiet-sea-1.neon.tech/dnd`;
  writeFileSync(`${root}.env`, [`ANTHROPIC_API_KEY=${key}`, 'GM_PROVIDER=claude-api', `DATABASE_URL=${database}`, 'SITE_URL=https://masa.example.org', 'MY_OWN=hazine'].join('\n'));
  writeFileSync(`${root}data/table-key.txt`, 'a1b2c3d4e5f6a7b8');
  const secret = [
    `{"level":50,"hostname":${JSON.stringify(hostname())},"err":{"message":"401 invalid key ${key}","stack":"at C:\\\\Users\\\\Ada Yilmaz\\\\game\\\\x.ts"}}`,
    `GET /games/gizli-masa?signup-code=KOD12345 from 88.241.10.7, host brave-otter-blue-sky.trycloudflare.com`,
    `password authentication failed for user "ada_owner" at ep-quiet-sea-1.neon.tech`,
    `cut key ${key.slice(0, 20)}, ${other}, ada@example.org, ${homedir()}/dnd, a1b2c3d4e5f6a7b8, masa.example.org`,
    'GM turn failed on port 127.0.0.1:8787',
  ].join('\n');
  writeFileSync(`${root}data/logs/table.log`, secret);

  const host = new Host(root);
  host.heardOfGm({ kind: 'key', detail: `Incorrect key ${key}` });
  host.info = { users: ['ada', 'can'], parties: [{ name: 'Masa', slug: 'gizli-masa', signupCode: 'KOD12345' }], characters: 3, format: 1, tooNew: false, version: '1.0.15-alpha' };
  const text = reportText(host);
  for (const kept of [key, key.slice(0, 20), other, 'p4ssw0rd', 'ada_owner', 'neon.tech', 'gizli-masa', 'KOD12345', '88.241.10.7', 'brave-otter', 'ada@example', 'Ada', 'Yilmaz', 'a1b2c3d4', 'masa.example.org', 'hazine', `"${hostname()}"`, `${homedir()}/dnd`]) {
    expect(text, kept).not.toContain(kept);
  }
  for (const told of ['version: 1.0.15-alpha (source)', 'Game Master: claude-api', 'ANTHROPIC_API_KEY=(set)', 'GM_PROVIDER=claude-api', '2 players, 1 tables, 3 characters', 'API anahtarın kabul edilmedi', 'GM turn failed on port 127.0.0.1:8787', '401 invalid key']) {
    expect(text, told).toContain(told);
  }
  const { folder, name } = writeReport(host);
  expect(readdirSync(folder)).toEqual([name]);
});

it('leaves ordinary words alone', () => {
  const text = 'GM turn finished in 4.2 s, 1.0.14-alpha, 10:42:11, step 1.2.3, code: 404';
  expect(withoutSecrets(text)).toBe(text);
});

it('shows why the Game Master is silent until it answers', () => {
  const host = new Host(root);
  host.heardOfGm({ kind: 'limit', detail: '429' });
  expect(host.state().problem).toMatchObject({ title: '{name} oyunda yanıt veremedi', values: { name: 'Claude' }, detail: '429' });
  host.heardOfGm(null);
  expect(host.state().problem).toBeNull();
  // Another problem stays.
  host.heardOfGm({ kind: 'limit', detail: '429' });
  host.fail(new Error('x'));
  host.heardOfGm(null);
  expect(host.state().problem).not.toBeNull();
});
