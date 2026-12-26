import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { renameOldData } from './old-names.mjs';
import { Saves } from './saves.mjs';

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'names-'));
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

const write = (path: string, text = path) => {
  mkdirSync(join(folder, 'data', path, '..'), { recursive: true });
  writeFileSync(join(folder, 'data', path), text);
};
const read = (path: string) => readFileSync(join(folder, 'data', path), 'utf8');

it('gives the files of an older version their new names, and the panel lists its backups', () => {
  write('yedekler/masa-20261223-170328-otomatik.db');
  write('yedekler/masa-20261224-170328-degisiklik-oncesi-2.db');
  write('gunluk/tunel.log');
  write('araclar/cloudflared.exe');
  write('masa-anahtari.txt', 'key');
  write('dnd.db');
  renameOldData(join(folder, 'data'));
  expect(readdirSync(join(folder, 'data')).sort()).toEqual(['backups', 'dnd.db', 'logs', 'table-key.txt', 'tools']);
  expect(read('table-key.txt')).toBe('key');
  expect(existsSync(join(folder, 'data/logs/tunnel.log'))).toBe(true);
  const project = { path: (...parts: string[]) => join(folder, ...parts) };
  expect(new Saves(project, {}).list().map(({ name, kind }) => [name, kind])).toEqual([
    ['table-20261224-170328-before-change-2.db', 'before-change'],
    ['table-20261223-170328-automatic.db', 'automatic'],
  ]);
});

it('overwrites nothing and does no harm twice, or with nothing there', () => {
  renameOldData(join(folder, 'data'));
  write('masa-anahtari.txt', 'old');
  write('table-key.txt', 'new');
  write('gunluk/masa.log', 'old');
  write('logs/table.log', 'new');
  for (let start = 0; start < 2; start += 1) renameOldData(join(folder, 'data'));
  expect([read('table-key.txt'), read('logs/table.log'), read('gunluk/masa.log')]).toEqual(['new', 'new', 'old']);
});

it('never stops the start: a folder that cannot be renamed is left, and the others still are', () => {
  // A file where a folder is expected fails the same way on every system as a folder held by another program does on Windows.
  write('araclar/cloudflared.exe');
  write('tools', 'in the way');
  write('gunluk', 'not a folder');
  write('yedekler/masa-20261223-170328-elle.db');
  expect(() => renameOldData(join(folder, 'data'))).not.toThrow();
  expect(read('araclar/cloudflared.exe')).toBe('araclar/cloudflared.exe');
  expect(read('backups/table-20261223-170328-manual.db')).toBe('yedekler/masa-20261223-170328-elle.db');
});
