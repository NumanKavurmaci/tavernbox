import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Problem } from './problem.mjs';
import { npxScript, run } from './run.mjs';

const SKIPPED = new Set(['node_modules', 'dist', '.scene-candidates']);

/** When the newest file under a folder was changed. Tests do not count: they are not part of the game. */
function newestChange(path) {
  if (!existsSync(path)) return 0;
  const entry = statSync(path);
  if (!entry.isDirectory()) return /\.test\.\w+$/.test(path) ? 0 : entry.mtimeMs;
  return Math.max(0, ...readdirSync(path).filter((name) => !SKIPPED.has(name)).map((name) => newestChange(join(path, name))));
}

const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : undefined);

/** What has to be true of the project folder before the server can start. */
export class Project {
  constructor(root) {
    this.root = root;
  }

  path(...parts) {
    return join(this.root, ...parts);
  }

  /**
   * Whether this is the copy players download (apps/host/package). Everything the
   * game needs is already in it, and it was built where the package was made.
   */
  isPackage() {
    return existsSync(this.path('package-info.json'));
  }

  /** pnpm keeps a copy of the lockfile it installed; the same text means nothing is missing. */
  isInstalled() {
    if (this.isPackage()) return true;
    const installed = read(this.path('node_modules/.pnpm/lock.yaml'));
    return installed !== undefined && installed === read(this.path('pnpm-lock.yaml'));
  }

  isBuilt() {
    if (this.isPackage()) return true;
    const page = this.path('apps/web/dist/index.html');
    if (!existsSync(page)) return false;
    const sources = ['apps/web/src', 'apps/web/public', 'apps/web/index.html', 'apps/web/package.json', 'apps/web/vite.config.ts', 'packages'];
    return statSync(page).mtimeMs >= Math.max(...sources.map((path) => newestChange(this.path(path))));
  }

  async install() {
    const npx = npxScript();
    if (!npx) throw new Problem('Node.js kurulumu eksik görünüyor', 'nodejs.org adresinden Node.js LTS sürümünü yeniden kur ve kutuyu tekrar aç.');
    const { packageManager } = JSON.parse(readFileSync(this.path('package.json'), 'utf8'));
    // CI: never stop to ask a question nobody can see.
    const result = await run(process.execPath, [npx, '--yes', packageManager, 'install', '--frozen-lockfile'], { cwd: this.root, env: { CI: 'true' } });
    if (result.code !== 0) {
      throw new Problem('Oyunun parçaları indirilemedi', 'İnternet bağlantını kontrol edip yeniden dene. Oyun başka bir pencerede açıksa önce onu kapat.', result.stdout + result.stderr);
    }
  }

  async build() {
    const result = await run(process.execPath, ['node_modules/vite/bin/vite.js', 'build'], { cwd: this.path('apps/web') });
    if (result.code !== 0) throw new Problem('Oyun ekranları hazırlanamadı', 'Yeniden dene. Sürerse aşağıdaki ayrıntıyı oyunu kuran kişiye gönder.', result.stdout + result.stderr);
  }

  /** The Claude program the Game Master uses. It comes with the game's own parts. */
  claude() {
    const store = this.path('node_modules/.pnpm');
    if (!existsSync(store)) return undefined;
    const arch = `${process.platform}-${process.arch}`;
    const name = process.platform === 'win32' ? 'claude.exe' : 'claude';
    return readdirSync(store)
      .filter((folder) => folder.startsWith(`@anthropic-ai+claude-agent-sdk-${arch}@`))
      .map((folder) => join(store, folder, 'node_modules/@anthropic-ai', `claude-agent-sdk-${arch}`, name))
      .find((path) => existsSync(path));
  }
}
