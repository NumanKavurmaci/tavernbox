import { describe, expect, it } from 'vitest';
import { askedTrigger } from './local-guard.ts';

const AXES = "Şafakta, Selcen'in adamları fidanları sökmeye geldiğinde; ya da grup Selcen'in teklifini açıkça reddettikten sonra.";

describe('what of a scene sentence a line can bring about', () => {
  it('leaves the dawn out and waits for a no where refusing is all that is left', () => {
    expect(askedTrigger(AXES, "Cemre'yi takip ederek kütüğün altına gitmek")).toBeUndefined();
    for (const line of ['Hayır, bu işi yapmayacağız.', 'Teklifinizi kabul etmiyoruz.', 'Selcen, seni reddediyoruz.']) expect(askedTrigger(AXES, line)).toBe("grup Selcen'in teklifini açıkça reddettikten sonra.");
    expect(askedTrigger("At dawn, when her men come; or after the party has openly refused Selcen's offer.", "We won't do it.")).toBe("after the party has openly refused Selcen's offer.");
  });

  it('leaves a sentence with other ways in it alone', () => {
    const many = 'Grup ambarda yakalanırsa, askerlerden birini kaçırırsa ya da Turgay Bey\'i açıkça reddederse.';
    expect(askedTrigger(many, 'ambara giriyoruz')).toBe(many);
    expect(askedTrigger('Grup korunun kalbine vardığında.', 'korunun kalbine yürüyoruz')).toBe('Grup korunun kalbine vardığında.');
  });
});
