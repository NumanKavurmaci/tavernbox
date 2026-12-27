import { useEffect, useState } from 'react';
import { currentLanguage, t } from '../../i18n.ts';
import { abilityFullName, termName } from '../../labels.ts';
import type { Creature } from '../contract.ts';
import { effectName } from '../effects.ts';

export interface State {
  /** What the text is filed under. */
  id: string;
  name: string;
  /** Whose doing it is and when it ends, as far as the server tells. */
  notes: string[];
}

type Known = NonNullable<Creature['states']>[number];

function notesOf({ by, until, concentration, save }: Known, nameOf: (id: string) => string | undefined): string[] {
  const source = by && nameOf(by);
  const turn = until && nameOf(until.of);
  const end =
    !until || !turn ? null
    : until.turns > 1 ? t('en çok {turns} raunt daha', { turns: until.turns })
    : until.at === 'start' ? t('{name} sırası gelince biter', { name: turn })
    : t('{name} turunu bitirince biter', { name: turn });
  return [
    source && t('Kimden: {name}', { name: source }),
    end,
    save && t('turunun sonunda {ability} Kurtarma Atışıyla kurtulabilir', { ability: abilityFullName(save) }),
    concentration && t('Konsantrasyon bozulursa biter'),
  ].filter((note) => typeof note === 'string');
}

/** What lies on a creature: its conditions, then what lasts on it, then the spell it keeps going. */
export function statesOf(fighter: Creature, everybody: readonly Creature[]): State[] {
  const nameOf = (id: string) => everybody.find((one) => one.id === id)?.name;
  const found = new Map<string, State>();
  const add = (id: Known['id'], name: string | null) => {
    // Two effects of one name do the same: Ray of Frost and Slasher both slow.
    if (!name || found.has(name)) return;
    const notes = (fighter.states ?? []).filter((state) => state.id === id).flatMap((state) => notesOf(state, nameOf));
    found.set(name, { id, name, notes: [...new Set(notes)] });
  };
  for (const id of fighter.conditions) add(id, termName(id));
  for (const id of fighter.effects) {
    // A form with several faces says which one it has on: Starry Form (Dragon).
    const choice = fighter.states?.find((state) => state.id === id)?.choice;
    const name = effectName(id);
    add(id, name && choice ? `${name} (${termName(choice)})` : name);
  }
  const spell = fighter.concentration && termName(fighter.concentration);
  if (spell && !found.has(spell)) found.set('concentration', { id: 'concentration', name: `${t('Konsantrasyon')}: ${spell}`, notes: [] });
  return [...found.values()];
}

type Texts = Readonly<Record<string, string>>;
let texts: Promise<Texts> | undefined;
export const stateTexts = (): Promise<Texts> => (texts ??= (currentLanguage() === 'en' ? import('./en/states.json') : import('./tr/states.json')).then((file) => file.default));

/** A line on what each state does; empty until it is here. */
export function useStateTexts(): Texts {
  const [known, setKnown] = useState<Texts>({});
  useEffect(() => {
    let wanted = true;
    // Without the lines the card still tells the names.
    stateTexts().then((all) => wanted && setKnown(all), () => (texts = undefined));
    return () => {
      wanted = false;
    };
  }, []);
  return known;
}
