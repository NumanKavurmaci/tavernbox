import type { GameView } from './model.ts';

/** What is heard of the lines that came after `last`: a deal, something handed over, a drink, a new level. */
export function cuesOf(events: GameView['events'], last: number, fighting: boolean): Array<'level-up' | 'trade' | 'hand' | 'potion'> {
  return events.flatMap((event) => {
    if (event.seq <= last) return [];
    if (event.type === 'character') return event.kind === 'level_up' ? ['level-up' as const] : event.by ? [event.by] : [];
    // In a fight the drink is played with the turn it is part of.
    return event.type === 'combat' && !fighting && event.events.some((one) => one.type === 'item' && one.item.startsWith('potion')) ? ['potion' as const] : [];
  });
}
