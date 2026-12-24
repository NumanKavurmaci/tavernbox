import type { CombatView, FoeView, RollRequestView } from '@dnd/shared';

/** Who the party is up against, kind by kind. While the players still roll their Initiative there is no fight yet, and only the request can tell. */
export function foesOf(combat: CombatView | null, request: Pick<RollRequestView, 'foes'> | null | undefined): readonly FoeView[] {
  if (!combat) return request?.foes ?? [];
  const kinds = new Map<string, FoeView>();
  for (const one of combat.combatants as ReadonlyArray<CombatView['combatants'][number] & { look?: string }>) {
    if (one.side !== 'enemy' || one.unseen) continue;
    const name = one.name.replace(/ \d+$/, '');
    const same = kinds.get(`${one.ref}:${name}`);
    if (same) same.count += 1;
    else kinds.set(`${one.ref}:${name}`, { ref: one.ref, name, count: 1, ...(one.look ? { look: one.look } : {}) });
  }
  return [...kinds.values()];
}
