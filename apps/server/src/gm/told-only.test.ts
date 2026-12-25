import { describe, expect, it } from 'vitest';
import { withoutTwins } from './told-only.ts';

describe('withoutTwins', () => {
  it('keeps one of two options that say the same', () => {
    const options = ['Kırık Kürek hanına girmek', 'Kırık Kürek hanına girin', 'Kırık Kürek hanından çıkmak', 'Muhtarla konuşmak'];
    expect(withoutTwins(options, 'tr')).toEqual([options[0], options[2], options[3]]);
  });

  it('does not offer what has just been done', () => {
    expect(withoutTwins(["Kürsü'deki kitaba yaklaşın", 'Kürsüdeki kitaba yaklaşmak', 'Kuyuya bakmak'], 'tr', ['Kuyuya bakın'])).toEqual(["Kürsü'deki kitaba yaklaşın"]);
    expect(withoutTwins(['İskeledeki ayak izlerini inceleyin', 'İskeledeki inciyi almak'], 'tr', ['İskeledeki ıslak ayak izlerini incelemek için oraya gidiyorum.'])).toEqual(['İskeledeki inciyi almak']);
  });

  it('keeps options that differ in more than an ending', () => {
    const options = ['Go left', 'Go right', 'Look at the door', 'Look at the desk'];
    expect(withoutTwins(options, 'en')).toEqual(options);
  });
});
