import { describe, expect, it } from 'vitest';
import en from '../en/glossary.json' with { type: 'json' };
import tr from '../tr/glossary.json' with { type: 'json' };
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

  it('leaves ordinary words alone and loses no text', () => {
    const text = 'Güç toplarsın. Ateş hasarı alırsın. Körük ve hafif bir ses; Kör olur.';
    expect(terms(turkish, text).map(([, id]) => id)).toEqual(['fire', 'blinded']);
    expect(turkish(text).map((piece) => piece.text).join('')).toBe(text);
  });
});
