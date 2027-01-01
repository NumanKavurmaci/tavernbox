import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { newLog } from './logs.mjs';
import { Problem } from './problem.mjs';
import { TOO_NEW } from './saves.mjs';

const START_MS = 60_000;
/** Long enough to store the game, also in the cloud over a slow connection. */
const STOP_MS = 30_000;

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const healthy = async (port) => (await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(2000) }).catch(() => undefined))?.ok === true;

/** The game server as a program of its own, started and stopped by the panel. */
export class GameServer {
  /** `onGm` hears how the Game Master's last turn went: what kept it from answering, or null when it answered. */
  constructor(project, onLost, onGm = () => {}) {
    this.project = project;
    this.onLost = onLost;
    this.onGm = onGm;
    this.child = undefined;
  }

  get isRunning() {
    return this.child !== undefined;
  }

  async start(port) {
    if (this.child) return;
    if (await healthy(port)) {
      throw new Problem('Masa zaten başka bir yerde açık', 'Oyun sunucusu bu panelin dışında başlatılmış. O pencereyi kapat ve yeniden dene.');
    }
    const log = createWriteStream(newLog(this.project.path('data/logs/table.log')), { flags: 'a' });
    const child = spawn(process.execPath, ['--import', 'tsx', 'src/main.ts'], {
      cwd: this.project.path('apps/server'),
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    });
    this.child = child;
    let tail = '';
    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding('utf8').on('data', (text) => {
        tail = (tail + text).slice(-4000);
        log.write(text);
      });
    }
    child.on('message', (message) => {
      if (this.child === child && message && typeof message === 'object' && 'gm' in message) this.onGm(message.gm);
    });
    let ended = false;
    child.once('error', (error) => (tail += error.message));
    child.once('close', () => {
      ended = true;
      log.end();
      if (this.child !== child) return;
      this.child = undefined;
      if (started) this.onLost(new Problem('Masa beklenmedik şekilde kapandı', 'Kayıtlar duruyor. Masayı yeniden açabilirsin.', tail));
    });
    let started = false;
    const deadline = Date.now() + START_MS;
    while (!ended && Date.now() < deadline) {
      if (await healthy(port)) {
        started = true;
        return;
      }
      await pause(300);
    }
    await this.stop();
    if (tail.includes('SAVE_TOO_NEW')) throw new Problem(...TOO_NEW, tail);
    const help = tail.includes('EADDRINUSE')
      ? 'Oyunun kullandığı kapıyı başka bir program tutuyor. O programı kapat ya da bilgisayarı yeniden başlat.'
      : tail.includes('.env:')
        ? 'Game Master ayarı eksik ya da hatalı. Game Master bölümünden seçimini yeniden yap.'
        : 'Yeniden dene. Sürerse aşağıdaki ayrıntıyı oyunu kuran kişiye gönder.';
    throw new Problem('Masa açılamadı', help, tail);
  }

  /** Tells the server where friends reach it, so that the invitations it shows lead there. */
  tell(publicUrl) {
    if (this.child?.connected) this.child.send({ publicUrl }, () => {});
  }

  /** Lets the server store what is waiting; ends it only when it does not finish by itself. */
  async stop() {
    const child = this.child;
    if (!child) return;
    this.child = undefined;
    if (child.exitCode !== null || child.signalCode !== null) return;
    const closed = new Promise((resolve) => child.once('close', resolve));
    if (child.connected) child.send('shutdown', () => {});
    const timer = setTimeout(() => child.kill('SIGKILL'), STOP_MS);
    await closed;
    clearTimeout(timer);
  }
}
