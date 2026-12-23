import { findServer } from '../serverUrl.ts';

/** A spell as /api/guide/spells gives it. Texts of the SRD in it are in English; words.ts says them in the page's language. */
export interface GuideSpell {
  index: string;
  name: string;
  /** 0 is a cantrip. */
  level: number;
  school: string;
  classes: string[];
  castingTime: string;
  range: string;
  components: string[];
  material?: string;
  duration: string;
  concentration: boolean;
  ritual: boolean;
  attack?: 'melee' | 'ranged';
  save?: { ability: string; onSuccess: 'none' | 'half' | 'other' };
  damage?: { type?: string; bySlotLevel?: Record<string, string>; byCharacterLevel?: Record<string, string> };
  /** By slot level; "MOD" stands for the spellcasting ability modifier. */
  healing?: Record<string, string>;
  area?: { shape: string; size: number };
  /** False when the engine has no mechanics for the spell and the GM decides what it does. */
  supported: boolean;
}

let spells: Promise<GuideSpell[]> | undefined;

async function fetchSpells(): Promise<GuideSpell[]> {
  const { url } = await findServer(null);
  const answer = await fetch(new URL('/api/guide/spells', url));
  if (!answer.ok) throw new Error(`/api/guide/spells: ${answer.status}`);
  return (await answer.json()) as GuideSpell[];
}

/** Asks once for as long as the page is open; after a failure the next call asks again. */
export function guideSpells(): Promise<GuideSpell[]> {
  return (spells ??= fetchSpells().catch((problem: unknown) => {
    spells = undefined;
    throw problem;
  }));
}
