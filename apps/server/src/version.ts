import { readFileSync } from 'node:fs';

/** The version of the game, as the package.json at the repository root has it. */
export const VERSION: string = (JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')) as { version: string }).version;
