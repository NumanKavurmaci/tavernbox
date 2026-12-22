import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Problem } from './problem.mjs';
import { run } from './run.mjs';

const start = (file, args) => {
  const child = spawn(file, args, { detached: true, stdio: 'ignore' });
  child.once('error', () => {});
  child.unref();
};

/** Opens an address or a folder with whatever this computer uses for it. */
export function open(target) {
  if (process.platform === 'win32') start(/^https?:/.test(target) ? 'rundll32.exe' : 'explorer.exe', /^https?:/.test(target) ? ['url.dll,FileProtocolHandler', target] : [target]);
  else start(process.platform === 'darwin' ? 'open' : 'xdg-open', [target]);
}

/** Opens the panel in a window of its own, without tabs and an address bar, when Edge is there. */
export function openPanel(url) {
  const edge = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles]
    .filter(Boolean)
    .map((folder) => join(folder, 'Microsoft/Edge/Application/msedge.exe'))
    .find((path) => existsSync(path));
  if (process.platform === 'win32' && edge) start(edge, [`--app=${url}`, '--window-size=1080,860']);
  else open(url);
}

/**
 * Asks, in a window of Windows itself, whether the server may end now that the
 * panel's window was closed. A browser would only show words of its own there.
 *
 * @param {string} language the one the panel shows
 * @returns {Promise<boolean | undefined>} undefined when it could not ask
 */
export function confirmClosing(project, language) {
  const program = project.path('Tavernbox.exe');
  if (process.platform !== 'win32' || !existsSync(program)) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    // Not `run`: a program started hidden would hide its question too.
    const child = spawn(program, ['--confirm-closing', language], { stdio: 'ignore' });
    child.once('error', () => resolve(undefined));
    child.once('close', (code) => resolve(code === 0 ? true : code === 2 ? false : undefined));
  });
}

const powershellText = (text) => `'${text.replaceAll("'", "''")}'`;

export async function createShortcut(project) {
  if (process.platform !== 'win32') throw new Problem('Kısayol yalnızca Windows’ta eklenebiliyor');
  const script = `
    $ErrorActionPreference = 'Stop'
    $link = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'Tavernbox.lnk'))
    $link.TargetPath = ${powershellText(project.path('Tavernbox.exe'))}
    $link.WorkingDirectory = ${powershellText(project.path('.'))}
    $link.Save()`;
  const result = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { timeoutMs: 30_000 });
  if (result.code !== 0) throw new Problem('Kısayol eklenemedi', 'Tavernbox dosyasına sağ tıklayıp kısayolunu kendin de oluşturabilirsin.', result.stderr);
}
