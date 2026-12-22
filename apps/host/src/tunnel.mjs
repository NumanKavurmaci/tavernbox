import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { Problem } from './problem.mjs';
import { becomesReachable, newNames } from './reach.mjs';

const RELEASE = 'https://api.github.com/repos/cloudflare/cloudflared/releases/latest';
const ADDRESS = /https:\/\/[a-z0-9]+(?:-[a-z0-9]+)+\.trycloudflare\.com/;
const START_MS = 60_000;

/** The file Cloudflare publishes for this computer. Windows on ARM runs the x64 one. */
export function assetName(platform = process.platform, arch = process.arch) {
  if (platform === 'win32') return arch === 'ia32' ? 'cloudflared-windows-386.exe' : 'cloudflared-windows-amd64.exe';
  if (platform === 'linux') return arch === 'arm64' ? 'cloudflared-linux-arm64' : 'cloudflared-linux-amd64';
  return undefined;
}

/**
 * A Cloudflare quick tunnel: a public address for the game server on this
 * computer, without an account and without opening a port on the router. The
 * address is new every time.
 */
export class Tunnel {
  constructor(project, onLost) {
    this.program = project.path('data/araclar', process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared');
    this.settings = project.path('data/araclar/tunel.yml');
    this.onLost = onLost;
    this.child = undefined;
    this.url = undefined;
  }

  hasProgram() {
    return existsSync(this.program);
  }

  /** Downloads the program and keeps it only when it is the file GitHub says it is. */
  async download() {
    const help = 'İnternet bağlantını kontrol edip yeniden dene.';
    try {
      const wanted = assetName();
      if (!wanted) throw new Problem('Davet bağlantısı bu işletim sisteminde kurulamıyor', 'Şimdilik Windows ve Linux destekleniyor.');
      const release = await fetch(RELEASE, { signal: AbortSignal.timeout(30_000) });
      if (!release.ok) throw new Error(`GitHub: ${release.status}`);
      const asset = (await release.json()).assets.find(({ name }) => name === wanted);
      const digest = /^sha256:([0-9a-f]{64})$/.exec(asset?.digest ?? '')?.[1];
      if (!digest) throw new Error(`${wanted}: no digest`);
      const answer = await fetch(asset.browser_download_url, { signal: AbortSignal.timeout(5 * 60_000) });
      if (!answer.ok) throw new Error(`${wanted}: ${answer.status}`);
      const bytes = Buffer.from(await answer.arrayBuffer());
      if (createHash('sha256').update(bytes).digest('hex') !== digest) throw new Error(`${wanted}: wrong digest`);
      mkdirSync(dirname(this.program), { recursive: true });
      const draft = `${this.program}.yeni`;
      writeFileSync(draft, bytes);
      chmodSync(draft, 0o755);
      renameSync(draft, this.program);
    } catch (error) {
      if (error instanceof Problem) throw error;
      throw new Problem('Davet aracı indirilemedi', help, error.cause ? `${error.message}: ${error.cause}` : error.message);
    }
  }

  /** Opens the tunnel and resolves with its address once Cloudflare has connected it. */
  async start(port) {
    this.stop();
    // An own, empty settings file: one the host has for another tunnel would get in the way.
    mkdirSync(dirname(this.settings), { recursive: true });
    writeFileSync(this.settings, '{}\n');
    const child = spawn(this.program, ['tunnel', '--config', this.settings, '--no-autoupdate', '--url', `http://127.0.0.1:${port}`], {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    this.child = child;
    let output = '';
    let url;
    try {
      url = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('timeout')), START_MS);
        const listen = (text) => {
          output = (output + text).slice(-20_000);
          const found = ADDRESS.exec(output)?.[0];
          if (found) url = found;
          if (url && output.includes('Registered tunnel connection')) {
            clearTimeout(timer);
            resolve(url);
          }
        };
        child.stdout.setEncoding('utf8').on('data', listen);
        child.stderr.setEncoding('utf8').on('data', listen);
        child.once('error', reject);
        child.once('exit', () => {
          clearTimeout(timer);
          reject(new Error('exit'));
        });
      });
    } catch (error) {
      this.stop();
      throw new Problem('Davet bağlantısı açılamadı', 'İnternet bağlantını kontrol edip birazdan yeniden dene. Cloudflare art arda çok denemeyi bir süre geri çevirebilir.', `${error.message}\n${output}`);
    }
    this.url = url;
    child.once('exit', () => {
      if (this.child !== child) return;
      this.child = undefined;
      this.url = undefined;
      this.onLost();
    });
    return url;
  }

  /** Whether the address comes to work from the outside. */
  async answers() {
    const url = this.url;
    const find = await newNames('trycloudflare.com');
    return becomesReachable(url, { find, wanted: () => this.url === url });
  }

  stop() {
    const child = this.child;
    this.child = undefined;
    this.url = undefined;
    child?.kill();
  }
}
