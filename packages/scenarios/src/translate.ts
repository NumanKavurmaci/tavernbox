import { existsSync, readFileSync } from 'node:fs';
import { DEFAULT_LANGUAGE, type Language } from '@dnd/srd-data';
import { z } from 'zod';

/**
 * Stories in more than one language. The files in ../data/tr are Turkish and
 * hold everything: the structure, the numbers and the prose. Another language
 * is a flat file of its own in ../data/<language>, `{ path: text }`, with
 * nothing but prose in it, so a DC or a reward is only ever written once.
 *
 * Which fields are prose follows from the schemas: every field declared with
 * `text` is, and nothing else.
 */

/** A piece of prose. Give a field this schema and it becomes translatable. */
export const text = z.string().trim().min(1);

type Visit = (path: string, original: string) => string;

/** List entries are named by their id, or by what they point to, so adding one does not shift the paths of the others. */
function segment(entry: unknown, position: number): string {
  const { id, to, index } = (entry ?? {}) as Record<string, unknown>;
  return String([id, to, index].find((name) => typeof name === 'string') ?? position);
}

/** A copy of the value with every piece of prose replaced by what `visit` returns for it. */
export function mapTexts<T>(schema: z.ZodType, value: T, visit: Visit, path = ''): T {
  const walk = (inner: unknown, item: unknown, at: string): unknown => {
    if (inner === text) return typeof item === 'string' ? visit(at, item) : item;
    if (inner instanceof z.ZodOptional || inner instanceof z.ZodDefault) return item === undefined ? item : walk(inner.unwrap(), item, at);
    const child = (name: string) => (at === '' ? name : `${at}.${name}`);
    if (inner instanceof z.ZodArray) return (item as unknown[]).map((entry, index) => walk(inner.element, entry, child(segment(entry, index))));
    const entries = Object.entries((item ?? {}) as Record<string, unknown>);
    if (inner instanceof z.ZodObject) {
      return Object.fromEntries(entries.map(([key, entry]) => [key, key in inner.shape ? walk(inner.shape[key], entry, child(key)) : entry]));
    }
    if (inner instanceof z.ZodRecord) return Object.fromEntries(entries.map(([key, entry]) => [key, walk(inner.valueType, entry, child(key))]));
    return item;
  };
  return walk(schema, value, path) as T;
}

/** Every piece of prose in the value, by path. */
export function collectTexts(schema: z.ZodType, value: unknown): Record<string, string> {
  const found: Record<string, string> = {};
  mapTexts(schema, value, (path, original) => {
    if (path in found) throw new Error(`Two texts share the path "${path}".`);
    return (found[path] = original);
  });
  return found;
}

/** The prose of ../data/<language>/<name>.json, or nothing when that file has not been written. */
export function translations(name: string, language: Language): Readonly<Record<string, string>> {
  const file = new URL(`../data/${language}/${name}.json`, import.meta.url);
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Record<string, string>) : {};
}

/** The value in the given language. A text without a translation stays as it was written. */
export function translate<T>(schema: z.ZodType, value: T, name: string, language: Language): T {
  if (language === DEFAULT_LANGUAGE) return value;
  const texts = translations(name, language);
  return mapTexts(schema, value, (path, original) => texts[path] ?? original);
}
