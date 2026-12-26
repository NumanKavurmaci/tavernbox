import { describe, expect, it } from 'vitest';
import en from '../en/glossary.json' with { type: 'json' };
import trCore from '../tr/core.json' with { type: 'json' };
import tr from '../tr/glossary.json' with { type: 'json' };
import { featsOfType } from './index.ts';
import { termReader } from './terms.ts';

const terms = (read: ReturnType<typeof termReader>, text: string) => read(text).flatMap(({ text: words, term }) => (term ? [[words, term]] : []));

describe('rules terms in a text', () => {
  const turkish = termReader(tr);
  const english = termReader(en);

  it('holds the same terms in both languages', () => {
    expect(Object.keys(tr)).toEqual(Object.keys(en));
  });

  it('finds every term by its own name', () => {
    for (const [read, glossary] of [[turkish, tr], [english, en]] as const) {
      for (const [id, { name }] of Object.entries(glossary)) expect(terms(read, `x ${name}, y`), id).toEqual([[name, id]]);
    }
  });

  it('finds them with Turkish endings, the longest first', () => {
    expect(terms(turkish, 'Çeviklik Kurtarma Atışlarını Avantajla atarsın.')).toEqual([
      ['Çeviklik', 'dexterity'],
      ['Kurtarma Atışlarını', 'saving-throw'],
      ['Avantajla', 'advantage'],
    ]);
    expect(terms(turkish, 'Geçici Sağlık Puanın, Zırh Sınıfına ve Ateş hasarına Direncin olur; Büyü Hanesini harcar.').map(([, id]) => id)).toEqual(['temporary-hit-points', 'armor-class', 'fire', 'resistance', 'spell-slot']);
    expect(terms(turkish, 'Bonus Aksiyonunla Rage’e girersin.').map(([, id]) => id)).toEqual(['bonus-action', 'rage']);
  });

  it('tells armor from the weapon property of the same name', () => {
    expect(terms(turkish, 'Hafif Zırh, Orta Zırh ya da ağır zırh giyerken Ağır bir silah tutarsın.').map(([, id]) => id)).toEqual(['light-armor', 'medium-armor', 'heavy-armor', 'heavy']);
    expect(terms(turkish, 'Hafif, orta boy bir çanta.')).toEqual([]);
    expect(terms(turkish, 'Fırlatılabilir bir silahı atarsın.').map(([, id]) => id)).toEqual(['thrown']);
  });

  it('marks the terms of every Fighting Style', () => {
    const marked = Object.fromEntries(featsOfType('fighting-style').map(({ index }) => [index, terms(turkish, trCore.feats[index as keyof typeof trCore.feats]).map(([, id]) => id)]));
    expect(marked).toEqual({
      archery: ['ranged-weapon', 'attack-roll'],
      defense: ['light-armor', 'medium-armor', 'heavy-armor', 'armor-class'],
      'great-weapon-fighting': ['melee-weapon', 'damage-roll', 'two-handed', 'versatile'],
      'two-weapon-fighting': ['light', 'damage-roll', 'ability-modifier'],
      dueling: ['melee-weapon', 'damage-roll', 'shield-armor'],
      protection: ['shield-armor', 'reaction', 'disadvantage'],
      interception: ['reaction', 'proficiency-bonus', 'shield-armor', 'simple-weapon', 'martial-weapon'],
      'thrown-weapon-fighting': ['thrown', 'damage-roll'],
      'unarmed-fighting': ['unarmed-strike', 'ability-modifier', 'bludgeoning', 'shield-armor', 'grappled', 'bludgeoning'],
    });
  });

  it('leaves ordinary words alone and loses no text', () => {
    const text = 'Güç toplarsın. Ateş hasarı alırsın. Körük ve hafif bir ses; Kör olur.';
    expect(terms(turkish, text).map(([, id]) => id)).toEqual(['fire', 'blinded']);
    expect(turkish(text).map((piece) => piece.text).join('')).toBe(text);
  });
});
