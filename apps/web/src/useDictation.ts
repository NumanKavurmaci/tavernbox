import { useCallback, useEffect, useRef, useState } from 'react';
import { t } from './i18n.ts';

// The browser's own speech recognition (Web Speech API). Chrome and Safari expose it,
// Chrome under a webkit prefix; Firefox does not. The browser decides where the audio
// is processed, which can be a remote service. It needs HTTPS or localhost.

interface RecognitionResult {
  readonly length: number;
  readonly [index: number]: { readonly transcript: string };
}

interface RecognitionEvent {
  readonly results: { readonly length: number; readonly [index: number]: RecognitionResult };
}

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: { readonly error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type RecognitionConstructor = new () => Recognition;

function recognitionConstructor(): RecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const scope = window as unknown as {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

const ERRORS: Record<string, string> = {
  'not-allowed': t('Mikrofon izni verilmedi. Tarayıcının adres çubuğundan izin verebilirsin.'),
  'service-not-allowed': t('Bu tarayıcıda konuşma tanıma kapalı.'),
  'audio-capture': t('Mikrofon bulunamadı.'),
  'no-speech': t('Ses duyulmadı. Tekrar dene.'),
  network: t('Konuşma tanıma servisine ulaşılamadı.'),
  'language-not-supported': t('Bu tarayıcı Türkçe konuşma tanımayı desteklemiyor.'),
};

/** How long the last words may take to arrive once the player is done, in milliseconds. */
const LAST_WORDS = 1500;
/** Safari can go deaf without an error or an end; after this long without a word it is given up on. */
const DEAF = 15_000;

const isAndroid = (): boolean => typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);

const bare = (text: string): string => text.toLocaleLowerCase('tr').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const joined = (before: string, after: string): string => [before.trim(), after.trim()].filter(Boolean).join(' ');

/**
 * The words of one recognition session. Some Android browsers do not send the next piece but the
 * whole sentence again, a little longer each time; there a result that repeats what is already
 * known takes its place. Elsewhere a repeated word was really said twice.
 */
export function wordsOf(results: RecognitionEvent['results'], repeats: boolean): string {
  let words = '';
  for (let index = 0; index < results.length; index += 1) {
    const piece = results[index]?.[0]?.transcript ?? '';
    if (!repeats) words += piece;
    else if (piece.trim()) words = bare(piece).startsWith(bare(words)) ? piece : joined(words, piece);
  }
  return words.trim();
}

export interface Dictating {
  /** The player is done talking: the last words may still arrive. */
  finish(): void;
  /** Nothing more is wanted: whatever arrives after this is ignored. */
  drop(): void;
}

interface Listener {
  lang: string;
  android: boolean;
  /** Everything heard so far, including words that may still change. */
  onTranscript(transcript: string): void;
  /** Called exactly once, also when the browser never says that it ended. */
  onEnd(error: string | null): void;
}

/**
 * Listens until the player is done or falls silent. On Android a session ends at the first pause,
 * so another follows it for as long as each one hears something. On an iPhone one session is all
 * there is: cutting a session short there can leave the next ones deaf.
 */
export function dictate(Constructor: RecognitionConstructor, { lang, android, onTranscript, onEnd }: Listener): Dictating {
  let recognition: Recognition | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let before = '';
  let finishing = false;
  let over = false;

  const end = (error: string | null) => {
    if (over) return;
    over = true;
    clearTimeout(timer);
    onEnd(error);
  };
  const drop = () => {
    if (over) return;
    end(null);
    recognition?.abort();
  };
  const giveUpAfter = (delay: number, error: string | null) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      end(error);
      recognition?.abort();
    }, delay);
  };

  const listen = () => {
    const session = new Constructor();
    let heard = '';
    let failure: string | null = null;
    const waitForWords = () => {
      if (!over && !finishing) giveUpAfter(DEAF, joined(before, heard) ? null : 'no-speech');
    };
    session.lang = lang;
    session.continuous = false;
    session.interimResults = true;
    session.onstart = waitForWords;
    session.onresult = (event) => {
      if (over) return;
      heard = wordsOf(event.results, android);
      waitForWords();
      onTranscript(joined(before, heard));
    };
    session.onerror = (event) => {
      failure = event.error;
    };
    session.onend = () => {
      if (over) return;
      before = joined(before, heard);
      const quiet = failure === null || failure === 'no-speech' || failure === 'aborted';
      if (!quiet) return end(failure);
      if (finishing || failure === 'aborted') return end(null);
      if (!heard) return end(before ? null : 'no-speech');
      if (!android) return end(null);
      try {
        listen();
      } catch {
        end(null);
      }
    };
    recognition = session;
    session.start();
  };
  listen();

  return {
    finish: () => {
      if (over || finishing) return;
      finishing = true;
      giveUpAfter(LAST_WORDS, null);
      recognition?.stop();
    },
    drop,
  };
}

export interface Dictation {
  /** False when the browser has no speech recognition at all. */
  supported: boolean;
  listening: boolean;
  error: string | null;
  start(): void;
  /** Ends listening, keeping the words still on their way. */
  stop(): void;
  /** Ends listening at once; words still on their way are lost. */
  drop(): void;
}

/** Speech to text. `onTranscript` receives everything heard since `start`, including words that may still change. */
export function useDictation(lang: string, onTranscript: (transcript: string) => void): Dictation {
  const [supported] = useState(() => recognitionConstructor() !== null);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const currentRef = useRef<Dictating | null>(null);
  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;

  const stop = useCallback(() => currentRef.current?.finish(), []);
  const drop = useCallback(() => currentRef.current?.drop(), []);

  const start = useCallback(() => {
    const Constructor = recognitionConstructor();
    if (!Constructor || currentRef.current) return;
    if (!window.isSecureContext) {
      setError(t('Sesle yazma yalnızca https ile başlayan adreste çalışır. Oyunu davet linkinden aç.'));
      return;
    }
    setError(null);
    try {
      currentRef.current = dictate(Constructor, {
        lang,
        android: isAndroid(),
        onTranscript: (transcript) => onTranscriptRef.current(transcript),
        onEnd: (failure) => {
          currentRef.current = null;
          setListening(false);
          if (failure !== null) setError(ERRORS[failure] ?? t('Konuşma tanıma başarısız oldu.'));
        },
      });
    } catch {
      setError(t('Konuşma tanıma başlatılamadı.'));
      return;
    }
    setListening(true);
  }, [lang]);

  // Leaving the screen, or the browser itself, must not keep the microphone open.
  useEffect(() => {
    const onHidden = () => {
      if (document.visibilityState === 'hidden') drop();
    };
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      document.removeEventListener('visibilitychange', onHidden);
      drop();
    };
  }, [drop]);

  return { supported, listening, error, start, stop, drop };
}
