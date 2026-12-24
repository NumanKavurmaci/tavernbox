import type { GameEvent } from '@dnd/shared';
import type { IconName } from '../iconPaths.ts';
import { t } from '../i18n.ts';
import { termName } from '../labels.ts';
import { foughtAt } from '../logLines.ts';

/** One line of what a fight is remembered for. */
export interface TaleLine {
  icon: IconName;
  text: string;
}

/** What all of a creature's entries come to, the largest first. */
const ranked = (sums: ReadonlyMap<string, number>): Array<[string, number]> => [...sums].sort(([, a], [, b]) => b - a);

/**
 * What the party did in the fight that has just ended: the heaviest blow, who healed the most and who
 * landed Critical Hits. Only the party's own deeds are told, so nothing of an enemy's Hit Points or
 * Armor Class comes out. A log that does not reach back to the start of the fight tells nothing.
 */
export function fightTale(events: readonly GameEvent[]): TaleLine[] {
  const from = events.findLastIndex((event) => event.type === 'combat' && event.events.some(({ type }) => type === 'combat_start'));
  if (from < 0) return [];
  const fought = events.slice(from);
  const known = foughtAt(fought);
  const friend = (id: string | undefined): string | undefined => {
    const one = id === undefined ? undefined : known.get(id);
    return one && one.side !== 'enemy' ? one.name : undefined;
  };
  let blow: { name: string; source: string; amount: number } | undefined;
  const healed = new Map<string, number>();
  const criticals = new Map<string, number>();
  const add = (sums: Map<string, number>, name: string, amount: number): void => void sums.set(name, (sums.get(name) ?? 0) + amount);
  for (const event of fought) {
    if (event.type !== 'combat') continue;
    for (const one of event.events) {
      if (one.type === 'damage') {
        const name = friend(one.sourceId);
        if (name !== undefined && friend(one.targetId) === undefined && one.amount > (blow?.amount ?? 0)) blow = { name, source: one.source, amount: one.amount };
      } else if (one.type === 'heal') {
        const name = friend(one.sourceId);
        if (name !== undefined && friend(one.targetId) !== undefined && one.amount > 0) add(healed, name, one.amount);
      } else if (one.type === 'attack' && one.critical) {
        const name = friend(one.attackerId);
        if (name !== undefined) add(criticals, name, 1);
      }
    }
  }
  const [healer] = ranked(healed);
  const struck = ranked(criticals);
  return [
    ...(blow ? [{ icon: 'deadly-strike' as const, text: t('En ağır vuruş: {name}, {source} ile {amount} hasar', { ...blow, source: termName(blow.source) }) }] : []),
    ...(healer ? [{ icon: 'heart-plus' as const, text: t('En çok iyileştiren: {name}, {amount} Sağlık Puanı', { name: healer[0], amount: healer[1] }) }] : []),
    ...(struck.length > 0 ? [{ icon: 'dice-twenty-faces-twenty' as const, text: t('Kritik Vuruş: {names}', { names: struck.map(([name, times]) => (times > 1 ? `${name} (${times})` : name)).join(', ') }) }] : []),
  ];
}
