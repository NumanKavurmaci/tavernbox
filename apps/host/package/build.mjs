/**
 * Makes what players download: an installer and a ZIP for 64-bit Windows, with
 * Node.js and every part of the game inside, so nothing is installed or
 * downloaded on the first start.
 *
 *   pnpm install && pnpm build && node apps/host/package/build.mjs
 *
 * It needs NSIS for the installer (Linux: apt install nsis; Windows: nsis.sourceforge.io),
 * works on Linux and Windows, and writes to data/package (or to the folder given
 * as the first argument). Tavernbox.exe is taken as it is: when Tavernbox.cs
 * has changed, build it first.
 *
 * The Claude Agent SDK is left out: Claude Code in it is Anthropic's own program,
 * and signing in with a subscription is not allowed in a program made for others
 * (https://code.claude.com/docs/en/legal-and-compliance). `offered()` in ../src/gm.mjs
 * hides that choice in the package.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The newest release of the line the game was tested with. */
const NODE = '22.24.0';
const NODE_FOLDER = `node-v${NODE}-win-x64`;
const LEFT_OUT = ['@anthropic-ai/claude-agent-sdk', '@anthropic-ai/claude-agent-sdk-win32-x64'];
/** Folders of a library that only its authors use; some hold file names that NSIS cannot read. */
const NOT_USED = new Set(['test', 'tests', 'docs', 'examples', 'benchmarks', '.github']);
const PACKAGES = ['rules-engine', 'scenarios', 'shared', 'srd-data'];

const root = fileURLToPath(new URL('../../../', import.meta.url));
const here = fileURLToPath(new URL('.', import.meta.url));
const out = resolve(process.argv[2] ?? join(root, 'data/package'));
const work = join(out, 'work');
const game = join(work, 'Tavernbox');
const windows = process.platform === 'win32';

const { version, packageManager } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const run = (file, args, cwd = root) => execFileSync(file, args, { cwd, stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, CI: 'true' } });
const isTest = (path) => /\.test\.\w+$/.test(path) || basename(path) === 'testing' || basename(path) === 'test-client.ts';
const copy = (from, to = from) => cpSync(join(root, from), join(game, to), { recursive: true, filter: (path) => basename(path) !== 'node_modules' && !isTest(path) });

function* files(folder) {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) yield* files(path);
    else yield path;
  }
}

async function download(url) {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
  return Buffer.from(await answer.arrayBuffer());
}

/** node.exe and its licence, checked against the list Node.js publishes. */
async function addNode() {
  const name = `${NODE_FOLDER}.zip`;
  const from = `https://nodejs.org/dist/v${NODE}`;
  const wanted = new RegExp(`^([0-9a-f]{64})  ${name.replaceAll('.', '\\.')}$`, 'm').exec((await download(`${from}/SHASUMS256.txt`)).toString())?.[1];
  const bytes = await download(`${from}/${name}`);
  if (!wanted || createHash('sha256').update(bytes).digest('hex') !== wanted) throw new Error(`${name}: wrong digest`);
  const zip = join(work, name);
  writeFileSync(zip, bytes);
  const wantedFiles = ['node.exe', 'LICENSE'].map((file) => `${NODE_FOLDER}/${file}`);
  if (windows) run('tar.exe', ['-xf', zip, '-C', work, ...wantedFiles]);
  else run('unzip', ['-q', '-o', zip, ...wantedFiles, '-d', work]);
  mkdirSync(join(game, 'runtime'));
  for (const file of ['node.exe', 'LICENSE']) renameSync(join(work, NODE_FOLDER, file), join(game, 'runtime', file));
}

/**
 * The libraries the server uses, in the versions of the lockfile, as plain
 * folders: pnpm's usual links hold the full path and would break elsewhere.
 */
function addLibraries() {
  const place = join(work, 'install');
  cpSync(join(root, 'pnpm-lock.yaml'), join(place, 'pnpm-lock.yaml'));
  for (const folder of ['.', 'apps/server', 'apps/web', ...PACKAGES.map((name) => `packages/${name}`)]) cpSync(join(root, folder, 'package.json'), join(place, folder, 'package.json'));
  writeFileSync(join(place, 'pnpm-workspace.yaml'), `${readFileSync(join(root, 'pnpm-workspace.yaml'), 'utf8')}\nnodeLinker: hoisted\nsupportedArchitectures:\n  os: [win32]\n  cpu: [x64]\n`);
  const pnpm = ['--yes', packageManager, 'install', '--frozen-lockfile', '--ignore-scripts'];
  if (windows) run(process.execPath, [join(dirname(process.execPath), 'node_modules/npm/bin/npx-cli.js'), ...pnpm], place);
  else run('npx', pnpm, place);

  // Everything was installed, the tools for development too; only what the server reaches goes along.
  const from = join(place, 'node_modules');
  const to = join(game, 'node_modules');
  const manifest = (folder) => JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
  const taken = new Set();
  /** Follows Node's own search: beside the one that asks, then in the folders above it. */
  const find = (name, asker) => {
    for (let folder = asker; folder.startsWith(place); folder = dirname(folder)) {
      const path = join(folder, 'node_modules', name);
      if (existsSync(path)) return path;
    }
    return undefined;
  };
  const take = (name, asker, optional) => {
    if (LEFT_OUT.includes(name)) return;
    const path = find(name, asker);
    if (!path) {
      if (!optional) throw new Error(`${name} is missing (needed by ${asker})`);
      return;
    }
    if (taken.has(path)) return;
    taken.add(path);
    cpSync(path, join(to, path.slice(from.length + 1)), { recursive: true, filter: (file) => basename(file) !== 'node_modules' && !/\.(map|d\.[cm]?ts)$/.test(file) && !NOT_USED.has(relative(path, file)) });
    needs(manifest(path), path);
  };
  const needs = ({ dependencies = {}, optionalDependencies = {}, peerDependencies = {} }, folder) => {
    for (const [name, range] of Object.entries(dependencies)) if (!range.startsWith('workspace:')) take(name, folder, name in optionalDependencies);
    for (const name of [...Object.keys(optionalDependencies), ...Object.keys(peerDependencies)]) take(name, folder, true);
  };
  for (const folder of ['apps/server', ...PACKAGES.map((name) => `packages/${name}`)]) needs(manifest(join(place, folder)), join(place, folder));
  take('tsx', place, false);

  // Built for every system; this package is for one.
  const sqlite = join(to, 'better-sqlite3');
  for (const file of readdirSync(join(sqlite, 'prebuilds'))) if (file !== 'win32-x64.node') rmSync(join(sqlite, 'prebuilds', file));
  for (const folder of ['deps', 'src']) rmSync(join(sqlite, folder), { recursive: true, force: true });
}

function addGame() {
  for (const path of ['apps/server/src', 'apps/server/package.json', 'apps/server/tsconfig.json', 'apps/web/dist', 'apps/host/src', 'apps/host/page', 'package.json', 'tsconfig.base.json', '.env.example', 'LICENSE', 'Tavernbox.exe']) copy(path);
  for (const path of ['apps/server/src/qa', 'apps/server/src/scripts/gm-qa.ts', 'apps/server/src/scripts/save-sample.ts']) rmSync(join(game, path), { recursive: true, force: true });
  // The game's own packages, where links would lead to them.
  for (const name of PACKAGES) copy(`packages/${name}`, `node_modules/@dnd/${name}`);
  copy('apps/web/NOTICE.md', 'licenses/pictures-and-icons.md');
  copy('docs/tr/arayuz-kaynaklari.md', 'licenses/tr/pictures-and-icons.md');
  copy('apps/web/src/battle/NOTICE.md', 'licenses/battle-map.md');
  copy('apps/web/src/assets/creatures/CREDITS.md', 'licenses/creature-pictures.md');
  copy('apps/web/src/assets/creatures/GPL-2.0.txt', 'licenses/GPL-2.0.txt');
  copy('packages/srd-data/NOTICE.md', 'licenses/rules-data.md');
  copy('docs/tr/kural-verisi-kaynagi.md', 'licenses/tr/rules-data.md');
  copy('packages/srd-data/LICENSE-5e-srd-api.md', 'licenses/LICENSE-5e-srd-api.md');
  for (const name of ['README.txt', 'tr/OKU.txt']) copy(`apps/host/package/${name}`, name);
  writeFileSync(join(game, 'package-info.json'), `${JSON.stringify({ version, node: NODE, platform: 'win32-x64' }, null, 2)}\n`);
}

function zip(name) {
  const file = join(out, name);
  rmSync(file, { force: true });
  if (windows) run('tar.exe', ['-a', '-cf', file, '-C', work, 'Tavernbox']);
  else run('zip', ['-q', '-r', '-9', file, 'Tavernbox'], work);
  return file;
}

function installer(name) {
  const file = join(out, name);
  const makensis = windows ? join(process.env['ProgramFiles(x86)'] ?? '', 'NSIS/makensis.exe') : 'makensis';
  const kilobytes = Math.round([...files(game)].reduce((sum, path) => sum + statSync(path).size, 0) / 1024);
  // The numbers Windows wants: four, without words.
  const numbers = `${/^\d+\.\d+\.\d+/.exec(version)[0]}.0`;
  const defines = { VERSION: version, NUMBERS: numbers, SIZE_KB: kilobytes, GAME: game, ICON: join(root, 'apps/host/page/tavernbox.ico'), OUT: file };
  run(makensis, ['-V2', '-INPUTCHARSET', 'UTF8', ...Object.entries(defines).map(([key, value]) => `-D${key}=${value}`), join(here, 'installer.nsi')]);
  return file;
}

if (!existsSync(join(root, 'apps/web/dist/index.html'))) throw new Error('apps/web/dist is missing: run pnpm build first');
rmSync(work, { recursive: true, force: true });
mkdirSync(game, { recursive: true });
addGame();
addLibraries();
await addNode();
const made = [installer(`Tavernbox-Setup-${version}.exe`), zip(`Tavernbox-${version}-windows-x64.zip`)];
rmSync(work, { recursive: true, force: true });
const sums = made.map((file) => `${createHash('sha256').update(readFileSync(file)).digest('hex')}  ${basename(file)}`).join('\n');
writeFileSync(join(out, 'SHA256SUMS.txt'), `${sums}\n`);
for (const file of made) console.log(`${basename(file)}  ${(statSync(file).size / 1024 / 1024).toFixed(1)} MB`);
console.log(sums);
