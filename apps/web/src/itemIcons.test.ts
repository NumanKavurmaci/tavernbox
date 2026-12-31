import components from '@dnd/srd-data/data-extra/spell-components.json';
import { describe, expect, it } from 'vitest';
import notice from '../NOTICE.md?raw';
import { ICON_PATHS } from './iconPaths.ts';
import source from './iconPaths.ts?raw';
import { itemIcon } from './itemIcons.ts';

const icons = [...new Set(components.map(({ index }) => itemIcon(index)))];

describe('the pictures of the Material components', () => {
  it('V7: every one has a picture, and none is the bag that stands for whatever has none', () => {
    expect(components.filter(({ index }) => itemIcon(index) === 'swap-bag' || !ICON_PATHS[itemIcon(index)])).toEqual([]);
  });

  it('V8: NOTICE.md names whoever drew each of them', () => {
    const lines = notice.split('\n');
    const unnamed = icons.filter((icon) => {
      const artist = new RegExp(`/\\*\\* ${icon}, by ([^*]+?) \\*/`).exec(source)?.[1];
      const listed = (line: string) => line.startsWith(`- ${artist}: `) && line.slice(line.indexOf(':') + 1).split(',').some((name) => name.trim() === icon);
      return !artist || !lines.some(listed);
    });
    expect(unnamed).toEqual([]);
  });
});
