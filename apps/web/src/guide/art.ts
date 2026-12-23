import paths from './iconPaths.json';
import icons from './icons.json';

type Section = keyof typeof icons;

const PATHS: Readonly<Record<string, string>> = paths;
const ICONS: Readonly<Record<Section, Readonly<Record<string, string>>>> = icons;

/** The drawing of an entry, on a 512 x 512 canvas. */
export function iconPath(section: Section, index: string): string | undefined {
  return PATHS[ICONS[section][index] ?? ''];
}

/** How the artists sign their work, by their folder in the collection. */
const ARTISTS: Readonly<Record<string, string>> = {
  'carl-olsen': 'Carl Olsen',
  'caro-asercion': 'Caro Asercion',
  cathelineau: 'Cathelineau',
  darkzaitzev: 'DarkZaitzev',
  delapouite: 'Delapouite',
  lorc: 'Lorc',
  sbed: 'Sbed',
  skoll: 'Skoll',
  willdabeast: 'Willdabeast',
  zeromancer: 'Zeromancer',
};

export interface IconCredit {
  /** The name of the icon in the collection. */
  icon: string;
  /** The entry that shows it. */
  index: string;
}

/** Every icon of a section by the artist who drew it, the busiest artist first. */
export function iconCredits(section: Section): { artist: string; folder: string; icons: IconCredit[] }[] {
  const byFolder = new Map<string, IconCredit[]>();
  for (const [index, source] of Object.entries(ICONS[section])) {
    const [folder = '', icon = ''] = source.split('/');
    byFolder.set(folder, [...(byFolder.get(folder) ?? []), { icon, index }]);
  }
  return [...byFolder]
    .map(([folder, drawn]) => ({ artist: ARTISTS[folder] ?? folder, folder, icons: drawn.sort((a, b) => a.icon.localeCompare(b.icon)) }))
    .sort((a, b) => b.icons.length - a.icons.length || a.artist.localeCompare(b.artist));
}
