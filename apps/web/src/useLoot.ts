import { useCallback, useEffect, useRef, useState } from 'react';
import type { EquipmentItem, GameView, PartyMember } from './model.ts';

/** What a character has just got. */
export interface Loot {
  key: string;
  who: string;
  mine: boolean;
  /** The coins came out of a friend's purse. */
  passed: boolean;
  gp: number;
  items: ReadonlyArray<EquipmentItem>;
}

type Bag = NonNullable<PartyMember['equipment']>;
/** More than this at once would fill the screen; the story has them all. */
const MOST = 4;

const countIn = (bag: Bag, key: string): number => bag.items.find((item) => item.key === key)?.count ?? 0;
const same = (a: Bag, b: Bag): boolean => a.gp === b.gp && a.items.length === b.items.length && a.items.every(({ key, count }) => countIn(b, key) === count);

/** What is in a bag now that was not there before. */
export function gained(before: Bag, now: Bag): Pick<Loot, 'gp' | 'items'> {
  return {
    gp: Math.max(0, Math.round((now.gp - before.gp) * 100) / 100),
    items: now.items.flatMap((item) => {
      const more = item.count - countIn(before, item.key);
      return more > 0 ? [{ ...item, count: more }] : [];
    }),
  };
}

/** Something paid for something: the player did that at the counter just now, so it is no news. */
export function traded(before: Bag, now: Bag): boolean {
  const [got, given] = [gained(before, now), gained(now, before)];
  return (got.items.length > 0 && given.gp > 0) || (got.gp > 0 && given.items.length > 0);
}

/**
 * Tells of things and coins that come to someone. The log says that a bag changed hands with the
 * story, the bags themselves say how. What was there when the player arrived is not news.
 */
export function useLoot({ status, events, party }: GameView): { loot: readonly Loot[]; dismiss: (key: string) => void; clear: () => void } {
  const [loot, setLoot] = useState<readonly Loot[]>([]);
  const state = useRef({ joined: false, seen: -1, bags: new Map<string, Bag>(), waiting: new Set<string>() });
  useEffect(() => {
    const now = state.current;
    const open = status === 'open';
    const newest = events.at(-1)?.seq ?? -1;
    if (!open || !now.joined) {
      now.joined = open;
      now.waiting.clear();
      now.bags = new Map(party.flatMap(({ id, equipment }) => (equipment ? [[id, equipment] as const] : [])));
    } else {
      for (const event of events) if (event.seq > now.seen && event.type === 'character' && event.kind === 'items') now.waiting.add(event.characterId);
      const fresh: Loot[] = [];
      const passed = party.some(({ id, equipment }) => equipment && equipment.gp < (now.bags.get(id)?.gp ?? 0));
      for (const { id, name, isMe, equipment } of party) {
        if (!equipment) continue;
        const before = now.bags.get(id);
        if (before && now.waiting.has(id)) {
          // The word of it can come a moment before the bag.
          if (same(before, equipment)) continue;
          now.waiting.delete(id);
          const more = gained(before, equipment);
          if (!traded(before, equipment) && (more.gp > 0 || more.items.length > 0)) fresh.push({ key: `${newest}:${id}`, who: name, mine: isMe, passed, ...more });
        }
        now.bags.set(id, equipment);
      }
      if (fresh.length > 0) setLoot((all) => [...all, ...fresh].slice(-MOST));
    }
    now.seen = newest;
  }, [status, events, party]);
  const dismiss = useCallback((key: string) => setLoot((all) => all.filter((one) => one.key !== key)), []);
  const clear = useCallback(() => setLoot([]), []);
  return { loot, dismiss, clear };
}
