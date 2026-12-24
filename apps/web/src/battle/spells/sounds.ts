import { bells, type Noise, type Recipe, type Tone } from '../../synth.ts';
import { ARRIVES_MS, type Beat } from '../replay.ts';
import { indexOf, lookOf, type ElementName, type FlightKind } from './looks.ts';

/**
 * What each spell sounds like. One is heard twice: as it leaves its caster, by the way it flies, and
 * as it lands, by its element. The spells everybody waits for have sounds of their own.
 */

/** A deep blow. The second voice is for speakers too small for the first. */
const boom = (from: number, ms: number, gain: number, at = 0): Tone[] => [
  { from, to: 32, ms, gain, at },
  { from: from * 2.02, to: 62, ms: ms * 0.7, gain: gain * 0.45, type: 'triangle', at },
];
/** A chord whose notes swell together. */
const choir = (notes: readonly number[], ms: number, gain: number, at = 0): Tone[] => notes.flatMap((from) => [0.997, 1.004].map((off): Tone => ({ from: from * off, ms, gain: gain / 2, type: 'triangle', at, rise: ms * 0.35, wobble: [5, 0.004] })));
/** Many small cracks, closer together at first. */
const cracks = (count: number, over: number, from: number, gain: number, at = 0): Noise[] => Array.from({ length: count }, (_, index) => ({ from: from * (1 + ((index * 7) % 5) * 0.12), to: from * 0.4, ms: 40 + ((index * 13) % 40), gain: gain * (1 - (index / count) * 0.7), q: 1.2, at: at + over * (index / count) ** 1.4 }));
/** Bubbles, drops, and whatever else plops. */
const plops = (count: number, over: number, from: number, gain: number, at = 0): Tone[] => Array.from({ length: count }, (_, index) => ({ from: from * (1 + ((index * 5) % 4) * 0.22), to: from * (1.9 + ((index * 3) % 3) * 0.4), ms: 75, gain, at: at + (over * index) / count }));

const FLIGHTS: Readonly<Record<FlightKind, Recipe>> = {
  orb: { noises: [{ from: 280, to: 1500, ms: 430, gain: 1, q: 1.1, rise: 240 }], tones: [{ from: 110, to: 220, ms: 400, gain: 0.2, type: 'triangle', rise: 200 }] },
  star: { tones: [...bells([1175, 1568, 2093, 2637], 60, 260, 0.08), { from: 700, to: 1900, ms: 380, gain: 0.07, rise: 200 }] },
  spike: { noises: [{ from: 1800, to: 6200, ms: 300, gain: 0.7, q: 3, rise: 120 }], tones: [{ from: 620, to: 1700, ms: 260, gain: 0.08, type: 'triangle' }] },
  darts: { tones: [0, 65, 130].flatMap((at, index): Tone[] => [{ from: 700 + index * 170, to: 1900 + index * 260, ms: 210, gain: 0.16, at }, { from: 1400 + index * 340, to: 3800, ms: 150, gain: 0.05, type: 'triangle', at }]) },
  ray: { tones: [{ from: 180, to: 760, ms: 420, gain: 0.1, type: 'sawtooth', wobble: [34, 0.05] }, { from: 540, to: 1520, ms: 420, gain: 0.12, rise: 60 }], noises: [{ from: 900, to: 3600, ms: 380, gain: 0.3, q: 2 }] },
  crackle: { tones: [{ from: 95, to: 190, ms: 400, gain: 0.16, type: 'sawtooth', wobble: [27, 0.14] }, { from: 330, to: 990, ms: 360, gain: 0.12, wobble: [18, 0.08] }], noises: cracks(7, 330, 3200, 0.4) },
  jag: { noises: [...cracks(9, 260, 4600, 0.6), { from: 7000, to: 1800, ms: 130, gain: 0.4, type: 'highpass' }], tones: [{ from: 140, to: 70, ms: 300, gain: 0.18, type: 'sawtooth', wobble: [48, 0.2] }] },
  waves: { tones: [0, 110, 220].map((at) => ({ from: 330, to: 470, ms: 190, gain: 0.16, at, rise: 60, wobble: [9, 0.05] as const })) },
  spray: { noises: [{ from: 3600, to: 1300, ms: 430, gain: 0.55, type: 'highpass', rise: 90 }] },
  vine: { tones: [{ from: 120, to: 300, ms: 420, gain: 0.2, type: 'triangle', wobble: [21, 0.16] }], noises: cracks(8, 360, 2300, 0.5) },
  drain: { tones: [{ from: 720, to: 170, ms: 620, gain: 0.18, rise: 380, wobble: [6, 0.06] }], noises: [{ from: 1900, to: 320, ms: 620, gain: 0.6, q: 2, rise: 420 }] },
};

const LANDS: Readonly<Record<ElementName, Recipe>> = {
  fire: { echo: 0.25, tones: boom(120, 420, 0.5), noises: [{ from: 420, to: 1900, ms: 560, gain: 0.7, type: 'lowpass' }, ...cracks(8, 520, 1700, 0.5, 90)] },
  cold: { echo: 0.45, tones: bells([2093, 2489, 3136, 3729], 38, 420, 0.07), noises: [{ from: 7200, to: 3600, ms: 300, gain: 0.2, type: 'highpass' }, ...cracks(6, 260, 5200, 0.4, 30)] },
  lightning: { echo: 0.4, tones: [...boom(150, 260, 0.35), { from: 210, to: 60, ms: 330, gain: 0.16, type: 'sawtooth', wobble: [57, 0.3] }], noises: [{ from: 6500, to: 900, ms: 150, gain: 0.9, type: 'highpass' }, ...cracks(9, 340, 4200, 0.6, 40)] },
  thunder: { echo: 0.6, tones: boom(135, 900, 0.8), noises: [{ from: 2600, to: 120, ms: 850, gain: 1, type: 'lowpass' }, { from: 420, to: 130, ms: 700, gain: 0.8, q: 0.8, at: 140, rise: 90 }] },
  acid: { tones: plops(8, 420, 300, 0.17), noises: [{ from: 5200, to: 2200, ms: 640, gain: 0.35, type: 'highpass', rise: 60 }] },
  poison: { echo: 0.2, tones: plops(5, 480, 130, 0.3), noises: [{ from: 620, to: 260, ms: 700, gain: 0.8, q: 1.6, rise: 220 }] },
  necrotic: { echo: 0.55, tones: [{ from: 196, to: 92, ms: 800, gain: 0.26, type: 'triangle', wobble: [5, 0.03] }, { from: 208, to: 87, ms: 800, gain: 0.22, type: 'triangle' }], noises: [{ from: 340, to: 1100, ms: 620, gain: 0.5, q: 4, rise: 300 }] },
  radiant: { echo: 0.5, tones: [...bells([880, 1109, 1319, 1760], 42, 640, 0.09), ...choir([440, 554, 659], 760, 0.14)] },
  force: { echo: 0.3, tones: [{ from: 520, to: 130, ms: 260, gain: 0.35, type: 'triangle' }, { from: 1040, to: 1560, ms: 330, gain: 0.08, wobble: [30, 0.08], at: 30 }, ...boom(105, 240, 0.4)] },
  psychic: { echo: 0.5, tones: [{ from: 620, to: 910, ms: 620, gain: 0.13, wobble: [8, 0.11] }, { from: 655, to: 840, ms: 620, gain: 0.13, wobble: [6.5, 0.13] }, { from: 2400, to: 1500, ms: 420, gain: 0.05, rise: 200 }] },
  nature: { echo: 0.2, tones: [{ from: 230, to: 340, ms: 260, gain: 0.2, type: 'triangle' }, ...bells([587, 784], 90, 320, 0.07)], noises: [...cracks(9, 420, 2700, 0.6), { from: 3400, to: 5200, ms: 460, gain: 0.25, q: 1.2, rise: 180 }] },
  stone: { echo: 0.3, tones: boom(110, 460, 0.75), noises: [{ from: 900, to: 150, ms: 340, gain: 0.9, type: 'lowpass' }, ...cracks(7, 480, 800, 1, 70)] },
  wind: { echo: 0.25, noises: [{ from: 480, to: 1500, ms: 520, gain: 1.1, q: 2.4, rise: 240 }, { from: 1500, to: 520, ms: 520, gain: 0.8, q: 2.4, rise: 160, at: 260 }] },
  shadow: { echo: 0.6, tones: [{ from: 82, to: 62, ms: 900, gain: 0.35, type: 'triangle', rise: 260 }, { from: 311, to: 233, ms: 800, gain: 0.09, rise: 300, wobble: [4, 0.03] }], noises: [{ from: 900, to: 220, ms: 800, gain: 0.7, q: 1.5, rise: 320 }] },
  steel: { echo: 0.35, tones: [2210, 3315, 4870].map((from, index): Tone => ({ from, to: from * 0.985, ms: 520 - index * 110, gain: 0.09 - index * 0.02, type: 'triangle' })), noises: [{ from: 3200, to: 7600, ms: 180, gain: 0.5, q: 2 }, { from: 5200, ms: 60, gain: 0.7, q: 2, at: 120 }] },
  life: { echo: 0.45, tones: [...bells([523, 659, 784, 1047], 75, 560, 0.1), ...choir([262, 392], 700, 0.12)] },
  ward: { echo: 0.45, tones: [...bells([392, 587, 880], 30, 720, 0.1), { from: 196, to: 294, ms: 420, gain: 0.18, type: 'triangle', rise: 160 }], noises: [{ from: 1200, to: 3400, ms: 360, gain: 0.25, q: 3, rise: 180 }] },
  vigour: { echo: 0.3, tones: [294, 370, 440, 587].map((from, index): Tone => ({ from, ms: 300 + index * 60, gain: 0.13, type: 'triangle', at: index * 65 })), noises: [{ from: 500, to: 2400, ms: 300, gain: 0.4, q: 1.4, rise: 200 }] },
  charm: { echo: 0.5, tones: [...bells([659, 831, 988, 1245, 1319], 85, 420, 0.07), { from: 330, to: 415, ms: 640, gain: 0.08, rise: 250, wobble: [6, 0.02] }] },
  will: { echo: 0.45, tones: [{ from: 247, to: 220, ms: 560, gain: 0.2, type: 'triangle', wobble: [11, 0.05] }, { from: 370, to: 311, ms: 560, gain: 0.16, type: 'triangle', wobble: [9, 0.05] }, ...boom(98, 260, 0.45)] },
  sleep: { echo: 0.6, tones: [784, 659, 587, 440].map((from, index): Tone => ({ from, ms: 520, gain: 0.12, at: index * 150, rise: 50, wobble: [4, 0.008] })) },
  song: { echo: 0.4, tones: [440, 554, 659, 554, 880].map((from, index): Tone => ({ from, ms: 260, gain: 0.13, type: 'triangle', at: index * 85, wobble: [7, 0.012] })) },
  illusion: { echo: 0.65, tones: [1480, 1109, 1661, 1245, 1865].map((from, index): Tone => ({ from, to: from * 1.06, ms: 360, gain: 0.07, at: index * 70, rise: 40, wobble: [10, 0.02] })), noises: [{ from: 2400, to: 5600, ms: 520, gain: 0.18, q: 3, rise: 260 }] },
  web: { tones: [{ from: 170, to: 420, ms: 180, gain: 0.25, type: 'triangle' }], noises: [{ from: 1500, to: 480, ms: 240, gain: 0.9, q: 1.8 }, ...cracks(4, 220, 1400, 0.5, 160)] },
};

/** Spells with sounds of their own; what one does not say comes from its flight and its element. */
interface Own {
  cast?: Recipe;
  land?: Recipe;
}

const FIREBALL: Recipe = { echo: 0.5, tones: [...boom(150, 900, 1), { from: 70, to: 40, ms: 1000, gain: 0.35, type: 'triangle', at: 60 }], noises: [{ from: 3800, to: 180, ms: 900, gain: 1.3, type: 'lowpass' }, ...cracks(10, 800, 1500, 0.55, 200)] };
/** A word that is more than a word: silence, one blow, and the hall answers. `notes` tell what kind of word it was. */
const word = (notes: readonly number[], deep = 78): Own => ({ cast: { noises: [{ from: 200, to: 1200, ms: 100, gain: 0.3, rise: 90 }] }, land: { echo: 0.9, tones: [...boom(deep * 1.6, 900, 0.9), ...choir(notes, 1100, 0.3, 40)], noises: [{ from: 1400, to: 160, ms: 260, gain: 0.7, type: 'lowpass' }] } });
const STORM: Recipe = { echo: 0.8, tones: [...boom(130, 1100, 0.8, 220), ...boom(105, 1200, 0.6, 760)], noises: [{ from: 420, to: 900, ms: 1700, gain: 0.7, q: 1.2, rise: 500 }, { from: 6500, to: 900, ms: 130, gain: 0.9, type: 'highpass', at: 200 }, { from: 2200, to: 110, ms: 900, gain: 0.9, type: 'lowpass', at: 240 }, { from: 1800, to: 100, ms: 900, gain: 0.7, type: 'lowpass', at: 780 }] };
const RAINBOW = [523, 587, 659, 784, 880, 988, 1175];

const OWN: Readonly<Record<string, Own>> = {
  // Fire
  fireball: { land: FIREBALL },
  'delayed-blast-fireball': { land: { ...FIREBALL, tones: [...boom(170, 1200, 1.1), { from: 62, to: 36, ms: 1300, gain: 0.45, type: 'triangle', at: 60 }] } },
  'meteor-swarm': {
    cast: { tones: [0, 90, 180, 270].map((at) => ({ from: 1500, to: 240, ms: 400, gain: 0.09, type: 'triangle', at })), noises: [{ from: 900, to: 260, ms: 700, gain: 0.8, q: 1.4, rise: 420 }] },
    land: { echo: 0.8, tones: [0, 90, 180, 270].flatMap((at, index) => boom(165 - index * 14, 1000, 0.75, at)), noises: [...[0, 90, 180, 270].map((at): Noise => ({ from: 3200, to: 130, ms: 800, gain: 0.8, type: 'lowpass', at })), ...cracks(14, 1200, 900, 0.8, 350)] },
  },
  'flame-strike': { land: { echo: 0.6, tones: [...boom(130, 700, 0.8), ...choir([440, 659], 800, 0.18)], noises: [{ from: 2600, to: 300, ms: 800, gain: 1, type: 'lowpass' }] } },
  'fire-storm': { land: { echo: 0.5, tones: boom(115, 900, 0.7), noises: [{ from: 380, to: 1500, ms: 700, gain: 1.4, q: 0.9, rise: 260 }, { from: 1500, to: 340, ms: 800, gain: 1.2, q: 0.9, rise: 200, at: 480 }, ...cracks(12, 1100, 1500, 0.5, 120)] } },
  'incendiary-cloud': { land: { echo: 0.4, tones: boom(90, 800, 0.5), noises: [{ from: 260, to: 700, ms: 1300, gain: 1.4, type: 'lowpass', rise: 500 }, ...cracks(16, 1300, 1800, 0.45, 100)] } },
  // Cold, storm and stone
  'cone-of-cold': { land: { echo: 0.6, tones: bells([1568, 1976, 2489, 3136, 3951], 60, 520, 0.06), noises: [{ from: 900, to: 4200, ms: 800, gain: 1.1, q: 1.3, rise: 240 }, ...cracks(10, 700, 5200, 0.4, 200)] } },
  'lightning-bolt': { land: { echo: 0.75, tones: [...boom(160, 800, 0.8, 40), { from: 260, to: 50, ms: 420, gain: 0.2, type: 'sawtooth', wobble: [61, 0.35] }], noises: [{ from: 8000, to: 700, ms: 180, gain: 1.4, type: 'highpass' }, { from: 3000, to: 130, ms: 800, gain: 0.9, type: 'lowpass', at: 60 }] } },
  'call-lightning': { land: { echo: 0.85, tones: boom(140, 1000, 0.8, 50), noises: [{ from: 7500, to: 800, ms: 140, gain: 1.4, type: 'highpass' }, { from: 2400, to: 100, ms: 1100, gain: 1, type: 'lowpass', at: 50 }] } },
  'storm-of-vengeance': { land: STORM },
  thunderwave: { land: { echo: 0.6, tones: boom(170, 600, 1.1), noises: [{ from: 1800, to: 110, ms: 520, gain: 1.4, type: 'lowpass' }] } },
  shatter: { land: { echo: 0.6, tones: [...bells([2637, 3520, 2960, 4186], 26, 360, 0.08), ...boom(150, 380, 0.6)], noises: cracks(12, 420, 5600, 0.8) } },
  earthquake: { land: { echo: 0.5, tones: [...boom(95, 1500, 0.8), ...boom(82, 1100, 0.7, 520), { from: 48, to: 36, ms: 1900, gain: 0.5, type: 'triangle', wobble: [13, 0.18] }], noises: [{ from: 260, to: 110, ms: 1900, gain: 1.8, type: 'lowpass', rise: 260 }, ...cracks(14, 1500, 620, 1.5, 120)] } },
  tsunami: { land: { echo: 0.5, tones: boom(80, 1300, 0.6, 500), noises: [{ from: 300, to: 1300, ms: 1100, gain: 1.6, type: 'lowpass', rise: 760 }, { from: 4200, to: 900, ms: 1100, gain: 0.8, q: 0.7, at: 700, rise: 120 }] } },
  // Light
  sunburst: { land: { echo: 0.9, tones: [...choir([440, 554, 659, 880, 1109], 1500, 0.42), ...bells([1319, 1760, 2217], 50, 900, 0.09), ...boom(120, 800, 0.7, 60)], noises: [{ from: 1200, to: 8000, ms: 500, gain: 0.5, type: 'highpass' }] } },
  sunbeam: { land: { echo: 0.6, tones: [...choir([659, 831, 988], 1000, 0.3), { from: 220, to: 330, ms: 800, gain: 0.08, type: 'sawtooth', wobble: [31, 0.02] }] } },
  moonbeam: { land: { echo: 0.85, tones: [...choir([494, 740], 1100, 0.22), ...bells([1480, 1109, 988], 150, 700, 0.08)] } },
  'conjure-celestial': { land: { echo: 0.9, tones: [...choir([262, 392, 523, 659, 784], 1500, 0.4), ...bells([1047, 1319, 1568, 2093], 110, 800, 0.07)] } },
  'holy-aura': { land: { echo: 0.85, tones: [...choir([349, 440, 523, 698], 1300, 0.34), ...bells([1397, 1760], 160, 800, 0.07)] } },
  'divine-smite': { land: { echo: 0.6, tones: [...boom(150, 380, 0.8), ...bells([880, 1319, 1760], 24, 700, 0.12)], noises: [{ from: 3600, to: 900, ms: 220, gain: 0.5, q: 1.2 }] } },
  // Words
  'divine-word': word([523, 659, 784], 90),
  'power-word-stun': word([233, 330, 466], 84),
  'power-word-kill': { ...word([139, 147, 208, 220], 62), cast: { tones: [{ from: 1200, to: 1190, ms: 300, gain: 0.05, rise: 240 }] } },
  'power-word-heal': word([392, 523, 659, 784], 74),
  'power-word-fortify': word([294, 440, 587], 98),
  // Death and the dark
  'finger-of-death': { land: { echo: 0.85, tones: [{ from: 440, to: 52, ms: 1000, gain: 0.3, type: 'triangle', wobble: [5, 0.05] }, { from: 466, to: 55, ms: 1000, gain: 0.24, type: 'triangle' }, ...boom(100, 700, 0.7, 60)], noises: [{ from: 2600, to: 260, ms: 900, gain: 0.7, q: 4 }] } },
  'toll-the-dead': { land: { echo: 0.95, tones: [220, 262, 528, 661, 926].map((from, index): Tone => ({ from, ms: 1400 - index * 180, gain: 0.2 - index * 0.032 })) } },
  weird: { land: { echo: 0.95, tones: [311, 330, 440, 466].map((from, index): Tone => ({ from, to: from * (index % 2 ? 1.35 : 0.72), ms: 1300, gain: 0.12, rise: 400, wobble: [5 + index, 0.05] })), noises: [{ from: 500, to: 2100, ms: 1100, gain: 0.6, q: 6, rise: 700 }] } },
  'black-tentacles': { land: { echo: 0.4, tones: [...plops(7, 700, 85, 0.35), { from: 68, to: 110, ms: 900, gain: 0.3, type: 'triangle', wobble: [7, 0.2] }], noises: [{ from: 420, to: 180, ms: 800, gain: 1, q: 1.4, rise: 200 }] } },
  // Force and space
  'eldritch-blast': { land: { echo: 0.45, tones: [...boom(140, 380, 0.7), { from: 330, to: 98, ms: 420, gain: 0.16, type: 'sawtooth', wobble: [23, 0.12] }, { from: 988, to: 494, ms: 360, gain: 0.1, wobble: [15, 0.1] }], noises: cracks(6, 260, 2600, 0.5) } },
  'magic-missile': { land: { echo: 0.35, tones: [0, 70, 140].flatMap((at, index): Tone[] => [{ from: 1320 - index * 150, to: 420, ms: 150, gain: 0.2, type: 'triangle', at }, { from: 190, to: 70, ms: 150, gain: 0.4, at }]) } },
  disintegrate: { land: { echo: 0.4, tones: [{ from: 1700, to: 70, ms: 700, gain: 0.12, type: 'sawtooth', wobble: [44, 0.2] }, ...boom(120, 420, 0.6)], noises: [{ from: 6200, to: 420, ms: 1100, gain: 0.7, q: 1, at: 80 }, ...cracks(12, 800, 3800, 0.35, 200)] } },
  'arcane-sword': { land: { echo: 0.55, tones: [{ from: 1480, to: 1450, ms: 900, gain: 0.09, type: 'triangle', wobble: [6, 0.006] }, { from: 2950, ms: 600, gain: 0.05, type: 'triangle' }, ...boom(130, 320, 0.6)], noises: [{ from: 1300, to: 7600, ms: 220, gain: 0.9, q: 1.6 }] } },
  forcecage: { land: { echo: 0.75, tones: [0, 120, 240, 360].flatMap((at, index): Tone[] => [{ from: 415 - index * 22, ms: 620, gain: 0.13, type: 'triangle', at }, { from: 1130 - index * 60, ms: 420, gain: 0.06, type: 'triangle', at }]).concat(boom(95, 700, 0.9, 480)), noises: [0, 120, 240, 360, 480].map((at): Noise => ({ from: 2600, to: 900, ms: 80, gain: 0.7, q: 2, at })) } },
  counterspell: { land: { echo: 0.4, tones: [{ from: 1900, to: 190, ms: 260, gain: 0.2, type: 'triangle' }, ...boom(150, 220, 0.6, 120)], noises: [{ from: 5200, to: 700, ms: 170, gain: 0.7, q: 1.5 }] } },
  'reverse-gravity': { land: { echo: 0.6, tones: [55, 82, 110, 165].map((from): Tone => ({ from, to: from * 4.5, ms: 1500, gain: 0.17, type: 'triangle', rise: 900, wobble: [6, 0.02] })), noises: [{ from: 200, to: 2600, ms: 1500, gain: 0.8, q: 1.5, rise: 1000 }] } },
  'antimagic-field': { land: { echo: 0.1, tones: [{ from: 880, to: 55, ms: 800, gain: 0.25, rise: 40 }, { from: 1320, to: 60, ms: 700, gain: 0.12, type: 'triangle' }, { from: 58, ms: 900, gain: 0.35, type: 'triangle', at: 500, rise: 80 }] } },
  // The mind, and what is not there
  maze: { land: { echo: 0.95, tones: [440, 415, 466, 392, 494, 370, 523, 349].map((from, index): Tone => ({ from: from * 1.5, ms: 300, gain: 0.13, type: 'triangle', at: index * 120 })) } },
  befuddlement: { land: { echo: 0.6, tones: [0, 130, 260, 390, 520].map((at, index): Tone => ({ from: [660, 440, 930, 350, 1250][index]!, to: [330, 880, 470, 700, 240][index]!, ms: 260, gain: 0.15, type: 'triangle', at, wobble: [13, 0.08] })) } },
  'prismatic-spray': { land: { echo: 0.6, tones: RAINBOW.flatMap((from, index): Tone[] => [{ from, to: from * 1.5, ms: 420, gain: 0.11, type: 'triangle', at: index * 55 }, { from: from * 2, ms: 320, gain: 0.05, at: index * 55 }]), noises: [{ from: 900, to: 6500, ms: 700, gain: 0.6, q: 1.2, rise: 200 }] } },
  'prismatic-wall': { land: { echo: 0.8, tones: RAINBOW.flatMap((from, index): Tone[] => [{ from: from / 2, ms: 1500 - index * 130, gain: 0.1, type: 'triangle', at: index * 130, rise: 40 }, { from, ms: 800, gain: 0.06, at: index * 130 }]) } },
  'misty-step': { land: { echo: 0.6, tones: [{ from: 520, to: 2100, ms: 170, gain: 0.16 }, { from: 2100, to: 780, ms: 240, gain: 0.11, at: 200 }], noises: [{ from: 900, to: 4200, ms: 200, gain: 0.8, q: 1.4 }, { from: 3000, to: 700, ms: 260, gain: 0.6, q: 1.4, at: 200 }] } },
  banishment: { land: { echo: 0.8, tones: [{ from: 1500, to: 60, ms: 700, gain: 0.2, rise: 60 }, ...boom(110, 500, 0.8, 640)], noises: [{ from: 400, to: 3600, ms: 640, gain: 0.9, q: 1.4, rise: 600 }] } },
  // Time and wonder
  'time-stop': { land: { echo: 0.7, tones: [...[0, 260, 560, 920, 1360].flatMap((at, index): Tone[] => [{ from: index % 2 ? 1500 : 2000, ms: 45, gain: 0.3 - index * 0.04, type: 'triangle', at }]), { from: 300, to: 46, ms: 1700, gain: 0.32, type: 'triangle', at: 60 }], noises: [0, 260, 560, 920, 1360].map((at, index): Noise => ({ from: 3600, ms: 26, gain: 1.6 - index * 0.2, q: 3, at })) } },
  wish: { land: { echo: 0.95, tones: [...bells([784, 988, 1175, 1568, 1976, 2349, 3136], 95, 900, 0.08), ...choir([392, 494, 587, 784], 1500, 0.26)] } },
  'true-resurrection': { land: { echo: 0.95, tones: [...choir([262, 330, 392, 523, 659], 1700, 0.42), ...bells([523, 784, 1047, 1568], 170, 900, 0.09)] } },
  'mass-heal': { land: { echo: 0.85, tones: [...choir([349, 440, 523, 698], 1300, 0.32), ...bells([698, 880, 1047, 1397, 1760], 90, 760, 0.09)] } },
  'animal-shapes': { land: { echo: 0.4, tones: [{ from: 85, to: 210, ms: 620, gain: 0.24, type: 'sawtooth', rise: 200, wobble: [29, 0.16] }, ...bells([392, 587], 160, 400, 0.08)], noises: [{ from: 420, to: 1100, ms: 600, gain: 0.8, q: 2, rise: 260 }] } },
};
const SAME: Readonly<Record<string, string>> = { polymorph: 'animal-shapes', shapechange: 'animal-shapes', 'true-polymorph': 'animal-shapes', resurrection: 'true-resurrection', 'raise-dead': 'true-resurrection', teleport: 'misty-step', 'dimension-door': 'misty-step', 'spiritual-weapon': 'arcane-sword', 'crusaders-mantle': 'holy-aura' };

/** The bead of Delayed Blast Fireball lights up; it hums because it waits. */
const BEAD: Recipe = { echo: 0.5, tones: [{ from: 440, to: 1320, ms: 420, gain: 0.2, rise: 300 }, { from: 98, to: 104, ms: 1200, gain: 0.3, type: 'triangle', at: 250, rise: 300, wobble: [9, 0.05] }, ...bells([1568], 0, 700, 0.1).map((one) => ({ ...one, at: 380 }))] };
/** Whatever breathes fire, frost or poison draws a breath and roars. */
const ROAR: Recipe = { echo: 0.6, tones: [{ from: 105, to: 62, ms: 900, gain: 0.32, type: 'sawtooth', rise: 160, wobble: [31, 0.22] }, { from: 158, to: 85, ms: 800, gain: 0.18, type: 'sawtooth', rise: 160, wobble: [24, 0.25] }], noises: [{ from: 700, to: 280, ms: 900, gain: 1, q: 1.1, rise: 200 }] };
/** What a harmful spell adds when it fills a good part of the map. */
const WIDE: Recipe = { echo: 0.6, tones: boom(100, 800, 0.6) };
const WIDE_CELLS = 45;

/** Makes all of them as loud as they should be next to each other; measured, not guessed: the flights lowest, the mightiest spells highest. */
const LEVELS: Readonly<Record<string, number>> = {
  'flight orb': 1.07, 'flight star': 1.12, 'flight spike': 1.41, 'flight darts': 1.05, 'flight ray': 1.47, 'flight crackle': 1.31, 'flight jag': 0.87, 'flight waves': 1.49, 'flight spray': 0.5, 'flight vine': 1.44, 'flight drain': 0.99,
  'land fire': 1.3, 'land cold': 1.53, 'land lightning': 0.93, 'land thunder': 0.47, 'land acid': 1.19, 'land poison': 2.24, 'land necrotic': 1.5, 'land radiant': 1.25, 'land force': 1.53, 'land psychic': 1.9, 'land nature': 1.87, 'land stone': 0.9, 'land wind': 2.7, 'land shadow': 1.83, 'land steel': 2.4, 'land life': 1.44, 'land ward': 1.18, 'land vigour': 2.22, 'land charm': 2.08, 'land will': 1.46, 'land sleep': 2.15, 'land song': 3.02, 'land illusion': 3.22, 'land web': 2.22,
  'cast meteor-swarm': 1.39, 'cast divine-word': 2.22, 'cast power-word-stun': 2.17, 'cast power-word-kill': 1.5, 'cast power-word-heal': 1.98, 'cast power-word-fortify': 2.61,
  'own fireball': 0.69, 'own delayed-blast-fireball': 0.63, 'own meteor-swarm': 0.62, 'own flame-strike': 0.92, 'own fire-storm': 1.57, 'own incendiary-cloud': 1.88, 'own cone-of-cold': 2.05, 'own lightning-bolt': 0.85, 'own call-lightning': 0.79, 'own storm-of-vengeance': 0.92, 'own thunderwave': 0.78, 'own shatter': 1.22, 'own earthquake': 1.21, 'own tsunami': 1.32, 'own sunburst': 1.06, 'own sunbeam': 1.46, 'own moonbeam': 1.5, 'own conjure-celestial': 1.06, 'own holy-aura': 1.09, 'own divine-smite': 0.96, 'own divine-word': 0.96, 'own power-word-stun': 1.07, 'own power-word-kill': 1.18, 'own power-word-heal': 1.12, 'own power-word-fortify': 1.03, 'own finger-of-death': 1.55, 'own toll-the-dead': 0.97, 'own weird': 1.75, 'own black-tentacles': 2.03, 'own eldritch-blast': 1.36, 'own magic-missile': 1.31, 'own disintegrate': 1.11, 'own arcane-sword': 1.62, 'own forcecage': 1.1, 'own counterspell': 1.81, 'own reverse-gravity': 1.34, 'own antimagic-field': 1.33, 'own maze': 3.26, 'own befuddlement': 3.39, 'own prismatic-spray': 2.27, 'own prismatic-wall': 2.74, 'own misty-step': 2.79, 'own banishment': 1.03, 'own time-stop': 1.5, 'own wish': 1.42, 'own true-resurrection': 0.96, 'own mass-heal': 1.09, 'own animal-shapes': 1.96,
  bead: 1.44, roar: 1.66, wide: 1.03,
};
const levelled = (name: string, recipe: Recipe): Recipe => ({ ...recipe, level: LEVELS[name] ?? 1 });

/** Two spells of one element differ a little, and always in the same way. */
function pitchOf(index: string): number {
  let mixed = 7;
  for (const letter of index) mixed = (mixed * 31 + letter.charCodeAt(0)) % 9973;
  return 2 ** (((mixed % 9) - 4) / 24);
}

export interface SpellSound {
  recipe: Recipe;
  /** Milliseconds after the beat begins. */
  at: number;
  pitch: number;
}

/** The spells with sounds of their own. */
export const OWN_SOUNDS: readonly string[] = [...Object.keys(OWN), ...Object.keys(SAME)];

/** All that is heard of a spell, or of another area that goes off, while its beat is played. */
export function spellSounds({ act, strike, cast, burst }: Beat): SpellSound[] {
  const index = indexOf(act?.what ?? '');
  const look = lookOf(act?.what, (strike ?? cast ?? burst)?.damage);
  const name = SAME[index] ?? index;
  const own = OWN[name];
  const pitch = own ? 1 : pitchOf(index);
  const waits = look.over === 'bead' && burst?.cells.length === 1;
  const breath = Boolean(burst) && /breath$/.test(index);
  // As in SpellFx: what flies, or falls from the sky, needs time to arrive.
  const flies = burst ? look.lob || look.over === 'meteors' : look.flight !== null && !(cast && cast.to.every((id) => id === cast.from));
  const land = waits ? levelled('bead', BEAD) : own?.land ? levelled(`own ${name}`, own.land) : levelled(`land ${look.element}`, LANDS[look.element]);
  const sounds: SpellSound[] = [];
  const flight = burst ? 'orb' : (look.flight ?? 'orb');
  const begins = breath ? levelled('roar', ROAR) : own?.cast ? levelled(`cast ${name}`, own.cast) : flies ? levelled(`flight ${flight}`, FLIGHTS[flight]) : undefined;
  if (begins) sounds.push({ recipe: begins, at: 0, pitch });
  const at = flies ? ARRIVES_MS : breath ? 260 : 100;
  if (strike?.hit !== false) sounds.push({ recipe: land, at: waits ? 0 : at, pitch });
  if (burst?.damage && !own && burst.cells.length >= WIDE_CELLS) sounds.push({ recipe: levelled('wide', WIDE), at, pitch: 1 });
  return sounds;
}

/** Every recipe by name, for listening to them and measuring them. */
export const ALL_SOUNDS: ReadonlyArray<readonly [string, Recipe]> = (
  [
    ...Object.entries(FLIGHTS).map(([name, recipe]) => [`flight ${name}`, recipe] as const),
    ...Object.entries(LANDS).map(([name, recipe]) => [`land ${name}`, recipe] as const),
    ...Object.entries(OWN).flatMap(([name, { cast, land }]) => [...(cast ? [[`cast ${name}`, cast] as const] : []), ...(land ? [[`own ${name}`, land] as const] : [])]),
    ['bead', BEAD],
    ['roar', ROAR],
    ['wide', WIDE],
  ] as const
).map(([name, recipe]) => [name, levelled(name, recipe)]);
