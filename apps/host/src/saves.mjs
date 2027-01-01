import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Problem } from './problem.mjs';
import { run } from './run.mjs';

const NAME = /^table-(\d{8}-\d{6})-(automatic|manual|before-change|before-update|uploaded)(?:-\d+)?\.db$/;
/** Automatic copies kept; those made by hand, before a change or before an update (apps/server/src/update-backup.ts) stay until the host deletes them. */
const AUTOMATIC_KEPT = 20;

/** What the host is told about saved games that a newer version of the game wrote. */
export const TOO_NEW = ['Bu kayıtlar oyunun daha yeni bir sürümüyle oynanmış', 'Kayıtlarına dokunulmadı. Tavernbox’ı güncelle ve yeniden dene.'];

const stamp = (date = new Date()) => {
  const two = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}${two(date.getMonth() + 1)}${two(date.getDate())}-${two(date.getHours())}${two(date.getMinutes())}${two(date.getSeconds())}`;
};

export const isCloud = (target) => /^postgres(ql)?:\/\//.test(target);

/** The saved games: where they are, their backups, and moving them. */
export class Saves {
  constructor(project, env) {
    this.project = project;
    this.env = env;
    this.folder = project.path('data/backups');
  }

  localFile() {
    const { DATABASE_PATH } = this.env.values();
    // The server runs in apps/server, so a relative path starts there.
    return DATABASE_PATH ? resolve(this.project.path('apps/server'), DATABASE_PATH) : this.project.path('data/dnd.db');
  }

  /** The database the server uses now, chosen the way its config.ts chooses. */
  target() {
    return this.env.values().DATABASE_URL || this.localFile();
  }

  async tool(command, { from = this.target(), to, argument } = {}) {
    const result = await run(process.execPath, ['--import', 'tsx', 'src/scripts/host-tools.ts', command, ...(argument === undefined ? [] : [argument])], {
      cwd: this.project.path('apps/server'),
      env: { HOST_DB: from, HOST_DB_TO: to ?? '' },
      timeoutMs: 10 * 60 * 1000,
    });
    if (result.code !== 0) throw new Error(result.stderr || `host-tools ${command} failed`);
    return JSON.parse(result.stdout.trim().split('\n').at(-1));
  }

  info(from = this.target()) {
    return this.tool('info', { from });
  }

  list() {
    if (!existsSync(this.folder)) return [];
    return readdirSync(this.folder)
      .flatMap((name) => {
        const match = NAME.exec(name);
        if (!match) return [];
        const [, at, kind] = match;
        const time = `${at.slice(0, 4)}-${at.slice(4, 6)}-${at.slice(6, 8)}T${at.slice(9, 11)}:${at.slice(11, 13)}:${at.slice(13, 15)}`;
        return [{ name, kind, at: time, size: statSync(join(this.folder, name)).size }];
      })
      .sort((a, b) => b.at.localeCompare(a.at) || b.name.localeCompare(a.name));
  }

  newFile(kind) {
    mkdirSync(this.folder, { recursive: true });
    const base = `table-${stamp()}-${kind}`;
    let name = `${base}.db`;
    for (let count = 2; existsSync(join(this.folder, name)); count += 1) name = `${base}-${count}.db`;
    return join(this.folder, name);
  }

  file(name) {
    const path = join(this.folder, name);
    if (!NAME.test(name) || !existsSync(path)) throw new Problem('Bu yedek bulunamadı', 'Klasörden silinmiş olabilir.');
    return path;
  }

  /** Copies the saved games into a new backup. Nothing to copy yet is not a problem. */
  async backup(kind, from = this.target()) {
    if (!isCloud(from) && !existsSync(from)) return false;
    const file = this.newFile(kind);
    try {
      await this.tool('backup', { from, to: file });
    } catch (error) {
      rmSync(file, { force: true });
      throw new Problem('Yedek alınamadı', 'Diskte yer olduğundan ve kayıtlara ulaşılabildiğinden emin ol.', error.message);
    }
    if (kind === 'automatic') {
      for (const old of this.list().filter((entry) => entry.kind === 'automatic').slice(AUTOMATIC_KEPT)) rmSync(this.file(old.name));
    }
    return true;
  }

  /** Throws when the file is no saved game, or one that only a newer version of the game can read. */
  async check(file, help) {
    const { tooNew } = await this.info(file).catch((error) => {
      throw new Problem('Bu dosya bir oyun kaydı değil', help, error.message);
    });
    if (tooNew) throw new Problem(...TOO_NEW);
  }

  /** Puts a backup in place of the saved games. The table must be closed. What was there is backed up first. */
  async restore(name) {
    const file = this.file(name);
    await this.check(file, 'Başka bir yedek seç. Kayıtlarına dokunulmadı.');
    await this.backup('before-change');
    const target = this.target();
    if (isCloud(target)) return this.tool('copy', { from: file, to: target });
    this.replaceLocal(file);
  }

  /** The `-wal` and `-shm` files belong to the old database; left behind they would spoil the new one. */
  replaceLocal(file) {
    const target = this.localFile();
    const draft = `${target}.new`;
    mkdirSync(resolve(target, '..'), { recursive: true });
    copyFileSync(file, draft);
    for (const suffix of ['-wal', '-shm']) rmSync(target + suffix, { force: true });
    renameSync(draft, target);
  }

  /** Copies the saved games from this computer to a hosted database, replacing what is there. */
  async moveToCloud(url) {
    await this.backup('before-change');
    if ((await this.info(url)).parties.length > 0) await this.backup('before-change', url);
    if (existsSync(this.localFile())) await this.tool('copy', { from: this.localFile(), to: url });
  }

  /** Brings the saved games back to this computer. */
  async moveHome() {
    const local = this.localFile();
    await this.backup('before-change', local);
    const file = this.newFile('before-change');
    await this.tool('backup', { to: file });
    this.replaceLocal(file);
  }

  async newPassword(username) {
    const { password } = await this.tool('password', { argument: username });
    if (!password) throw new Problem('Bu adda bir oyuncu yok');
    return password;
  }
}
