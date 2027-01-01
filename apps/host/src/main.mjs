/**
 * The setup panel of the game: Tavernbox.exe (apps/host/launcher) starts it. The first start puts the
 * panel to work in the background and opens its window; starting it again only
 * opens the window. It ends when the host closes the box, or by itself when the
 * table is closed and nobody has looked at the panel for a while.
 */
import { spawn } from 'node:child_process';
import { openSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { confirmClosing, openPanel } from './desktop.mjs';
import { EnvFile } from './env-file.mjs';
import { Host } from './host.mjs';
import { DEFAULT, chosenLanguage, say } from './language.mjs';
import { newLog } from './logs.mjs';
import { renameOldData } from './old-names.mjs';
import { PING, createPanelServer } from './panel-server.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const port = Number(process.env.DND_PANEL_PORT || 8786);
const url = `http://127.0.0.1:${port}/`;
/** After its window went away, how long to wait for a page that was only refreshed. */
const REFRESH_MS = 3000;
const UNSEEN_MS = 5 * 60 * 1000;
/** How often to ask whether a newer version came out. */
const UPDATES_MS = 12 * 60 * 60 * 1000;

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const ping = async () => {
  const answer = await fetch(`${url}ping`, { signal: AbortSignal.timeout(2000) }).catch(() => undefined);
  return answer ? await answer.json().catch(() => ({})) : undefined;
};

function serve() {
  const host = new Host(root);
  let seen = Date.now();
  const quit = async () => {
    await host.close();
    process.exit(0);
  };
  let asking = false;
  /** The panel's window was closed. With the table open, that ends the game for everyone, so the host has to agree. */
  const left = async () => {
    const at = Date.now();
    await pause(REFRESH_MS);
    // A page that is still open looks every 1.5 seconds; one last look of the closed page does not count.
    if (asking || !host.server.isRunning || seen - at > 1000) return;
    asking = true;
    const agreed = await confirmClosing(host.project, chosenLanguage(host.env) ?? DEFAULT);
    asking = false;
    if (agreed) await quit();
    else if (agreed === false) openPanel(url);
  };
  const server = createPanelServer(host, { port, onSeen: () => (seen = Date.now()), onLeft: () => void left(), onQuit: () => void quit() });
  server.once('error', (error) => {
    console.error(error);
    process.exit(1);
  });
  server.listen(port, '127.0.0.1');
  setInterval(() => {
    if (!host.task && !host.server.isRunning && Date.now() - seen > UNSEEN_MS) void quit();
  }, 30_000).unref();
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => void quit());
  if (host.project.isInstalled()) void host.gm.checkSignIn();
  void host.updates.look();
  setInterval(() => void host.updates.look(), UPDATES_MS).unref();
}

async function launch() {
  const env = new EnvFile(`${root}.env`);
  let running = await ping();
  if (!running) {
    renameOldData(`${root}data`);
    const log = openSync(newLog(`${root}data/logs/panel.log`), 'a');
    spawn(process.execPath, [fileURLToPath(import.meta.url), '--serve'], { detached: true, windowsHide: true, stdio: ['ignore', log, log] }).unref();
    for (let attempt = 0; attempt < 50 && !running; attempt += 1) {
      await pause(200);
      running = await ping();
    }
  }
  if (running?.panel !== PING) {
    console.error(say(env, 'Tavernbox açılamadı. Bilgisayarı yeniden başlatıp bir daha dene.'));
    process.exitCode = 1;
    return;
  }
  if (running.root !== root) console.log(say(env, 'Oyunun başka bir klasördeki kutusu zaten açık; o gösteriliyor.'));
  if (!process.argv.includes('--no-window')) openPanel(url);
}

if (process.argv.includes('--serve')) serve();
else await launch();
