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

export interface Dictation {
  /** False when the browser has no speech recognition at all. */
  supported: boolean;
  listening: boolean;
  error: string | null;
  start(): void;
  stop(): void;
}

/**
 * Speech to text for one utterance at a time: recognition ends by itself after a pause.
 * `onTranscript` receives everything heard since `start`, including words that may still change.
 */
export function useDictation(lang: string, onTranscript: (transcript: string) => void): Dictation {
  const [supported] = useState(() => recognitionConstructor() !== null);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recognitionRef = useRef<Recognition | null>(null);
  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;

  const stop = useCallback(() => {
    recognitionRef.current?.stop();
  }, []);

  const start = useCallback(() => {
    const Constructor = recognitionConstructor();
    if (!Constructor || recognitionRef.current) return;
    const recognition = new Constructor();
    recognition.lang = lang;
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.onresult = (event) => {
      let transcript = '';
      for (let index = 0; index < event.results.length; index += 1) {
        transcript += event.results[index]?.[0]?.transcript ?? '';
      }
      onTranscriptRef.current(transcript);
    };
    recognition.onerror = (event) => {
      if (event.error !== 'aborted') setError(ERRORS[event.error] ?? t('Konuşma tanıma başarısız oldu.'));
    };
    recognition.onend = () => {
      if (recognitionRef.current === recognition) recognitionRef.current = null;
      setListening(false);
    };
    setError(null);
    try {
      recognition.start();
    } catch {
      setError(t('Konuşma tanıma başlatılamadı.'));
      return;
    }
    recognitionRef.current = recognition;
    setListening(true);
  }, [lang]);

  // Leaving the screen must not keep the microphone open.
  useEffect(
    () => () => {
      const recognition = recognitionRef.current;
      recognitionRef.current = null;
      recognition?.abort();
    },
    [],
  );

  return { supported, listening, error, start, stop };
}
