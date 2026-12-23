import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, existsSync, openSync, rmSync, statSync } from 'node:fs';
import { freemem, homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

/** Main memory that has to stay free once a model is loaded: a computer that runs out of it stands still. */
const KEPT_FREE = 3 * 2 ** 30;
/** A load that has taken longer than this was broken off without a word. */
const LONGEST_LOAD_MS = 10 * 60_000;

const inGb = (bytes: number): string => (bytes / 2 ** 30).toFixed(1).replace('.', ',');

/** Whether the model server shares this computer's memory. */
const isHere = (url: string): boolean => /^(?:localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(new URL(url).hostname);

/**
 * Why a model of this size must not be loaded now, for the host; undefined when there is room.
 * All of it is counted as main memory: LM Studio can keep a copy there of what is on the graphics card.
 */
export function noRoom(url: string, size: number | undefined, free: number = freemem()): string | undefined {
  if (!isHere(url)) return undefined;
  if (size === undefined) return 'LM Studio modelin boyutunu bildirmedi, bu yüzden oyun onu kendisi yüklemiyor. Modeli LM Studio\'da elle yükle.';
  if (free - size >= KEPT_FREE) return undefined;
  return `Modeli yüklemek için yeterli boş bellek (RAM) yok: ${inGb(free)} GB boş, ${inGb(size + KEPT_FREE)} GB gerekiyor. Başka programları kapatıp yeniden dene ya da modeli LM Studio'da elle yükle.`;
}

/**
 * Lets one process at a time load a model into this server. Two that find it empty in the same second
 * would each load a copy. Returns what gives the turn back, or undefined while another has it.
 */
export function takeLoadingTurn(url: string): (() => void) | undefined {
  const file = join(tmpdir(), `tavernbox-load-${createHash('sha256').update(url).digest('hex').slice(0, 12)}.lock`);
  const age = statSync(file, { throwIfNoEntry: false })?.mtimeMs;
  if (age !== undefined && Date.now() - age > LONGEST_LOAD_MS) rmSync(file, { force: true });
  try {
    closeSync(openSync(file, 'wx'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') return undefined;
    throw error;
  }
  return () => rmSync(file, { force: true });
}

const LMS = process.platform === 'win32' ? 'lms.exe' : 'lms';

/**
 * Loads a model with LM Studio's own command, all of it on the graphics card.
 * Its web API cannot be told that, and then wrote at a third of the speed.
 * Says whether it worked: without the command, or on a card too small, the API has to do.
 */
export async function loadOnCard(model: string, context: number, home: string = homedir()): Promise<boolean> {
  const command = join(home, '.lmstudio', 'bin', LMS);
  if (!existsSync(command)) return false;
  return promisify(execFile)(command, ['load', model, '--gpu', 'max', '--context-length', String(context), '--parallel', '1', '-y'], { timeout: LONGEST_LOAD_MS / 2, windowsHide: true }).then(
    () => true,
    () => false,
  );
}
