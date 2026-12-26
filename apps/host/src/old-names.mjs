import { existsSync, mkdirSync, readdirSync, renameSync, rmdirSync } from 'node:fs';
import { join } from 'node:path';

/** What the data folder held until 1.0.10, under Turkish names, and what each is called now. */
const FOLDERS = { araclar: 'tools', gunluk: 'logs', yedekler: 'backups' };
const FILES = { 'tunel.yml': 'tunnel.yml', 'tunel.log': 'tunnel.log', 'masa.log': 'table.log', 'masa-anahtari.txt': 'table-key.txt' };
const KINDS = { otomatik: 'automatic', elle: 'manual', 'degisiklik-oncesi': 'before-change', yuklenen: 'uploaded' };

const newName = (name) => FILES[name] ?? name.replace(/^masa-(\d{8}-\d{6})-(otomatik|elle|degisiklik-oncesi|yuklenen)(?=[-.])/, (_all, at, kind) => `table-${at}-${KINDS[kind]}`);

/**
 * Gives the files of an older version their new names, so its backups, its
 * tunnel program and the key to its address are found. Nothing is overwritten,
 * and a file that is in use waits for the next start.
 */
export function renameOldData(data) {
  // In use, or another start got there first: what is left waits for the next one. The game starts either way.
  const attempt = (step) => {
    try {
      step();
    } catch (error) {
      console.error(`Old name kept: ${error.message}`);
    }
  };
  const move = (from, to) => attempt(() => existsSync(from) && !existsSync(to) && renameSync(from, to));
  move(join(data, 'masa-anahtari.txt'), join(data, newName('masa-anahtari.txt')));
  for (const [old, now] of Object.entries(FOLDERS)) {
    attempt(() => {
      const from = join(data, old);
      if (!existsSync(from)) return;
      const to = join(data, now);
      mkdirSync(to, { recursive: true });
      for (const name of readdirSync(from)) move(join(from, name), join(to, newName(name)));
      if (readdirSync(from).length === 0) rmdirSync(from);
    });
  }
}
