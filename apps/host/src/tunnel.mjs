import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, chmodSync, existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { Problem } from './problem.mjs';
import { becomesReachable, newNames, whatIsWrong } from './reach.mjs';

const RELEASE = 'https://api.github.com/repos/cloudflare/cloudflared/releases/latest';
const ADDRESS = /https:\/\/[a-z0-9]+(?:-[a-z0-9]+)+\.trycloudflare\.com/;
/** How long Cloudflare may take to give an address, and then to connect it. */
const ADDRESS_MS = 45_000;
const CONNECT_MS = 25_000;
/** After it once worked, how often to see whether it still does. */
const WATCH_MS = 30_000;
/** cloudflared's own choice (QUIC, over UDP), then plain HTTPS for networks that let no such traffic out. */
const WAYS = [[], ['--protocol', 'http2']];
/** Cloudflare has forgotten the address, as after a long sleep of this computer; cloudflared would keep trying for ever. */
const FORGOTTEN = /Tunnel not found/i;

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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
  /** The options are for tests: another program in cloudflared's place, another way to find names, shorter waits. */
  constructor(project, onLost, { launch, names = () => newNames('trycloudflare.com'), wrongAt = whatIsWrong, addressMs = ADDRESS_MS, connectMs = CONNECT_MS, everyMs, giveUpMs, slowMs, watchMs = WATCH_MS } = {}) {
    this.program = project.path('data/araclar', process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared');
    this.settings = project.path('data/araclar/tunel.yml');
    this.log = project.path('data/gunluk/tunel.log');
    this.launch = launch ?? ((args) => spawn(this.program, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }));
    this.names = names;
    this.wrongAt = wrongAt;
    this.times = { addressMs, connectMs, everyMs, giveUpMs, slowMs, watchMs };
    this.onLost = onLost;
    this.child = undefined;
    this.url = undefined;
  }

  /** Keeps what happened, because a link that fails for friends shows nothing on this computer. */
  note(text) {
    try {
      appendFileSync(this.log, `${new Date().toISOString()} ${text.trimEnd()}\n`);
    } catch {
      // The log is a help, not a need.
    }
  }

  hasProgram() {
    return existsSync(this.program);
  }

  newLog() {
    mkdirSync(dirname(this.log), { recursive: true });
    writeFileSync(this.log, '');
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
    this.newLog();
    let failure;
    for (const way of WAYS) {
      try {
        return await this.connect(['tunnel', '--config', this.settings, '--no-autoupdate', ...way, '--url', `http://127.0.0.1:${port}`]);
      } catch (error) {
        failure = error;
        this.note(`failed: ${error.reason}`);
        // Without an address, Cloudflare itself could not be asked for one; another protocol does not change that.
        if (error.reason !== 'not connected') break;
      }
    }
    const help = /\b429\b|Too Many Requests/i.test(failure.output)
      ? 'Cloudflare kısa sürede çok fazla link istendiği için bir süre yenisini vermiyor. Birkaç dakika bekleyip yeniden dene.'
      : failure.reason === 'not connected'
        ? 'Ağın Cloudflare’e bağlanmaya izin vermiyor. VPN ya da güvenlik duvarı açıksa kapat veya başka bir ağ dene.'
        : 'İnternet bağlantını kontrol edip birazdan yeniden dene. Cloudflare art arda çok denemeyi bir süre geri çevirebilir.';
    throw new Problem('Davet bağlantısı açılamadı', help, `${failure.reason}\n${failure.output}`);
  }

  /**
   * One try: resolves once the program has printed its address and that it is
   * `ready`. Rejects with `reason` and the program's `output`.
   */
  async connect(args, { address = ADDRESS, ready = 'Registered tunnel connection', heard = () => {} } = {}) {
    const child = this.launch(args);
    this.child = child;
    let output = '';
    let url;
    const { addressMs, connectMs } = this.times;
    try {
      await new Promise((resolve, reject) => {
        const fail = (reason) => {
          clearTimeout(timer);
          reject(Object.assign(new Error(reason), { reason, output }));
        };
        let timer = setTimeout(() => fail('no address'), addressMs);
        const listen = (text) => {
          this.note(text);
          output = (output + text).slice(-20_000);
          heard(output);
          if (!url) {
            url = address.exec(output)?.[0];
            if (url) {
              clearTimeout(timer);
              timer = setTimeout(() => fail('not connected'), connectMs);
            }
          }
          if (url && output.includes(ready)) {
            clearTimeout(timer);
            resolve();
          }
          if (this.url && this.child === child && FORGOTTEN.test(text)) child.kill();
        };
        child.stdout.setEncoding('utf8').on('data', listen);
        child.stderr.setEncoding('utf8').on('data', listen);
        child.once('error', (error) => fail(error.message));
        // 'close' comes after the last of the output, 'exit' may not.
        child.once('close', () => fail(url ? 'not connected' : 'ended'));
      });
    } catch (error) {
      if (this.child === child) this.child = undefined;
      child.kill();
      throw error;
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

  /**
   * Follows whether the address works from the outside, for as long as the
   * tunnel is open, and tells each change. The first answer can take half an
   * hour; `slow` is called when it is not one of the quick ones.
   */
  async watch(changed, slow) {
    const url = this.url;
    const wanted = () => this.url === url;
    const { everyMs, giveUpMs, slowMs, watchMs } = this.times;
    const note = (text) => this.note(`check: ${text}`);
    const find = await this.names();
    /** Where the name led when it worked. It stays there, so DNS needs no second question. */
    let known;
    const remember = async (host) => (known ??= await find(host));
    let before;
    while (wanted()) {
      const works = await becomesReachable(url, { find: remember, wrongAt: this.wrongAt, wanted, note, slow, everyMs, slowMs, giveUpMs: before ? watchMs : giveUpMs });
      if (!wanted()) return;
      if (works !== before) {
        note(works ? 'the link works' : 'the link does not work');
        changed(works);
      }
      before = works;
      if (works) await pause(watchMs);
    }
  }

  stop() {
    const child = this.child;
    this.child = undefined;
    this.url = undefined;
    child?.kill();
  }
}
