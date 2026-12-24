import type { TurnOptions } from '@dnd/shared';

/** Free exchanges of one resource for another or of one form for the next: they are always there, and no move of the turn. */
const EXCHANGES: ReadonlySet<string> = new Set([
  'elemental-epitome', 'font-of-inspiration', 'font-of-magic', 'illusory-self', 'nature-magician', 'starry-form', 'wild-resurgence',
]);

/** Whether a spell can be cast now at all: one that names creatures needs somebody in reach. */
const castable = ({ target, targets, calls, teleport }: TurnOptions['spells'][number]): boolean => target?.type !== 'creatures' || targets.length > 0 || calls !== undefined || teleport !== undefined;

/** Whether ending the turn is all that is left of it. Letting go of Concentration is no move either. */
export function nothingLeft(options: TurnOptions): boolean {
  if (!options.canAct) return true;
  const { attacks, spells, itemSpells = [], features, items, standardActions } = options;
  return (
    (options.steps ? options.steps.length === 0 : options.movement <= 0) &&
    !options.canStand &&
    !attacks.some(({ targets }) => targets.length > 0) &&
    ![...spells, ...itemSpells].some(castable) &&
    !features.some(({ feature, cost, targets }) => !(cost === 'free' && EXCHANGES.has(feature)) && targets?.length !== 0) &&
    [items, standardActions, options.powers, options.specials, options.help, options.escapes, options.mounts, options.riding?.actions].every((list) => !list?.length) &&
    !options.riding?.dismount
  );
}
