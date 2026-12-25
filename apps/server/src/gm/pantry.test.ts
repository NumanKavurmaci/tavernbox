import { describe, expect, it } from 'vitest';
import { storesAsked } from './pantry.ts';

describe('storesAsked', () => {
  it('tells a question about the stores from shopping', () => {
    expect(storesAsked('Kilerde ne kadar yemeğimiz ve yakacağımız kaldı?')).toBe(true);
    expect(storesAsked('Şimdi kaç yemek ve kaç yakacak kaldı?')).toBe(true);
    expect(storesAsked('How much food do we have?')).toBe(true);
    expect(storesAsked('Münire, yemek satıyor musun?')).toBe(false);
    expect(storesAsked('Bu halat ne kadar?')).toBe(false);
  });
});
