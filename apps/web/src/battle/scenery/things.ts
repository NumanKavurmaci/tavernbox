import { t } from '../../i18n.ts';
import type { Board, Square } from '../contract.ts';

/** Something that stands on the map, over one square or a row of up to three. */
export interface Thing extends Square {
  kind: ThingKind;
  w: number;
  h: number;
}

export type ThingKind =
  | 'oak' | 'pine' | 'willow' | 'palm' | 'burnt-tree' | 'kelp'
  | 'log' | 'stump' | 'boulder' | 'rocks' | 'column' | 'amphora' | 'sarcophagus' | 'table' | 'chest' | 'crate' | 'crates' | 'barrel'
  | 'cart' | 'stall' | 'crystal' | 'coral' | 'boat'
  | 'pillar' | 'post' | 'mast' | 'menhir' | 'obelisk' | 'basalt' | 'ice' | 'ruin';

/** A number in [0, 1) that is always the same for the same place, so the ground does not flicker between renders. */
export function noise(x: number, y: number, salt = 0): number {
  const value = Math.sin(x * 127.1 + y * 311.7 + salt * 74.7) * 43758.5453;
  return value - Math.floor(value);
}

/** What the map's letters stand for on each floor. Something alone, something two or three squares long. */
const LOW: Readonly<Record<string, { one: readonly ThingKind[]; two: readonly ThingKind[]; three: readonly ThingKind[] }>> = {
  grass: { one: ['boulder', 'stump'], two: ['log'], three: ['log'] },
  swamp: { one: ['stump', 'boulder'], two: ['log'], three: ['log'] },
  snow: { one: ['boulder'], two: ['log'], three: ['log'] },
  sand: { one: ['boulder', 'amphora'], two: ['column', 'rocks'], three: ['column'] },
  stone: { one: ['chest', 'barrel', 'crate'], two: ['sarcophagus', 'crates'], three: ['table', 'crates'] },
  wood: { one: ['barrel', 'chest', 'crate'], two: ['table', 'crates'], three: ['table'] },
  city: { one: ['barrel', 'crate'], two: ['cart', 'crates'], three: ['stall'] },
  lava: { one: ['crystal', 'boulder'], two: ['rocks'], three: ['rocks'] },
  deep: { one: ['coral', 'boulder'], two: ['coral'], three: ['log'] },
  sea: { one: ['barrel', 'crate'], two: ['crates'], three: ['boat', 'crates'] },
};
const TREES: Readonly<Record<string, ThingKind>> = { snow: 'pine', swamp: 'willow', sand: 'palm', lava: 'burnt-tree', deep: 'kelp' };
const PILLARS: Readonly<Record<string, ThingKind>> = { grass: 'menhir', swamp: 'menhir', snow: 'ice', sand: 'obelisk', wood: 'post', lava: 'basalt', deep: 'ruin', sea: 'mast' };

export const themeAt = (board: Board, x: number, y: number): string =>
  board.regions.find((region) => x >= region.x && x < region.x + region.w && y >= region.y && y < region.y + region.h)?.theme ?? board.theme;
export const groundAt = (board: Board, x: number, y: number): string => board.ground[y]?.[x] ?? '';
export const levelAt = (board: Board, x: number, y: number): number => Number(board.height5[y]?.[x] ?? 0);

/** A wall square with no other beside it is a pillar. */
export const isPillar = (board: Board, x: number, y: number): boolean =>
  groundAt(board, x, y) === '#' && ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).every(([dx, dy]) => groundAt(board, x + dx, y + dy) !== '#');

/** Everything that stands on the map, the far ones first, so that the near ones overlap them. */
export function thingsOf(board: Board): Thing[] {
  const found: Thing[] = [];
  const done = new Set<string>();
  board.ground.forEach((row, y) =>
    [...row].forEach((letter, x) => {
      if (done.has(`${x},${y}`)) return;
      const theme = themeAt(board, x, y);
      const add = (kind: ThingKind, w = 1, h = 1) => found.push({ kind, x, y, w, h });
      if (letter === 'T') add(TREES[theme] ?? 'oak');
      else if (isPillar(board, x, y)) add(PILLARS[theme] ?? 'pillar');
      else if (letter === 'o') {
        const same = (nx: number, ny: number) => groundAt(board, nx, ny) === 'o' && !done.has(`${nx},${ny}`) && themeAt(board, nx, ny) === theme;
        let [w, h] = [1, 1];
        while (w < 3 && same(x + w, y)) w++;
        if (w === 1) while (h < 3 && same(x, y + h)) h++;
        for (let i = 0; i < Math.max(w, h); i++) done.add(w > 1 ? `${x + i},${y}` : `${x},${y + i}`);
        const kinds = (LOW[theme] ?? LOW['stone']!)[(['one', 'two', 'three'] as const)[Math.max(w, h) - 1]!];
        add(kinds[Math.floor(noise(x, y, 9) * kinds.length)]!, w, h);
      }
    }),
  );
  return found.sort((a, b) => a.y + a.h - (b.y + b.h));
}

const NAMES: Readonly<Record<ThingKind, () => string>> = {
  oak: () => t('Ağaç'),
  pine: () => t('Çam'),
  willow: () => t('Söğüt'),
  palm: () => t('Palmiye'),
  'burnt-tree': () => t('Yanık ağaç'),
  kelp: () => t('Dev yosun'),
  log: () => t('Devrik kütük'),
  stump: () => t('Ağaç kökü'),
  boulder: () => t('Kaya'),
  rocks: () => t('Kayalar'),
  column: () => t('Devrik sütun'),
  amphora: () => t('Küp'),
  sarcophagus: () => t('Lahit'),
  table: () => t('Masa'),
  chest: () => t('Sandık'),
  crate: () => t('Kasa'),
  crates: () => t('Kasalar'),
  barrel: () => t('Fıçı'),
  cart: () => t('El arabası'),
  stall: () => t('Tezgâh'),
  crystal: () => t('Kristal'),
  coral: () => t('Mercan'),
  boat: () => t('Sandal'),
  pillar: () => t('Sütun'),
  post: () => t('Ahşap direk'),
  mast: () => t('Gemi direği'),
  menhir: () => t('Dikili taş'),
  obelisk: () => t('Dikilitaş'),
  basalt: () => t('Bazalt sütun'),
  ice: () => t('Buz sütunu'),
  ruin: () => t('Batık sütun'),
};

const ROUGH: Readonly<Record<string, () => string>> = {
  grass: () => t('Çamur'),
  swamp: () => t('Bataklık'),
  sand: () => t('Yumuşak kum'),
  snow: () => t('Derin kar'),
  stone: () => t('Moloz'),
  city: () => t('Moloz'),
  wood: () => t('Kırık döşeme'),
  lava: () => t('Kor ve kül'),
  deep: () => t('Yosunlu dip'),
  sea: () => t('Sığ su'),
};

const BUILT = new Set(['stone', 'wood', 'city', 'sea']);

/** The name of what is on a square and what it does in a fight; null for open, level ground. */
export function aboutGround(board: Board, things: readonly Thing[], x: number, y: number): { name: string; text: string } | null {
  const theme = themeAt(board, x, y);
  const thing = things.find((one) => x >= one.x && x < one.x + one.w && y >= one.y && y < one.y + one.h);
  switch (groundAt(board, x, y)) {
    case '#':
      return { name: thing ? NAMES[thing.kind]() : t('Duvar'), text: t('Geçilmez, arkası görünmez.') };
    case 'T':
    case 'o':
      return thing ? { name: NAMES[thing.kind](), text: t('Üstünden geçilmez. Arkasında duran Yarım Siper alır (+2 Zırh Sınıfı).') } : null;
    case '~':
      return { name: (ROUGH[theme] ?? ROUGH['grass']!)(), text: t('Zorlu Arazi: her kare 10 ft sayılır.') };
    case 'w':
      return { name: theme === 'lava' ? t('Lav') : t('Derin su'), text: t('Yürüyerek geçilmez. Dar yerinden koşup atlanabilir.') };
    case 'v':
      return { name: t('Yarık'), text: t('Yürüyerek geçilmez. Dar yerinden koşup atlanabilir.') };
    case '/':
      return { name: BUILT.has(theme) ? t('Basamaklar') : t('Yokuş'), text: t('Yüksek zemine buradan çıkılır; her kare 10 ft sayılır.') };
    case '.': {
      const up = levelAt(board, x, y) * 5;
      return up > 0 ? { name: t('Yüksek zemin'), text: t('{feet} ft yukarıda. Yalnızca yokuştan çıkılır.', { feet: up }) } : null;
    }
    default:
      return null;
  }
}
