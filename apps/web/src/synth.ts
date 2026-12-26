/** Makes sounds out of tones and noise: a recipe says which, and when. */

type Context = BaseAudioContext;
export interface Tone {
  from: number;
  to?: number;
  ms: number;
  gain: number;
  type?: OscillatorType;
  /** Milliseconds after the start of the sound. */
  at?: number;
  /** It swells for so many milliseconds instead of coming at once. */
  rise?: number;
  /** It trembles: how many times a second, and how far, as a part of its pitch. */
  wobble?: readonly [number, number];
  /** It comes out of a throat: only the notes around this one are let through, and it opens or closes to the second. */
  mouth?: readonly [number, number];
}
export interface Noise {
  from: number;
  to?: number;
  ms: number;
  gain: number;
  type?: BiquadFilterType;
  q?: number;
  at?: number;
  rise?: number;
}
export interface Recipe {
  tones?: readonly Tone[];
  noises?: readonly Noise[];
  /** How much of it comes back from the walls, 0 to 1. */
  echo?: number;
  /** Makes one recipe as loud as the others. */
  level?: number;
}

/** The same sound for ears that a sudden or a sharp one hurts: everything swells, and hisses, cracks and trembling step back. */
export function soften({ tones = [], noises = [], ...rest }: Recipe): Recipe {
  return {
    ...rest,
    tones: tones.map(({ wobble, ...one }) => ({ ...one, ms: Math.max(one.ms, 160), rise: Math.max(one.rise ?? 0, 70), gain: one.gain * 0.7, ...(wobble ? { wobble: [Math.min(wobble[0], 6), wobble[1] * 0.4] as const } : {}) })),
    noises: noises.map((one) => ({ ...one, ms: Math.max(one.ms, 160), rise: Math.max(one.rise ?? 0, 70), gain: one.gain * (one.type === 'lowpass' ? 0.45 : 0.35) })),
  };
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

/** Comes at once, or swells, and dies away. */
function fading(context: Context, out: AudioNode, start: number, seconds: number, gain: number, rise = 6): GainNode {
  const volume = context.createGain();
  volume.gain.setValueAtTime(0.0001, start);
  volume.gain.exponentialRampToValueAtTime(gain, start + Math.min(rise / 1000, seconds * 0.9));
  volume.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  volume.connect(out);
  return volume;
}

function tone(context: Context, out: AudioNode, now: number, { from, to = from, ms, gain, type = 'sine', at = 0, rise, wobble, mouth }: Tone, pitch = 1): void {
  const [start, seconds] = [now + at / 1000, ms / 1000];
  const voice = context.createOscillator();
  voice.type = type;
  voice.frequency.setValueAtTime(from * pitch, start);
  voice.frequency.exponentialRampToValueAtTime(to * pitch, start + seconds);
  const heard = fading(context, out, start, seconds, gain, rise);
  if (mouth) {
    const throat = context.createBiquadFilter();
    throat.type = 'bandpass';
    throat.Q.value = 1.4;
    throat.frequency.setValueAtTime(mouth[0] * pitch, start);
    throat.frequency.exponentialRampToValueAtTime(mouth[1] * pitch, start + seconds);
    voice.connect(throat).connect(heard);
  } else voice.connect(heard);
  if (wobble) {
    const [hand, depth] = [context.createOscillator(), context.createGain()];
    hand.frequency.value = wobble[0];
    depth.gain.value = from * pitch * wobble[1];
    hand.connect(depth).connect(voice.frequency);
    hand.start(start);
    hand.stop(start + seconds);
  }
  voice.start(start);
  voice.stop(start + seconds);
}

function noise(context: Context, out: AudioNode, now: number, { from, to = from, ms, gain, type = 'bandpass', q = 1, at = 0, rise }: Noise, pitch = 1): void {
  const [start, seconds] = [now + at / 1000, ms / 1000];
  const source = context.createBufferSource();
  source.buffer = hissOf(context);
  source.loop = true;
  const filter = context.createBiquadFilter();
  filter.type = type;
  filter.Q.value = q;
  filter.frequency.setValueAtTime(from * pitch, start);
  filter.frequency.exponentialRampToValueAtTime(to * pitch, start + seconds);
  source.connect(filter).connect(fading(context, out, start, seconds, gain, rise));
  source.start(start, Math.random() * 0.5);
  source.stop(start + seconds);
}

export const bells = (notes: readonly number[], step: number, ms: number, gain: number): Tone[] =>
  notes.flatMap((from, index) => [
    { from, ms, gain: gain * 1.5, at: index * step },
    { from: from * 2.01, ms: ms * 0.6, gain: gain * 0.4, at: index * step },
  ]);

/** The walls around the table: what comes back of a sound dies away within a second and a half. */
export function hall(context: Context, out: AudioNode): AudioNode {
  const [rate, seconds] = [context.sampleRate, 1.5];
  const answer = context.createBuffer(2, Math.round(rate * seconds), rate);
  for (let side = 0; side < 2; side += 1) {
    const samples = answer.getChannelData(side);
    let dull = 0;
    for (let index = 0; index < samples.length; index += 1) {
      // Stone swallows the high notes first.
      dull += (Math.random() * 2 - 1 - dull) * (0.75 - 0.6 * (index / samples.length));
      samples[index] = dull * (1 - index / samples.length) ** 3.2;
    }
  }
  const walls = context.createConvolver();
  walls.buffer = answer;
  walls.connect(out);
  return walls;
}

/** Plays a recipe into `out`; what comes back of it goes through `walls`. */
export function render(recipe: Recipe, context: Context, out: AudioNode, now: number, pitch = 1, walls?: AudioNode): void {
  const { tones = [], noises = [], echo = 0, level = 1 } = recipe;
  let into = out;
  if (level !== 1 || (echo && walls)) {
    const whole = context.createGain();
    whole.gain.value = level;
    whole.connect(out);
    if (echo && walls) {
      const back = context.createGain();
      back.gain.value = echo;
      whole.connect(back).connect(walls);
    }
    into = whole;
  }
  for (const one of tones) tone(context, into, now, one, pitch);
  for (const one of noises) noise(context, into, now, one, pitch);
}
