import table from './assets/steps/steps.json';
import url from './assets/steps/steps.mp3?url';

/** Feet on different ground, recorded (NOTICE.md says by whom): one file, with where in it each foot begins and how long it lasts. */
export type StepClip = keyof typeof table;
export const STEP_CLIPS: Readonly<Record<StepClip, readonly (readonly number[])[]>> = table;

let recording: AudioBuffer | null = null;
let coming: Promise<unknown> | null = null;

/** Fetches the recording once; after a failure the next call tries again. */
export function loadSteps(context: BaseAudioContext): Promise<unknown> {
  coming ??= fetch(url)
    .then((answer) => (answer.ok ? answer.arrayBuffer() : Promise.reject(new Error(answer.statusText))))
    .then((bytes) => context.decodeAudioData(bytes))
    .then(
      (buffer) => (recording = buffer),
      () => (coming = null),
    );
  return coming;
}

/** A recorded step is louder in the file than it is to be in a fight. */
const LEVEL = 0.38;

/** One foot. With `soft` it comes down without a knock. Until the recording is there, nothing is heard. */
export function playClip(context: BaseAudioContext, out: AudioNode, start: number, { clip, take, pitch, loud }: { clip: StepClip; take: number; pitch: number; loud: number }, soft = false): void {
  const takes = STEP_CLIPS[clip];
  const [from, seconds] = takes[take % takes.length] as readonly [number, number];
  if (!recording) return;
  const [source, volume] = [context.createBufferSource(), context.createGain()];
  source.buffer = recording;
  source.playbackRate.value = pitch;
  const gain = LEVEL * loud * (soft ? 0.6 : 1);
  volume.gain.setValueAtTime(soft ? 0.0001 : gain, start);
  if (soft) volume.gain.linearRampToValueAtTime(gain, start + 0.06);
  source.connect(volume).connect(out);
  // A little more than the foot itself: some browsers begin a decoded file a moment late.
  source.start(start, from, seconds + 0.05);
}
