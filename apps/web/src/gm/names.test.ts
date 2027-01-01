import { expect, it } from 'vitest';
import { sceneTags } from '../scenes.ts';
import { SCENE_NAMES } from './names.ts';

it('every scene a Game Master can put on the table has a name in the language of the table', () => {
  expect(sceneTags().length).toBeGreaterThan(30);
  expect(Object.keys(SCENE_NAMES).sort()).toEqual(sceneTags());
});
