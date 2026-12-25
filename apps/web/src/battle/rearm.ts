import type { TurnOptions } from '@dnd/shared';
import type { Armed } from '../components/Combat.tsx';

/** Which move of the turn this is, whoever it can be aimed at right now. */
export function identityOf(armed: Armed): string {
  switch (armed.kind) {
    case 'attack': {
      const { weapon, extra, haste, bonus, horde, sudden, hew, pole, telekinetic } = armed.option;
      return JSON.stringify(['attack', weapon, extra, haste, bonus, horde, sudden, hew, pole, telekinetic]);
    }
    case 'spell': {
      const { spell, divine, wish, again, from } = armed.option;
      return JSON.stringify(['spell', spell, divine, wish, again, from?.key, from?.level]);
    }
    case 'feature': {
      const { feature, maneuver, ally, choices, targets } = armed.option;
      return JSON.stringify(['feature', feature, maneuver, ally, choices, targets !== undefined]);
    }
    case 'item':
      return JSON.stringify(['item', armed.option.item]);
    case 'power':
      return 'action' in armed.option ? JSON.stringify(['special', armed.option.action]) : JSON.stringify(['power', armed.option.item, armed.option.power]);
    case 'multi':
      return 'multi';
    case 'help':
      return 'help';
  }
}

/** The names of what an option says about others, which changes as creatures come and go. */
const ABOUT_OTHERS: ReadonlySet<string> = new Set(['targets', 'sights', 'sweepTargets', 'wrestleTargets', 'brutalTargets', 'distantTargets', 'teleport', 'calls', 'guests']);
/** What the option asks and costs. A choice made on it stands only while this stays the same. */
const terms = (option: object): string => JSON.stringify(option, (key, value: unknown) => (ABOUT_OTHERS.has(key) ? undefined : value));

/**
 * The move a player was choosing, taken up again after the fight changed around it: with `armed` null where it can no
 * longer be made, and `dropped` for how many of the creatures picked are out of the question now.
 */
export function rearm(armed: Armed, options: TurnOptions): { armed: Armed | null; dropped: number } {
  const gone = { armed: null, dropped: 0 };
  const identity = identityOf(armed);
  const again = <T extends object>(list: readonly T[] | undefined, made: (option: T) => Armed): T | undefined =>
    list?.find((option) => identityOf(made(option)) === identity && terms(option) === terms(armed.option));
  const keep = (picked: readonly string[], targets: readonly string[] | undefined): string[] => picked.filter((id) => targets === undefined || targets.includes(id));
  switch (armed.kind) {
    case 'attack': {
      const option = again(options.attacks, (one) => ({ ...armed, option: one }));
      return option && option.targets.length > 0 ? { armed: { ...armed, option }, dropped: 0 } : gone;
    }
    case 'spell': {
      const option = again([...options.spells, ...(options.itemSpells ?? [])], (one) => ({ ...armed, option: one }));
      if (!option) return gone;
      const picked = keep(armed.picked, [...option.targets, ...(option.distantTargets ?? []), ...(option.guests ?? [])]);
      return { armed: { ...armed, option, picked }, dropped: armed.picked.length - picked.length };
    }
    case 'feature': {
      const option = again(options.features, (one) => ({ ...armed, option: one }));
      if (!option) return gone;
      const picked = keep(armed.picked, option.targets);
      return { armed: { ...armed, option, picked }, dropped: armed.picked.length - picked.length };
    }
    case 'item': {
      const option = again(options.items, (one) => ({ ...armed, option: one }));
      return option ? { armed: { ...armed, option }, dropped: 0 } : gone;
    }
    case 'power': {
      const forms = options.specials?.map((special) => ({ ...special, name: special.action }));
      const option = again([...(options.powers ?? []), ...(forms ?? [])], (one) => ({ ...armed, option: one }));
      if (!option) return gone;
      const picked = keep(armed.picked, option.targets);
      return { armed: { ...armed, option, picked }, dropped: armed.picked.length - picked.length };
    }
    case 'multi': {
      const { multiattack: targets, multiattacks: count = 1 } = options;
      if (!targets) return gone;
      const picked = keep(armed.picked, targets);
      return { armed: { ...armed, option: { ...armed.option, targets, count }, picked }, dropped: armed.picked.length - picked.length };
    }
    case 'help':
      return options.help?.length ? { armed: { kind: 'help', option: { targets: options.help } }, dropped: 0 } : gone;
  }
}
