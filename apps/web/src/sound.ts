import { currentLook, isSilent, isWanted, type SoundKind } from './appearance.ts';
import { loadSteps, playClip, type StepClip } from './stepClips.ts';
import { bells, hall, render, soften, type Recipe } from './synth.ts';

/**
 * The small sounds of the table. All of them are made here out of tones and noise, so there is no
 * file to load and nobody else's recording among them.
 */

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
  // A Barbarian enters a Rage: a breath drawn in, a roar out of a rough throat, and a drum under it.
  rage: {
    tones: [
      { from: 84, to: 128, ms: 620, gain: 0.9, type: 'sawtooth', at: 150, rise: 280, wobble: [31, 0.09], mouth: [320, 900] },
      { from: 128, to: 66, ms: 1500, gain: 1.4, type: 'sawtooth', at: 400, rise: 420, wobble: [27, 0.12], mouth: [950, 380] },
      { from: 131, to: 64, ms: 1400, gain: 1, type: 'sawtooth', at: 410, rise: 400, wobble: [38, 0.1], mouth: [2100, 1100] },
      ...[430, 700].map((at) => ({ from: 98, to: 40, ms: 420, gain: 0.7, at })),
    ],
    noises: [
      { from: 500, to: 1500, ms: 240, gain: 0.35, q: 1.5, rise: 180 },
      { from: 1300, to: 480, ms: 1300, gain: 0.5, q: 1.1, at: 420, rise: 380 },
      ...[430, 700].map((at) => ({ from: 650, to: 140, ms: 140, gain: 0.35, type: 'lowpass' as const, at })),
    ],
  },
  /** For trying out how loud spells are; in a fight they sound as battle/spells/sounds.ts says. */
  flame: { tones: [{ from: 95, to: 48, ms: 420, gain: 0.35 }], noises: [{ from: 350, to: 1500, ms: 520, gain: 0.5, type: 'lowpass' }] },
  heal: { tones: bells([523, 659, 784, 1047], 80, 460, 0.13) },
  loot: { tones: bells([1319, 1976], 75, 330, 0.15) },
  // Coins on a counter.
  trade: { tones: [...bells([2093, 2637], 60, 150, 0.1), ...bells([2349, 2093], 70, 190, 0.07).map((one) => ({ ...one, at: one.at! + 170 }))], noises: [0, 60, 170].map((at) => ({ from: 5200, to: 3800, ms: 40, gain: 0.14, q: 3, at })) },
  // A cork, and three gulps.
  potion: { tones: [{ from: 420, to: 950, ms: 55, gain: 0.3 }, ...[190, 350, 510].map((at) => ({ from: 170, to: 330, ms: 95, gain: 0.32, at }))], noises: [{ from: 1500, to: 900, ms: 40, gain: 0.3, q: 2 }] },
  // A thing passes from one hand to the other.
  hand: { tones: [{ from: 330, ms: 130, gain: 0.1, type: 'triangle', at: 60 }, { from: 440, ms: 190, gain: 0.1, type: 'triangle', at: 170 }], noises: [{ from: 900, to: 1900, ms: 170, gain: 0.32, q: 1.2 }] },
  'level-up': { tones: [...bells([392, 523, 659, 784, 1047], 90, 620, 0.12), ...[1047, 1319, 1568].map((from) => ({ from, ms: 1100, gain: 0.06, at: 470 }))] },
  start: { tones: [{ from: 105, to: 52, ms: 300, gain: 0.8 }, { from: 105, to: 52, ms: 420, gain: 0.8, at: 260 }, { from: 196, ms: 700, gain: 0.12, type: 'triangle', at: 260 }, { from: 294, ms: 700, gain: 0.1, type: 'triangle', at: 260 }], noises: [0, 260].map((at) => ({ from: 700, to: 160, ms: 130, gain: 0.3, type: 'lowpass' as const, at })) },
  win: { tones: bells([523, 659, 784, 1047, 1319], 110, 620, 0.15) },
  lose: { tones: [392, 349, 311, 262].map((from, index) => ({ from, ms: 520, gain: 0.2, type: 'triangle' as const, at: index * 190 })) },
} satisfies Record<string, Recipe>;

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
  rage: 'blow',
  flame: 'spell',
  heal: 'spell',
  loot: 'event',
  trade: 'event',
  potion: 'event',
  hand: 'event',
  'level-up': 'event',
  start: 'event',
  win: 'event',
  lose: 'event',
};

let live: { context: AudioContext; out: GainNode; dull: BiquadFilterNode; kinds: Record<SoundKind, GainNode>; walls: AudioNode } | null = null;
const last = new Map<SoundName, number>();

// A browser lets a page be heard only once somebody has touched it.
function wake(): void {
  if (isSilent(currentLook()) || typeof AudioContext === 'undefined') return;
  if (!live) {
    const context = new AudioContext();
    const out = context.createGain();
    // Many sounds at once are pressed together instead of breaking up.
    const press = context.createDynamicsCompressor();
    press.threshold.value = -10;
    press.ratio.value = 8;
    press.attack.value = 0.002;
    press.release.value = 0.18;
    // Takes the sharp notes out for whoever asks for soft sounds.
    const dull = context.createBiquadFilter();
    dull.type = 'lowpass';
    out.connect(dull).connect(press).connect(context.destination);
    const kind = () => {
      const gain = context.createGain();
      gain.connect(out);
      return gain;
    };
    const kinds = { dice: kind(), blow: kind(), spell: kind(), step: kind(), event: kind() };
    live = { context, out, dull, kinds, walls: hall(context, kinds.spell) };
  }
  if (live.context.state !== 'running') live.context.resume().catch(() => {});
  if (fighting && isWanted(currentLook(), 'step')) void loadSteps(live.context);
}
window.addEventListener('pointerdown', wake, { passive: true });
window.addEventListener('keydown', wake);

/** Whether sounds of this kind are to be heard on this device right now, with somebody looking. */
function heard(kind: SoundKind): NonNullable<typeof live> | null {
  const look = currentLook();
  if (isSilent(look) || !isWanted(look, kind) || !live || live.context.state !== 'running' || document.visibilityState === 'hidden') return null;
  live.out.gain.value = (look.sound / 100) * 0.55;
  live.kinds[kind].gain.value = look.mix[kind] / 100;
  live.dull.frequency.value = look.sounds === 'soft' ? 1800 : live.context.sampleRate / 2;
  return live;
}

const asWanted = (recipe: Recipe): Recipe => (currentLook().sounds === 'soft' ? soften(recipe) : recipe);

/** Plays a sound `after` milliseconds from now. */
export function playSound(name: SoundName, after = 0): void {
  const kind = KINDS[name];
  const on = heard(kind);
  if (!on) return;
  const at = on.context.currentTime + after / 1000;
  // Several of the same at one moment are one.
  if (Math.abs(at - (last.get(name) ?? -1)) < 0.06) return;
  last.set(name, at);
  render(asWanted(SOUNDS[name]), on.context, on.kinds[kind], at);
}

/** Plays what a spell sounds like, `after` milliseconds from now. */
export function playSpell(recipe: Recipe, after = 0, pitch = 1): void {
  const on = heard('spell');
  if (on) render(asWanted(recipe), on.context, on.kinds.spell, on.context.currentTime + after / 1000, pitch, on.walls);
}

let fighting = false;
/** A fight is on: its feet are recorded, and are fetched before the first of them comes down. */
export function readySteps(): void {
  fighting = true;
  if (live && heard('step')) void loadSteps(live.context);
}

/** Plays a foot that comes down `after` milliseconds from now. */
export function playStep(step: { clip: StepClip; take: number; pitch: number; loud: number }, after = 0): void {
  const on = heard('step');
  if (!on) return;
  void loadSteps(on.context);
  playClip(on.context, on.kinds.step, on.context.currentTime + after / 1000, step, currentLook().sounds === 'soft');
}

/** Three steps through grass and one into mud, on the press that asked for them. */
export async function trySteps(): Promise<void> {
  wake();
  await live?.context.resume().catch(() => {});
  if (live) await loadSteps(live.context);
  (['grass', 'grass', 'grass', 'into mud'] as const).forEach((clip, take) => playStep({ clip, take, pitch: 1, loud: 1 }, take * 270));
}

/** Plays a sound on the press that asked for it, even if that press is what first lets this page be heard. */
export async function trySound(name: SoundName): Promise<void> {
  wake();
  await live?.context.resume().catch(() => {});
  playSound(name);
}
