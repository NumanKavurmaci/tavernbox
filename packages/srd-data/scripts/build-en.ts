import { writeFileSync } from 'node:fs';
import { buildEnglishFiles } from '../src/english.ts';

for (const [file, content] of Object.entries(buildEnglishFiles())) {
  writeFileSync(new URL(`../en/${file}`, import.meta.url), `${JSON.stringify(content, null, 2)}\n`);
}
