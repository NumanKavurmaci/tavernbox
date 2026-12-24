import type { CombatView } from '@dnd/shared';
import { useEffect, useState } from 'react';
import type { AreaDrawing, AreaMood } from './AreaShape.tsx';
import type { Beat } from './replay.ts';

interface Shown {
  key: string;
  area: AreaDrawing;
  mood: AreaMood;
}

/** What lies on the ground or goes around with a creature: Web, Spirit Guardians. */
export const lastingAreas = (areas: CombatView['areas'] = []): Shown[] =>
  areas.map(({ source, casterId, cells, damageType, veil, shelter }) => ({
    key: `lasting:${source}:${casterId}`,
    area: { shape: 'squares', feet: 0, squares: cells, damage: damageType, source, veil, shelter },
    mood: 'lasting',
  }));

/** The area of a beat in which one went off. */
export const burstOf = ({ key, burst, act }: Beat): Shown[] =>
  burst ? [{ key: `burst:${key}`, area: { shape: 'squares', feet: 0, squares: [...burst.cells], damage: burst.damage, source: act?.what }, mood: 'burst' }] : [];

/** How long what a beat shows stays in sight, also while the next one goes on; as long as `map-burst` and `map-mark` in battle.css. */
const LINGER_MS = 2200;

/** The beats that still leave something in sight. */
export function useLingering(beat: Beat | undefined): Beat[] {
  const [beats, setBeats] = useState<Beat[]>([]);
  useEffect(() => {
    if (!beat || (!beat.burst && beat.marks.length === 0 && !beat.fallen && !beat.strike && !beat.cast)) return;
    setBeats((now) => [...now.filter(({ key }) => key !== beat.key), beat]);
    // Not cleared with the beat: it outlasts it.
    setTimeout(() => setBeats((now) => now.filter((one) => one !== beat)), LINGER_MS);
  }, [beat]);
  return beats;
}
