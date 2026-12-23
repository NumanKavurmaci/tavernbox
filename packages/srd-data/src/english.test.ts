import { describe, expect, it } from 'vitest';
import { buildEnglishFiles, plainText } from './english.ts';
import { TEXT_SECTIONS, findMagicItem, loadSrd, ruleText, ruleTexts } from './index.ts';
import { readJson } from './json.ts';

describe('English descriptions', () => {
  it('are up to date with the rules text', () => {
    for (const [file, content] of Object.entries(buildEnglishFiles())) {
      expect(readJson(`en/${file}`), `en/${file}: run pnpm --filter @dnd/srd-data build:en`).toEqual(content);
    }
  });

  it('explain exactly what the Turkish ones explain', () => {
    for (const section of TEXT_SECTIONS) {
      expect(Object.keys(ruleTexts(section, 'en')), section).toEqual(Object.keys(ruleTexts(section, 'tr')));
    }
  });

  it('hold no Turkish and no markup', () => {
    for (const section of TEXT_SECTIONS) {
      for (const [index, text] of Object.entries(ruleTexts(section, 'en'))) {
        expect(text, `${section}: ${index}`).not.toMatch(/[ğışĞİŞ]|\*\*/);
        expect(text.length, `${section}: ${index}`).toBeGreaterThan(10);
      }
    }
  });

  it('are picked by language', () => {
    expect(ruleText('conditions', 'prone', 'en')).not.toBe(ruleText('conditions', 'prone'));
    expect(ruleText('conditions', 'prone')).toBe(ruleText('conditions', 'prone', 'tr'));
  });

  it('keep a curse from the player who reads about the item', () => {
    const cursed = loadSrd('magic-items').filter((entry) => findMagicItem(entry.index) && /\bCurse\. /.test(JSON.stringify(entry.desc)));
    expect(cursed.length).toBeGreaterThan(3);
    for (const { index } of cursed) {
      expect(ruleText('magic-items', index, 'en'), index).not.toMatch(/curse/i);
      expect(ruleText('magic-items', index, 'tr'), index).not.toMatch(/lanet|curse/i);
    }
  });

  it('turn tables into plain lines', () => {
    expect(plainText('**Omens**\n| Omen | Result |\n|---|---|\n| Weal | Good |\n  After.')).toBe('Omens\nOmen: Result\nWeal: Good\nAfter.');
  });
});
