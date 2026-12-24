import { describe, expect, it } from 'vitest';
import { suggestionsFor } from './suggestions.ts';

const party = [{ id: 'lira', name: 'Lira' }, { id: 'isik', name: 'Işık' }];
const options = ['Kapıyı aç', 'Lira: kilidi incele', 'IŞIK: ilahiyi mırıldan', 'Muhtar: geri dön de'];
const shown = (characterId: string | null, played: string[]) => suggestionsFor(options, party, characterId, new Set(played), 'tr');

describe('whom an option is for', () => {
  it('gives a player the ones for everyone and for their own character, without the name', () => {
    expect(shown('lira', ['lira', 'isik'])).toEqual({ actions: ['Kilidi incele', 'Kapıyı aç', 'Muhtar: geri dön de'], mine: 1 });
    expect(shown('isik', ['lira', 'isik'])).toEqual({ actions: ['İlahiyi mırıldan', 'Kapıyı aç', 'Muhtar: geri dön de'], mine: 1 });
    expect(shown(null, ['lira', 'isik'])).toEqual({ actions: ['Kapıyı aç', 'Muhtar: geri dön de'], mine: 0 });
  });

  it('shows all of them what is for a character nobody plays', () => {
    expect(shown('lira', ['lira'])).toEqual({ actions: ['Kilidi incele', 'Kapıyı aç', 'IŞIK: ilahiyi mırıldan', 'Muhtar: geri dön de'], mine: 1 });
  });

  it('shows nobody more than four', () => {
    const many = ['Lira: bir', 'Lira: iki', 'Lira: üç', 'Lira: dört', 'a1', 'a2', 'a3'];
    expect(suggestionsFor(many, party, 'lira', new Set(['lira']), 'tr')).toEqual({ actions: ['Bir', 'İki', 'Üç', 'a1'], mine: 3 });
  });
});
