import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { open } from './desktop.mjs';
import { Problem } from './problem.mjs';
import { lastingNames } from './reach.mjs';
import { run } from './run.mjs';
import { Tunnel } from './tunnel.mjs';

const DOWNLOAD = 'https://tailscale.com/download';
const ADDRESS = /https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+\.ts\.net/;
/** Where the host allows Funnel for the account, once; Tailscale prints it and waits. */
const CONSENT = /https:\/\/login\.tailscale\.com\/\S+/;
/** Long enough to read that page and agree. */
const ADDRESS_MS = 5 * 60_000;

function findProgram() {
  const installed = process.platform === 'win32' ? join(process.env.ProgramFiles ?? 'C:/Program Files', 'Tailscale/tailscale.exe') : '/usr/bin/tailscale';
  return existsSync(installed) ? installed : undefined;
}

/**
 * Tailscale Funnel: a public address for the game server that stays the same,
 * for hosts with a (free) Tailscale account. Friends need neither. It runs in
 * the foreground, so the address closes together with this program.
 */
export class Funnel extends Tunnel {
  /** `onConsent` gets the page where the host has to agree. The other options are for tests. */
  constructor(project, onLost, { onConsent = () => {}, program = findProgram, status, download = () => open(DOWNLOAD), ...options } = {}) {
    super(project, onLost, { names: () => lastingNames('ts.net'), addressMs: ADDRESS_MS, ...options });
    this.find = program;
    this.onConsent = onConsent;
    this.download = download;
    this.status = status ?? (async () => JSON.parse((await run(this.program, ['status', '--json', '--peers=false'], { timeoutMs: 15_000 })).stdout));
  }

  /** Whether Tailscale is here and signed in; a Problem says what the host has to do. */
  async check() {
    this.program = this.find();
    if (!this.program) {
      this.download();
      throw new Problem('Önce Tailscale’i kur', 'İndirme sayfası açıldı. Kur, ücretsiz hesabınla giriş yap, sonra bu düğmeye yeniden bas.');
    }
    const state = await this.status().then((status) => status.BackendState, (error) => String(error.message));
    if (state !== 'Running') throw new Problem('Tailscale’e giriş yap', 'Saatin yanındaki Tailscale simgesinden giriş yapıp bağlan, sonra yeniden dene.', state);
  }

  async start(port) {
    this.stop();
    await this.check();
    this.newLog();
    let asked = false;
    const heard = (output) => {
      // Only a whole line: the address may still be arriving.
      const page = CONSENT.exec(output.slice(0, output.lastIndexOf('\n') + 1))?.[0];
      if (!page || asked) return;
      asked = true;
      this.onConsent(page);
    };
    try {
      return await this.connect(['funnel', `http://127.0.0.1:${port}`], { address: ADDRESS, ready: 'Available on the internet', heard });
    } catch (error) {
      this.note(`failed: ${error.reason}`);
      throw new Problem('Tailscale linki açılamadı', 'Açılan sayfada Funnel’a izin verdiysen yeniden dene. Olmazsa hesapsız linke dönebilirsin.', `${error.reason}\n${error.output}`);
    }
  }
}
