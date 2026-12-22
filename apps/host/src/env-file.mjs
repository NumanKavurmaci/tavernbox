import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

const lineOf = (name) => new RegExp(`^\\s*(?:export\\s+)?${name}\\s*=`);

function quoted(name, value) {
  if (/[\r\n]/.test(value)) throw new Error(`${name} birden çok satır olamaz.`);
  if (/^[\w./:@%+,=?&~-]*$/.test(value)) return value;
  const quote = ['"', "'", '`'].find((mark) => !value.includes(mark));
  if (!quote) throw new Error(`${name} içinde kullanılamayan karakterler var.`);
  return `${quote}${value}${quote}`;
}

/**
 * Sets variables in the text of an .env file, and removes those given as null.
 * Every other line, comments included, stays as the host wrote it.
 *
 * @param {string} text
 * @param {Record<string, string | null>} changes
 */
export function changeEnv(text, changes) {
  const lines = text === '' ? [] : text.replace(/\r?\n$/, '').split(/\r?\n/);
  for (const [name, value] of Object.entries(changes)) {
    const pattern = lineOf(name);
    const at = lines.findIndex((line) => pattern.test(line));
    const kept = lines.filter((line) => !pattern.test(line));
    if (value !== null) kept.splice(at === -1 ? kept.length : at, 0, `${name}=${quoted(name, value)}`);
    lines.splice(0, lines.length, ...kept);
  }
  return lines.length === 0 ? '' : `${lines.join('\n')}\n`;
}

/** The project's .env file. */
export class EnvFile {
  constructor(path) {
    this.path = path;
  }

  text() {
    return existsSync(this.path) ? readFileSync(this.path, 'utf8') : '';
  }

  /** The settings as the server will see them: a variable set in the environment wins over the file. */
  values() {
    return { ...parseEnv(this.text()), ...process.env };
  }

  /** Written next to the file and then moved over it, so a crash never leaves half a file. */
  change(changes) {
    const draft = `${this.path}.yeni`;
    writeFileSync(draft, changeEnv(this.text(), changes), { mode: 0o600 });
    renameSync(draft, this.path);
  }
}
