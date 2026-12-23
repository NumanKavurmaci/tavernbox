import credits from './paintings/credits.json';

export interface Painting {
  url: string;
  title: string;
  artist: string;
  date: string;
  /** The page of the picture on Wikimedia Commons. */
  source: string;
  /** Where the picture is held when it has to be cut, as in CSS object-position. */
  focus?: string;
}

const files = import.meta.glob<string>('./paintings/*.jpg', { eager: true, query: '?url', import: 'default' });
const CREDITS: Readonly<Record<string, Omit<Painting, 'url'>>> = credits;

/** The painting of a class or subclass, by its id. */
export function painting(id: string): Painting | undefined {
  const url = files[`./paintings/${id}.jpg`];
  const credit = CREDITS[id];
  return url && credit ? { url, ...credit } : undefined;
}

export const PAINTED: readonly string[] = Object.keys(CREDITS);
