import { readFileSync } from 'node:fs';

/** Reads one of the package's JSON files; the path is relative to the package root. */
export function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')) as T;
}

/** Reads a JSON file on first use and hands out the same value afterwards. */
export function lazyJson<T>(path: string): () => T {
  let value: T | undefined;
  return () => (value ??= readJson<T>(path));
}
