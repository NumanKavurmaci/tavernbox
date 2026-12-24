import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dictate, wordsOf } from './useDictation.ts';

const results = (...pieces: string[]) => pieces.map((transcript) => [{ transcript }]);

/** A browser's recogniser, driven by hand. */
class Fake {
  static all: Fake[] = [];
  lang = '';
  continuous = true;
  interimResults = false;
  onstart: (() => void) | null = null;
  onresult: ((event: { readonly results: Parameters<typeof wordsOf>[0] }) => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  start = vi.fn(() => this.onstart?.());
  stop = vi.fn();
  abort = vi.fn();
  constructor() {
    Fake.all.push(this);
  }
  say(...pieces: string[]) {
    this.onresult?.({ results: results(...pieces) });
  }
}

function listen(android: boolean) {
  const heard: string[] = [];
  const onEnd = vi.fn();
  const dictating = dictate(Fake, { lang: 'tr-TR', android, onTranscript: (words) => heard.push(words), onEnd });
  return { dictating, heard, onEnd, session: (index = 0) => Fake.all[index] as Fake };
}

beforeEach(() => {
  Fake.all = [];
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('wordsOf', () => {
  it('takes the longest telling where the browser repeats the sentence', () => {
    expect(wordsOf(results('kapıyı', 'Kapıyı yavaşça', 'kapıyı yavaşça açıyorum'), true)).toBe('kapıyı yavaşça açıyorum');
  });
  it('joins pieces that do not repeat', () => {
    expect(wordsOf(results('kapıyı açıyorum', 'içeri bakıyorum'), true)).toBe('kapıyı açıyorum içeri bakıyorum');
    expect(wordsOf(results('hayır', ' hayır'), false)).toBe('hayır hayır');
  });
});

describe('dictate', () => {
  it('keeps listening through a pause on Android, until nothing more is said', () => {
    const { heard, onEnd, session } = listen(true);
    session().say('kapıyı açıyorum');
    session().onend?.();
    session(1).say('içeri bakıyorum');
    session(1).onend?.();
    expect(heard.at(-1)).toBe('kapıyı açıyorum içeri bakıyorum');
    expect(onEnd).not.toHaveBeenCalled();
    session(2).onerror?.({ error: 'no-speech' });
    session(2).onend?.();
    expect(onEnd.mock.calls).toEqual([[null]]);
    expect(Fake.all).toHaveLength(3);
  });

  it('is one session elsewhere', () => {
    const { onEnd, session } = listen(false);
    session().say('merhaba');
    session().onend?.();
    expect(onEnd.mock.calls).toEqual([[null]]);
    expect(Fake.all).toHaveLength(1);
  });

  it('ignores what arrives after the message was sent', () => {
    const { dictating, heard, onEnd, session } = listen(true);
    session().say('kapıyı');
    dictating.drop();
    session().say('kapıyı açıyorum');
    session().onend?.();
    expect(heard).toEqual(['kapıyı']);
    expect(session().abort).toHaveBeenCalled();
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(Fake.all).toHaveLength(1);
  });

  it('takes the last words after the player is done, and does not wait for an end that never comes', () => {
    const { dictating, heard, onEnd, session } = listen(true);
    dictating.finish();
    session().say('kapıyı açıyorum');
    expect(heard).toEqual(['kapıyı açıyorum']);
    expect(onEnd).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1500);
    expect(onEnd.mock.calls).toEqual([[null]]);
  });

  it('gives up on a browser that hears nothing and says nothing', () => {
    const { onEnd } = listen(false);
    vi.advanceTimersByTime(15_000);
    expect(onEnd.mock.calls).toEqual([['no-speech']]);
  });

  it('passes on a real failure without trying again', () => {
    const { onEnd, session } = listen(true);
    session().say('kapıyı');
    session().onerror?.({ error: 'network' });
    session().onend?.();
    expect(onEnd.mock.calls).toEqual([['network']]);
    expect(Fake.all).toHaveLength(1);
  });
});
