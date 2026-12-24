import { monsterIcon } from '../battle/monsterIcons.ts';
import paths from './iconPaths.json';
import icons from './icons.json';

type Section = keyof typeof icons;

const PATHS: Readonly<Record<string, string>> = paths;
const ICONS: Readonly<Record<Section, Readonly<Record<string, string>>>> = icons;

/** The drawing of an entry, on a 512 x 512 canvas. */
export function iconPath(section: Section, index: string): string | undefined {
  return PATHS[ICONS[section][index] ?? ''];
}

/** A creature without an icon of its own looks the way it does on the battle map. */
export const monsterPicture = (index: string): string => iconPath('monsters', index) ?? monsterIcon(index);

/** How the artists sign their work, by their folder in the collection. */
const ARTISTS: Readonly<Record<string, string>> = {
  'carl-olsen': 'Carl Olsen',
  'caro-asercion': 'Caro Asercion',
  cathelineau: 'Cathelineau',
  catsu: 'Catsu',
  darkzaitzev: 'DarkZaitzev',
  delapouite: 'Delapouite',
  faithtoken: 'Faithtoken',
  generalace135: 'GeneralAce135',
  'kier-heyl': 'Kier Heyl',
  lorc: 'Lorc',
  'lord-berandas': 'Lord Berandas',
  lucasms: 'Lucas',
  sbed: 'Sbed',
  seregacthtuf: 'SeregaCthtuf',
  skoll: 'Skoll',
  sparker: 'Sparker',
  willdabeast: 'Willdabeast',
  zajkonur: 'Zajkonur',
  zeromancer: 'Zeromancer',
};

/** Who drew the icons the guide borrows from the game itself (iconPaths.ts and the creatures of the battle map). */
export const GAME_ARTISTS: readonly string[] = [
  'Lorc', 'Delapouite', 'Skoll', 'Cathelineau', 'Carl Olsen', 'Caro Asercion', 'DarkZaitzev', 'Willdabeast', 'Sbed', 'Lucas', 'Aussiesim', 'Felbrigg', 'Kier Heyl', 'Zeromancer',
];

export interface IconCredit {
  /** The name of the icon in the collection. */
  icon: string;
  /** The first entry that shows it; the variants of an item share one. */
  section: Section;
  index: string;
}

/** Every icon chosen for the guide by the artist who drew it, the busiest artist first. */
export function iconCredits(): { artist: string; folder: string; icons: IconCredit[] }[] {
  const byFolder = new Map<string, Map<string, IconCredit>>();
  for (const section of Object.keys(ICONS) as Section[]) {
    for (const [index, source] of Object.entries(ICONS[section])) {
      const [folder = '', icon = ''] = source.split('/');
      const drawn = byFolder.get(folder) ?? new Map<string, IconCredit>();
      if (!drawn.has(icon)) drawn.set(icon, { icon, section, index });
      byFolder.set(folder, drawn);
    }
  }
  return [...byFolder]
    .map(([folder, drawn]) => ({ artist: ARTISTS[folder] ?? folder, folder, icons: [...drawn.values()].sort((a, b) => a.icon.localeCompare(b.icon)) }))
    .sort((a, b) => b.icons.length - a.icons.length || a.artist.localeCompare(b.artist));
}
