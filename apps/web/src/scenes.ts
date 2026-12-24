/**
 * Backdrop pictures for the story panel, one per scene tag. The tags come from the
 * scenarios package; a picture is any file in src/assets/scenes named after its tag,
 * such as lighthouse.jpg. A tag without a picture shows none.
 */

const files = import.meta.glob<string>('./assets/scenes/*.{jpg,jpeg,png,webp,svg}', {
  eager: true,
  query: '?url',
  import: 'default',
});

const byTag = new Map(
  Object.entries(files)
    // Where a tag has both, a picture wins over a drawing: the last entry is the one kept.
    .sort(([a], [b]) => Number(b.endsWith('.svg')) - Number(a.endsWith('.svg')))
    .map(([file, url]) => [file.slice(file.lastIndexOf('/') + 1).replace(/\.\w+$/, ''), url]),
);

/** What hangs behind the table while no scenario says where the party is. */
export const TABLE_SCENE = 'lighthouse';

export function sceneImage(tag: string | null | undefined): string | null {
  if (!tag) return null;
  return byTag.get(tag) ?? null;
}

/** Every scene the game has a picture for, by tag, in the order of the alphabet. */
export const sceneTags = (): string[] => [...byTag.keys()].sort();
