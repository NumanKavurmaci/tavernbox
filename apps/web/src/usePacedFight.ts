import { useEffect, useReducer, useRef } from 'react';
import type { CombatView, GameEvent } from '@dnd/shared';
import { beatsOf, before, type Beat } from './battle/replay.ts';
import { taleOf } from './battle/voices.ts';
import { foughtAt } from './logLines.ts';
import type { FightOver, GameView } from './model.ts';
import { isFast } from './pace.ts';
import { ownRoll } from './useHeldResult.ts';

const lastOf = (events: readonly GameEvent[]): number => events.at(-1)?.seq ?? -1;

/** Where a fight that has just begun starts in the log. */
const beginning = (events: readonly GameEvent[]): number => events.findLastIndex((event) => event.type === 'combat' && event.events.some(({ type }) => type === 'combat_start'));

/** The last thing that happened in a fight. */
const lastBlow = (events: readonly GameEvent[]): number => events.findLast(({ type }) => type === 'combat')?.seq ?? -1;

/** Whether these events call a creature in that this view of the fight does not show. */
const callsUnseen = (events: readonly GameEvent[], combat: CombatView | null): boolean =>
  events.some((event) => event.type === 'combat' && event.events.some((one) => one.type === 'summon' && !combat?.combatants.some(({ id }) => id === one.creatureId)));

type Over = Omit<FightOver, 'close'>;

/**
 * Whether these events end a fight, over the field as the last of them left it; `undefined` when they
 * say nothing of it, `null` when a new one begins.
 */
function endOf(events: readonly GameEvent[], field: CombatView | null): Over | null | undefined {
  let over: Over | null | undefined;
  for (const event of events) {
    if (event.type !== 'combat') continue;
    for (const one of event.events) {
      if (one.type === 'combat_start') over = null;
      else if (one.type === 'combat_end' && field) {
        const { options: _, ...combat } = field;
        over = { winner: one.winner, xp: one.xp, combat };
      }
    }
  }
  return over;
}

/**
 * The server sends the enemies' turns all at once, with the fight as it stands after them. This plays
 * them one after the other: until it is done the screens get the fight, the story and the Hit Points
 * as they were at that moment, and no move is taken. A fight that is over stays in sight with how it
 * ended, until the player goes back to the story.
 */
export function usePacedFight(game: GameView): GameView {
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  const state = useRef<{ shown: GameView; seen: number; joined: boolean; beats: Beat[]; index: number; over: Over | null; blow: number; fight: CombatView | null; stale: CombatView | null }>({ blow: -1, fight: null, stale: null, shown: game, seen: lastOf(game.events), joined: false, beats: [], index: 0, over: null });
  const now = state.current;

  const newest = lastOf(game.events);
  // The log tells of a blow a moment before the fight shows it: until then this is the fight from before it.
  const blow = lastBlow(game.events);
  if (blow !== now.blow) now.stale = now.fight;
  now.blow = blow;
  now.fight = game.combat;
  // Whoever arrives, comes back, looks away or plays at a fast table finds the table as it is.
  if (game.status !== 'open' || !now.joined || document.visibilityState === 'hidden' || isFast()) {
    if (isFast()) now.over = null;
    else if (now.joined) {
      const field = now.beats.at(-1)?.combat ?? now.shown.combat;
      const fresh = game.events.filter(({ seq }) => seq > now.seen);
      const over = endOf(fresh, field && (beatsOf(fresh, field, undefined, game.combat).at(-1)?.combat ?? field));
      if (over !== undefined) now.over = over;
    }
    now.joined = game.status === 'open';
    now.beats = [];
    now.index = 0;
    now.shown = game;
    now.seen = newest;
  }
  let playing = now.index < now.beats.length;
  let awaited: CombatView | null = null;
  if (!playing) {
    const last = now.beats.at(-1);
    // What came in the meantime goes on from where the last beat left the fight.
    if (last) now.shown = { ...now.shown, combat: last.combat, events: game.events.filter(({ seq }) => seq <= now.seen) };
    const { shown } = now;
    let start = shown.combat;
    let fresh = game.events.filter(({ seq }) => seq > now.seen);
    if (!start && game.combat) {
      const from = beginning(game.events);
      fresh = from < 0 ? [] : game.events.slice(from);
      start = before(fresh, game.combat);
    }
    // Only the fight itself shows who has just been called in.
    if (start && game.combat && game.combat === now.stale && callsUnseen(fresh, game.combat)) awaited = start;
    else {
      now.beats = [];
      if (start && fresh.length > 0) {
        const known = foughtAt(game.events, start);
        now.beats = beatsOf(fresh, start, taleOf(game.events, (id) => known.get(id), game.settings?.current.voices ?? 'speech'), game.combat);
      }
      now.index = 0;
      now.seen = newest;
      // The log can tell of the end a moment before the fight itself is gone.
      const over = endOf(fresh, now.beats.at(-1)?.combat ?? start);
      if (over !== undefined) now.over = over;
      playing = now.beats.length > 0;
      if (!playing) now.shown = game;
    }
  }

  // One's own die is read first; its card lies over the map.
  const reading = playing && now.index === 0 && Boolean(ownRoll(game) && !ownRoll(game)?.spare);
  const beat = playing && !reading ? now.beats[now.index] : undefined;
  useEffect(() => {
    if (!beat) return;
    const timer = setTimeout(() => {
      state.current.index += 1;
      redraw();
    }, beat.ms);
    return () => clearTimeout(timer);
  }, [beat]);
  const skip = useRef(() => {
    state.current.index = state.current.beats.length;
    redraw();
  });

  const close = useRef(() => {
    state.current.over = null;
    redraw();
  });

  if (awaited) return { ...game, party: now.shown.party, combat: awaited, events: game.events.filter(({ seq }) => seq <= now.seen), rollRequest: null, rolling: true };
  if (!playing) return now.over && !game.combat ? { ...game, fightOver: { ...now.over, close: close.current } } : game;
  const { party, draft, gmBusy, suggestions, events, combat } = now.shown;
  const told = Math.max(lastOf(events), beat?.told ?? now.beats[now.index - 1]?.told ?? -1);
  return {
    ...game,
    party,
    draft,
    gmBusy,
    suggestions,
    combat: beat?.combat ?? now.beats[now.index - 1]?.combat ?? combat ?? now.beats[0]!.combat,
    events: game.events.filter(({ seq }) => seq <= told),
    rollRequest: null,
    rolling: true,
    ...(beat ? { beat } : {}),
    skipReplay: skip.current,
  };
}
