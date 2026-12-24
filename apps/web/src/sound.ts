import { currentLook, isSilent, type SoundKind } from './appearance.ts';

/**
 * The small sounds of the table. All of them are made here out of tones and noise, so there is no
 * file to load and nobody else's recording among them.
 */

type Context = BaseAudioContext;
interface Tone {
  from: number;
  to?: number;
  ms: number;
  gain: number;
  type?: OscillatorType;
  /** Milliseconds after the start of the sound. */
  at?: number;
}
interface Noise {
  from: number;
  to?: number;
  ms: number;
  gain: number;
  type?: BiquadFilterType;
  q?: number;
  at?: number;
}

let hiss: { rate: number; samples: Float32Array<ArrayBuffer> } | null = null;
function hissOf(context: Context): AudioBuffer {
  if (hiss?.rate !== context.sampleRate) {
    const samples = new Float32Array(context.sampleRate);
    for (let index = 0; index < samples.length; index += 1) samples[index] = Math.random() * 2 - 1;
    hiss = { rate: context.sampleRate, samples };
  }
  const buffer = context.createBuffer(1, hiss.samples.length, context.sampleRate);
  buffer.copyToChannel(hiss.samples, 0);
  return buffer;
}

/** Comes at once and dies away. */
function fading(context: Context, out: AudioNode, start: number, seconds: number, gain: number): GainNode {
  const volume = context.createGain();
  volume.gain.setValueAtTime(0.0001, start);
  volume.gain.exponentialRampToValueAtTime(gain, start + 0.006);
  volume.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  volume.connect(out);
  return volume;
}

function tone(context: Context, out: AudioNode, now: number, { from, to = from, ms, gain, type = 'sine', at = 0 }: Tone): void {
  const [start, seconds] = [now + at / 1000, ms / 1000];
  const voice = context.createOscillator();
  voice.type = type;
  voice.frequency.setValueAtTime(from, start);
  voice.frequency.exponentialRampToValueAtTime(to, start + seconds);
  voice.connect(fading(context, out, start, seconds, gain));
  voice.start(start);
  voice.stop(start + seconds);
}

function noise(context: Context, out: AudioNode, now: number, { from, to = from, ms, gain, type = 'bandpass', q = 1, at = 0 }: Noise): void {
  const [start, seconds] = [now + at / 1000, ms / 1000];
  const source = context.createBufferSource();
  source.buffer = hissOf(context);
  source.loop = true;
  const filter = context.createBiquadFilter();
  filter.type = type;
  filter.Q.value = q;
  filter.frequency.setValueAtTime(from, start);
  filter.frequency.exponentialRampToValueAtTime(to, start + seconds);
  source.connect(filter).connect(fading(context, out, start, seconds, gain));
  source.start(start, Math.random() * 0.5);
  source.stop(start + seconds);
}

const bells = (notes: readonly number[], step: number, ms: number, gain: number): Tone[] =>
  notes.flatMap((from, index) => [
    { from, ms, gain: gain * 1.5, at: index * step },
    { from: from * 2.01, ms: ms * 0.6, gain: gain * 0.4, at: index * step },
  ]);

const SOUNDS = {
  dice: { noises: [0, 95, 170, 290, 370, 520, 640].map((at, index) => ({ from: 2600 - index * 130, ms: 45, gain: 2.4 - index * 0.22, q: 3, at })) },
  swing: { noises: [{ from: 700, to: 2200, ms: 190, gain: 1.1, q: 1.4 }] },
  shot: { tones: [{ from: 210, to: 120, ms: 130, gain: 0.25, type: 'triangle' }], noises: [{ from: 3200, to: 1300, ms: 260, gain: 0.16, q: 2, at: 30 }] },
  hit: { tones: [{ from: 170, to: 55, ms: 170, gain: 0.7 }], noises: [{ from: 1500, to: 400, ms: 110, gain: 0.45, type: 'lowpass' }] },
  // Steel sings, the blow lands twice as deep as any other, and a chord rises out of it.
  critical: {
    tones: [
      { from: 2350, to: 3300, ms: 170, gain: 0.07, type: 'triangle' },
      { from: 230, to: 36, ms: 620, gain: 0.95, at: 110 },
      { from: 115, to: 48, ms: 420, gain: 0.45, type: 'triangle', at: 125 },
      ...bells([659, 988, 1319], 55, 620, 0.09).map((one) => ({ ...one, at: one.at! + 170 })),
    ],
    noises: [
      { from: 3000, to: 7500, ms: 150, gain: 0.16, q: 1.5 },
      { from: 4200, to: 220, ms: 340, gain: 0.8, type: 'lowpass', at: 110 },
      { from: 900, to: 300, ms: 200, gain: 0.3, q: 2, at: 230 },
    ],
  },
  crumble: { tones: [{ from: 140, to: 45, ms: 420, gain: 0.3, type: 'triangle' }], noises: [0, 70, 125, 210, 280, 390, 520].map((at, index) => ({ from: 1900 - index * 170, to: 700, ms: 90, gain: 0.8 - index * 0.09, q: 1.6, at })) },
  miss: { noises: [{ from: 1700, to: 500, ms: 240, gain: 0.8, q: 1.2 }] },
  flame: { tones: [{ from: 95, to: 48, ms: 420, gain: 0.35 }], noises: [{ from: 350, to: 1500, ms: 520, gain: 0.5, type: 'lowpass' }] },
  frost: { tones: bells([1960, 2637, 3136], 55, 300, 0.1), noises: [{ from: 6500, to: 3800, ms: 240, gain: 0.1, type: 'highpass' }] },
  spark: { tones: [{ from: 120, to: 60, ms: 260, gain: 0.18, type: 'sawtooth' }], noises: [0, 45, 80, 150, 190].map((at) => ({ from: 4200, to: 1500, ms: 55, gain: 0.36, q: 0.8, at })) },
  acid: { noises: [{ from: 2500, to: 900, ms: 380, gain: 0.2, q: 2 }], tones: [0, 90, 200].map((at) => ({ from: 260, to: 520, ms: 80, gain: 0.16, at })) },
  dark: { tones: [{ from: 165, to: 82, ms: 520, gain: 0.3, type: 'triangle' }, { from: 175, to: 78, ms: 520, gain: 0.22, type: 'triangle' }] },
  light: { tones: bells([784, 1175, 1568], 60, 420, 0.13) },
  heal: { tones: bells([523, 659, 784, 1047], 80, 460, 0.13) },
  loot: { tones: bells([1319, 1976], 75, 330, 0.15) },
  start: { tones: [{ from: 105, to: 52, ms: 300, gain: 0.8 }, { from: 105, to: 52, ms: 420, gain: 0.8, at: 260 }, { from: 196, ms: 700, gain: 0.12, type: 'triangle', at: 260 }, { from: 294, ms: 700, gain: 0.1, type: 'triangle', at: 260 }], noises: [0, 260].map((at) => ({ from: 700, to: 160, ms: 130, gain: 0.3, type: 'lowpass' as const, at })) },
  win: { tones: bells([523, 659, 784, 1047, 1319], 110, 620, 0.15) },
  lose: { tones: [392, 349, 311, 262].map((from, index) => ({ from, ms: 520, gain: 0.2, type: 'triangle' as const, at: index * 190 })) },
} satisfies Record<string, { tones?: Tone[]; noises?: Noise[] }>;

export type SoundName = keyof typeof SOUNDS;
export const SOUND_NAMES = Object.keys(SOUNDS) as SoundName[];

const KINDS: Readonly<Record<SoundName, SoundKind>> = {
  dice: 'dice',
  swing: 'blow',
  shot: 'blow',
  hit: 'blow',
  critical: 'blow',
  crumble: 'blow',
  miss: 'blow',
  flame: 'spell',
  frost: 'spell',
  spark: 'spell',
  acid: 'spell',
  dark: 'spell',
  light: 'spell',
  heal: 'spell',
  loot: 'event',
  start: 'event',
  win: 'event',
  lose: 'event',
};

/** What magic sounds like, by the damage it deals. */
const MAGIC: Readonly<Record<string, SoundName>> = {
  fire: 'flame',
  cold: 'frost',
  lightning: 'spark',
  thunder: 'spark',
  acid: 'acid',
  poison: 'acid',
  necrotic: 'dark',
  psychic: 'dark',
  force: 'dark',
  radiant: 'light',
};
export const magicSound = (damage: string | undefined): SoundName => MAGIC[damage ?? ''] ?? 'light';

export function render(name: SoundName, context: Context, out: AudioNode, now: number): void {
  const { tones = [], noises = [] }: { tones?: Tone[]; noises?: Noise[] } = SOUNDS[name];
  for (const one of tones) tone(context, out, now, one);
  for (const one of noises) noise(context, out, now, one);
}

let live: { context: AudioContext; out: GainNode; kinds: Record<SoundKind, GainNode> } | null = null;
const last = new Map<SoundName, number>();

// A browser lets a page be heard only once somebody has touched it.
function wake(): void {
  if (isSilent(currentLook()) || typeof AudioContext === 'undefined') return;
  if (!live) {
    const context = new AudioContext();
    const out = context.createGain();
    out.connect(context.destination);
    const kind = () => {
      const gain = context.createGain();
      gain.connect(out);
      return gain;
    };
    live = { context, out, kinds: { dice: kind(), blow: kind(), spell: kind(), event: kind() } };
  }
  if (live.context.state !== 'running') live.context.resume().catch(() => {});
}
window.addEventListener('pointerdown', wake, { passive: true });
window.addEventListener('keydown', wake);

/** Plays a sound `after` milliseconds from now, when this device wants to hear any and somebody is looking. */
export function playSound(name: SoundName, after = 0): void {
  const look = currentLook();
  const kind = KINDS[name];
  if (isSilent(look) || look.mix[kind] === 0 || !live || live.context.state !== 'running' || document.visibilityState === 'hidden') return;
  const { context, out, kinds } = live;
  const at = context.currentTime + after / 1000;
  // Several of the same at one moment are one.
  if (Math.abs(at - (last.get(name) ?? -1)) < 0.06) return;
  last.set(name, at);
  out.gain.value = (look.sound / 100) * 0.55;
  kinds[kind].gain.value = look.mix[kind] / 100;
  render(name, context, kinds[kind], at);
}

/** Plays a sound on the press that asked for it, even if that press is what first lets this page be heard. */
export async function trySound(name: SoundName): Promise<void> {
  wake();
  await live?.context.resume().catch(() => {});
  playSound(name);
}
