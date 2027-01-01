import { closeSync, existsSync, fstatSync, mkdirSync, openSync, readFileSync, readSync, writeFileSync } from 'node:fs';
import { arch, freemem, homedir, hostname, release, totalmem } from 'node:os';
import { join } from 'node:path';
import { earlierLogs, stamp } from './logs.mjs';
import { isCloud } from './saves.mjs';
import { gameVersion } from './updates.mjs';

const REMOVED = '[removed]';
/** The end of each log that goes into a report, and how many of the table's earlier ones do. */
const LOG_BYTES = 120 * 1024;
const EARLIER_TABLES = 2;
/** Settings a report tells the value of. Of any other it says only that it is set: a new one could be a secret. */
const PLAIN = ['GAME_LANGUAGE', 'HOST', 'PORT', 'INVITE_WAY', 'SITE_OWN', 'GM_PROVIDER', 'GM_MODEL', 'GM_EFFORT', 'UPDATE_CHECK'];
const NAMES = [...PLAIN, 'SITE_URL', 'WEB_ORIGINS', 'DATABASE_URL', 'DATABASE_PATH', 'ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'GEMINI_API_KEY', 'XAI_API_KEY', 'LOCAL_AI_URL', 'LOCAL_AI_KEY'];

/** What looks like a key, an address or a person, wherever it stands. */
const PRIVATE = [
  [/postgres(?:ql)?:\/\/[^\s"'\\]+/gi, REMOVED],
  [/\bBearer\s+[^\s"'\\]+/gi, `Bearer ${REMOVED}`],
  [/\b(?:sk|pk|xai|rk|gsk|tskey|ghp|gho|github_pat|npg)[-_][\w-]{6,}[\w*.-]*/gi, REMOVED],
  [/\bAIza[\w-]{10,}/g, REMOVED],
  [/\b(signup-code|signupCode|token|code|password|key|api_key)=[^\s&"'\\]+/gi, `$1=${REMOVED}`],
  [/("(?:signupCode|token|code|password|apiKey|api_key|authorization|cookie|hostname)"\s*:\s*")(?:[^"\\]|\\.)*"/gi, `$1${REMOVED}"`],
  [/\/games\/[\w-]+/g, `/games/${REMOVED}`],
  [/\b[\w-]+(?:\.[\w-]+)*\.(?:trycloudflare\.com|ts\.net|vercel\.app)\b/gi, REMOVED],
  [/\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/g, REMOVED],
  [/\b(?!127\.0\.0\.1\b|0\.0\.0\.0\b)(?:\d{1,3}\.){3}\d{1,3}\b/g, REMOVED],
  [/\b(?:[0-9a-f]{1,4}:){4,7}[0-9a-f]{1,4}\b/gi, REMOVED],
  // The folders of a user carry their name, with one backslash in a path and two in JSON.
  [/([a-z]:(?:\\{1,2}|\/)Users(?:\\{1,2}|\/)|\/(?:home|Users)\/)(?:[^\\/"':\r\n]+(?=[\\/])|[^\\/\s"':]+)/gi, `$1${REMOVED}`],
];

/**
 * Takes out of a text what only the host may know: everything in `secrets`, and
 * whatever looks like a key, an address or a person.
 */
export function withoutSecrets(text, secrets = []) {
  let clean = text;
  // The longest first, so that no part of one is left behind when it holds another.
  for (const secret of [...new Set(secrets)].filter((each) => each.length >= 4).sort((a, b) => b.length - a.length)) {
    clean = clean.replaceAll(secret, REMOVED).replaceAll(JSON.stringify(secret).slice(1, -1), REMOVED);
  }
  for (const [pattern, instead] of PRIVATE) clean = clean.replace(pattern, instead);
  return clean;
}

/** The last part of a file, from the start of a line. */
function endOf(path) {
  const file = openSync(path, 'r');
  try {
    const { size } = fstatSync(file);
    const bytes = Buffer.alloc(Math.min(size, LOG_BYTES));
    readSync(file, bytes, 0, bytes.length, size - bytes.length);
    const text = bytes.toString('utf8');
    return size > LOG_BYTES ? `(${size - LOG_BYTES} earlier bytes left out)\n${text.slice(text.indexOf('\n') + 1)}` : text;
  } finally {
    closeSync(file);
  }
}

const LOCAL = ['localhost', '127.0.0.1', '[::1]'];

/** A setting and what it is made of: a driver can name the user, the password or the server of a database alone. */
function partsOf(value) {
  if (!value) return [];
  const addresses = value.split(',').map((each) => each.trim()).filter((each) => URL.canParse(each)).map((each) => new URL(each));
  // This computer's own address says nothing about it.
  if (addresses.length > 0 && addresses.every(({ hostname: server, password }) => LOCAL.includes(server) && !password)) return [];
  return [value, ...addresses.flatMap(({ hostname: server, username, password }) => [server, username, password, decodeURIComponent(password)])].filter((each) => !LOCAL.includes(each));
}

const gigabytes = (bytes) => `${(bytes / 1024 ** 3).toFixed(1)} GB`;

/** Everything about this copy of the game that helps to find a mistake, with nothing in it that has to stay secret. */
export function reportText(host) {
  const { project, env } = host;
  const values = env.values();
  const info = host.info;
  const keyFile = project.path('data/table-key.txt');
  const secrets = [
    ...NAMES.filter((name) => !PLAIN.includes(name)).flatMap((name) => partsOf(values[name]?.trim())),
    ...(existsSync(keyFile) ? [readFileSync(keyFile, 'utf8').trim()] : []),
    ...(info?.parties ?? []).flatMap(({ signupCode, slug }) => [signupCode, slug]),
    ...(host.tunnel.url ? [new URL(host.tunnel.url).hostname] : []),
    homedir(),
    hostname(),
  ];
  const settings = NAMES.filter((name) => values[name]?.trim()).map((name) => `${name}=${PLAIN.includes(name) ? values[name] : '(set)'}`);
  const problem = host.problem;
  const tableLog = project.path('data/logs/table.log');
  const logs = [project.path('data/logs/panel.log'), tableLog, ...earlierLogs(tableLog).slice(0, EARLIER_TABLES), project.path('data/logs/tunnel.log')].filter((path) => existsSync(path));
  const gm = host.gm.state();
  const part = (title, ...lines) => [`== ${title} ==`, ...lines, ''];
  const text = [
    ...part(
      'Tavernbox',
      `version: ${gameVersion(project)} (${project.isPackage() ? 'package for players' : 'source'})`,
      `time: ${new Date().toISOString()}`,
      `system: ${process.platform} ${release()} ${arch()}, Node ${process.versions.node}, memory ${gigabytes(freemem())} free of ${gigabytes(totalmem())}`,
      `table: ${host.server.isRunning ? 'open' : 'closed'}, invitation: ${host.tunnel.url ? `open, reachable: ${host.reachable}` : 'closed'}${host.usesTailscale() ? ', Tailscale' : ', Cloudflare'}`,
      `Game Master: ${gm.id}, model ${gm.model ?? '(the one loaded)'}, ready: ${gm.ready}`,
    ),
    ...part('Settings', ...(settings.length > 0 ? settings : ['(none)'])),
    ...part('Saved games', `${isCloud(host.saves.target()) ? 'Postgres' : 'SQLite'}${info ? `, form ${info.format}, last opened by ${info.version ?? 'a version before 1.0.15'}: ${info.users.length} players, ${info.parties.length} tables, ${info.characters} characters` : ', not read yet'}`, `backups: ${host.saves.list().length}`),
    ...part('Last problem shown', ...(problem ? [problem.title, problem.help, JSON.stringify(problem.values), problem.detail] : ['(none)'])),
    ...logs.flatMap((path) => part(path.split(/[\\/]/).at(-1), endOf(path))),
  ].join('\n');
  return withoutSecrets(text, secrets);
}

/** Writes a report and tells where it is. */
export function writeReport(host) {
  const folder = host.project.path('data/reports');
  mkdirSync(folder, { recursive: true });
  const name = `tavernbox-report-${stamp()}.txt`;
  // With a byte order mark and Windows line ends, Notepad shows it as it is meant.
  writeFileSync(join(folder, name), `\uFEFF${reportText(host).replace(/\r?\n/g, '\r\n')}`);
  return { folder, name };
}
