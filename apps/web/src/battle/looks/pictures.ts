/** Where the picture of a monster is, by its SRD index. Hundreds of addresses, so this file is loaded with the first creature that is shown. */
const files = import.meta.glob<string>('../../assets/creatures/*.webp', { eager: true, query: '?url', import: 'default' });

export const PICTURES: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(files).map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1, -'.webp'.length), url]));
