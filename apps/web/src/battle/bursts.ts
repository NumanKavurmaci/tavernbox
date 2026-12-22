import type { CombatView, GameEvent } from '@dnd/shared';
import { useEffect, useRef, useState } from 'react';
import type { AreaDrawing, AreaMood } from './AreaShape.tsx';

interface Shown {
  key: string;
  area: AreaDrawing;
  mood: AreaMood;
}

/** What lies on the ground or goes around with a creature: Web, Spirit Guardians. */
export const lastingAreas = (areas: CombatView['areas'] = []): Shown[] =>
  areas.map(({ source, casterId, cells, damageType }) => ({
    key: `lasting:${source}:${casterId}`,
    area: { shape: 'squares', feet: 0, squares: cells, damage: damageType },
    mood: 'lasting',
  }));

/** How long an area that went off stays in sight; as long as `map-burst` in battle.css. */
const BURST_MS = 1800;

/** The areas that went off since the fight was last looked at, whoever made them; each is gone after a moment. */
export function useBursts(events: readonly GameEvent[]): Shown[] {
  const seen = useRef(events.at(-1)?.seq ?? 0);
  const [bursts, setBursts] = useState<Shown[]>([]);
  useEffect(() => {
    const fresh = events.flatMap((event) =>
      event.seq > seen.current && event.type === 'combat'
        ? event.events.flatMap((entry, index): Shown[] => {
            if ((entry.type !== 'spell' && entry.type !== 'feature') || !entry.area?.length) return [];
            // The damage that follows says what the area was made of.
            const dealt = event.events.slice(index).find((later) => later.type === 'damage');
            return [{ key: `burst:${event.seq}:${index}`, area: { shape: 'squares', feet: 0, squares: entry.area, damage: dealt?.parts[0]?.type }, mood: 'burst' }];
          })
        : [],
    );
    seen.current = events.at(-1)?.seq ?? seen.current;
    if (fresh.length === 0) return;
    setBursts((now) => [...now, ...fresh]);
    const keys = new Set(fresh.map(({ key }) => key));
    setTimeout(() => setBursts((now) => now.filter(({ key }) => !keys.has(key))), BURST_MS);
  }, [events]);
  return bursts;
}
