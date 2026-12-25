import glossary from '@dnd/srd-data/tr/glossary.json';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { spellInText } from './casting.ts';
import type { RollRequest, SpellStat } from './model.ts';

/**
 * Words and small rules of the screens that the game of three AI players and an AI in the Game Master's seat
 * (25 December 2026) found wrong, and that stay right since. What only a browser can show
 * (layout, colours, what covers what) is in `apps/web/qa/ui-bugs.browser.ts`.
 */

vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
vi.stubGlobal('document', { documentElement: { lang: '', dataset: {}, style: { setProperty: () => {} } }, addEventListener: () => {} });
vi.stubGlobal('window', { matchMedia: () => ({ matches: false, addEventListener: () => {} }), addEventListener: () => {}, localStorage, location: { search: '' } });

beforeAll(async () => {
  // The screens build their labels as they load, after the language is there.
  await (await import('./i18n.ts')).loadLanguage('tr');
});

/** A file of the screens as it is written: some texts stand in the middle of a component. */
const sources = import.meta.glob<string>(['./**/*.{ts,tsx}', '!./**/*.test.ts'], { query: '?raw', import: 'default', eager: true });

describe('a message that names a spell', () => {
  const spells = [{ key: 'healing-word', name: 'Healing Word', level: 1 }, { key: 'disguise-self', name: 'Disguise Self', level: 1 }] as unknown as SpellStat[];

  it('casts it when it says so', () => expect(spellInText('Bozo için Healing Word yapıyorum', spells)?.key).toBe('healing-word'));

  it('does not cast it when it says that it does not', () => {
    expect(spellInText('Healing Word yapardım ama şimdi yapmıyorum', spells)).toBeNull();
    expect(spellInText('Healing Word yapmayacağım, saklıyorum', spells)).toBeNull();
  });

  it('does not cast it when it tells of one that is still going', () => {
    expect(spellInText('Hâlâ kılığındayım (Disguise Self bir saat sürer)', spells)).toBeNull();
    expect(spellInText('Hâlâ yaralı. Bozo için Healing Word yapıyorum.', spells)?.key).toBe('healing-word');
  });
});

describe('words on the screens', () => {
  it('a roll card names its bonuses in Turkish', async () => {
    const { askedParts } = await import('./dice/tally.ts');
    const bonuses = [{ label: 'Wisdom', value: 3 }, { label: 'Proficiency', value: 2 }];
    expect(askedParts({ bonuses } as unknown as RollRequest).map(({ label }) => label)).toEqual(['İrfan', 'Yeterlilik']);
    // The rest of the engine's own words are texts of the screens, which this file's imports load before the language.
    expect(sources['./labels.ts']).toContain("'Attack bonus': t('Saldırı bonusu')");
  });

  it("Hill's Tumble keeps its apostrophe", async () => expect((await import('./labels.ts')).termName('hills-tumble')).toBe('Hill’s Tumble'));

  it('Animal Handling is handling, not willpower', () => expect(glossary['skill-animal-handling'].name).toBe('Hayvan İdaresi'));

  it('the sentence after the rolled numbers begins with a capital letter', () => {
    const said = /' Gelen sayılar: \{numbers\}\.[^']*'/.exec(sources['./creation/CreateCharacter.tsx']!)?.[0];
    expect(said).toMatch(/\{numbers\}\. \p{Lu}/u);
  });

  it('Bonus Proficiencies asks for a "beceri", not for a "skill"', () => {
    expect(sources['./creation/CreateCharacter.tsx']).toContain("t('{feature}: beceri'");
    expect(sources['./creation/CreateCharacter.tsx']).not.toMatch(/: skill`/);
  });

  it('the GM screen translates how hard an encounter is', () => expect(sources['./gm/GmDesk.tsx']).not.toMatch(/XP, \$\{now\.difficulty\}/));
});

describe('making a character', () => {
  it("a Wizard's Magic Initiate starts with Intelligence", async () => {
    const { blankFeat } = await import('./creation/pickers.tsx');
    expect(blankFeat('magic-initiate', 'wizard')).toMatchObject({ list: 'wizard', ability: 'int' });
  });

  it('Skilled offers tools too', async () => {
    const { blankFeat } = await import('./creation/pickers.tsx');
    expect(blankFeat('skilled')).toHaveProperty('tools');
  });
});
