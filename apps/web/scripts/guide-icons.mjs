// Collects the drawings the guide uses from game-icons.net (CC BY 3.0).
//
//   node scripts/guide-icons.mjs <folder>   from apps/web; <folder> is an unpacked copy of
//                                           https://github.com/game-icons/icons
//
// src/guide/icons.json says which icon each entry gets, as "artist/icon". This writes the
// paths of those icons to src/guide/iconPaths.json; run it again after changing the choice.
// The artists are listed at /guide/credits, straight from icons.json.

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const [folder] = process.argv.slice(2);
if (!folder) throw new Error('Usage: node scripts/guide-icons.mjs <folder of game-icons/icons>');

const GUIDE = path.join('src', 'guide');
/** The black square behind every icon. */
const BACKDROP = /^M0 0h512v512H0/;

const sections = JSON.parse(await readFile(path.join(GUIDE, 'icons.json'), 'utf8'));
const chosen = [...new Set(Object.values(sections).flatMap((icons) => Object.values(icons)))].sort();
const paths = {};
for (const icon of chosen) {
  const svg = await readFile(path.join(folder, `${icon}.svg`), 'utf8');
  const drawn = [...svg.matchAll(/\sd="([^"]+)"/g)].map((match) => match[1]).filter((shape) => !BACKDROP.test(shape));
  if (drawn.length === 0) throw new Error(`${icon} has no drawing`);
  paths[icon] = drawn.join('');
}
await writeFile(path.join(GUIDE, 'iconPaths.json'), `${JSON.stringify(paths, null, 1)}\n`);
console.log(`${chosen.length} icons`);
