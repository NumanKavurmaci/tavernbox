import { DEFAULT_TABLE_SETTINGS, TableSettingsSchema } from '@dnd/shared';
import { describe, expect, it } from 'vitest';
import { CATEGORIES, METHODS, chosen, settingsOf, type Choice } from './tableSettings.ts';

const all = CATEGORIES.flatMap(({ settings }) => settings);
const choices = all.filter((one): one is Choice => one !== METHODS);
const shape: Record<string, { safeParse: (value: unknown) => { success: boolean } }> = TableSettingsSchema.shape;

describe('the table settings by category', () => {
  it('has a place for every setting, and one only', () => {
    // Who the Game Master is, is asked apart from them.
    const wanted = Object.keys(TableSettingsSchema.shape).filter((key) => key !== 'gm');
    expect(all.map(({ key }) => key).sort()).toEqual(wanted.sort());
  });

  it('offers only answers the server takes, the default one among them', () => {
    for (const { key, options } of choices) {
      for (const { value } of options) expect(shape[key]!.safeParse(value).success, `${key}: ${value}`).toBe(true);
      expect(options.map(({ value }) => value), key).toContain(DEFAULT_TABLE_SETTINGS[key]);
    }
  });

  it('says of every rule where it comes from, and nothing of what is no rule', () => {
    for (const { key, book, options } of choices) expect(options.map(({ rule }) => rule !== undefined), key).toEqual(options.map(() => book !== null));
    expect(choices.filter(({ book }) => book === null).map(({ key }) => key)).toEqual(['rollTimeoutSeconds', 'gameSpeed', 'voices', 'gmTurnLimit', 'gmCancel', 'gmSpendLimit', 'gmTurnsPerDay']);
  });

  it('names the rulebooks by the answer that was picked', () => {
    const ruleOf = (key: string, change = {}) => chosen(choices.find((one) => one.key === key)!, { ...DEFAULT_TABLE_SETTINGS, ...change }).rule;
    expect(ruleOf('longRests')).toBe('2024');
    expect(ruleOf('longRests', { longRests: 'anytime' })).toBe('house');
    expect(ruleOf('spellComponents')).toBe('house');
    expect(ruleOf('spellComponents', { spellComponents: true })).toBe('both');
    expect(ruleOf('highGround')).toBe('house');
  });

  it('asks who plays the enemies only where a player is the Game Master', () => {
    const combat = CATEGORIES.find(({ id }) => id === 'combat')!;
    const keys = (gm: 'ai' | 'player') => settingsOf(combat, { ...DEFAULT_TABLE_SETTINGS, gm }).map(({ key }) => key);
    expect(keys('player')).toContain('enemies');
    expect(keys('ai')).not.toContain('enemies');
  });
});
