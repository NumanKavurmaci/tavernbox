import type { Glossary, TermPiece } from '@dnd/srd-data/terms';

/** What a piece of a rule text is: dice, a number to reach, a type of damage, or another term of the rules. */
export type RuleKind = 'dice' | 'dc' | 'damage' | 'term';

export interface RulePiece {
  text: string;
  kind?: RuleKind;
  /** The glossary entry it stands for; for damage, its type. */
  term?: string;
}

export const DAMAGE_TYPES: ReadonlySet<string> = new Set(['acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic', 'radiant', 'slashing', 'thunder']);
const DIFFICULTY: ReadonlySet<string> = new Set(['dc', 'spell-save-dc']);

const DICE = /\b\d+d\d+(?: ?[+−-] ?\d+\b(?! \+))?/gu;
/** "Fire Bolt" and "Cold Weather" are names, not damage. */
const NAME_GOES_ON = /^ (?!Resistance|Immunity|Vulnerability)\p{Lu}\p{Ll}/u;

/** English names that are also the names of spells, or everyday words. */
const ONLY_BY_NAME: ReadonlySet<string> = new Set(['charge', 'heavy', 'light', 'loading', 'reach', 'shield-armor', 'slow', 'thrown']);

/** The glossary, with its terms also found under what the rulebooks call them in English. */
export const withEnglish = (glossary: Glossary): Glossary =>
  Object.fromEntries(
    Object.entries(glossary).map(([id, entry]) => {
      const more = [...(entry.english && !ONLY_BY_NAME.has(id) ? [entry.english] : []), ...(id === 'saving-throw' ? ['saving throw'] : [])];
      return [id, more.length > 0 ? { ...entry, forms: [...(entry.forms ?? [entry.name]), ...more] } : entry];
    }),
  );

/** The words of a rule text that a reader looks for. `read` finds the terms; without it only the dice are marked. */
export function readRules(text: string, read?: (text: string) => TermPiece[]): RulePiece[] {
  const pieces: RulePiece[] = [];
  const plain = (words: string) => {
    let from = 0;
    for (const match of words.matchAll(DICE)) {
      if (match.index > from) pieces.push({ text: words.slice(from, match.index) });
      pieces.push({ text: match[0], kind: 'dice' });
      from = match.index + match[0].length;
    }
    if (from < words.length) pieces.push({ text: words.slice(from) });
  };
  let at = 0;
  let taken = 0;
  for (const { text: words, term } of read?.(text) ?? [{ text }]) {
    at += words.length;
    const own = words.slice(taken);
    taken = 0;
    if (!term) plain(own);
    else if (DAMAGE_TYPES.has(term)) {
      if (NAME_GOES_ON.test(text.slice(at))) plain(own);
      else pieces.push({ text: own, kind: 'damage', term });
    } else if (DIFFICULTY.has(term)) {
      // The number belongs to it: "DC 15".
      const number = /^ \d+/.exec(text.slice(at))?.[0] ?? '';
      taken = number.length;
      pieces.push({ text: own + number, kind: 'dc', term });
    } else pieces.push({ text: own, kind: 'term', term });
  }
  return pieces;
}

/** The type of the damage a text deals, when it deals one. */
export function dealtType(text: string, read?: (text: string) => TermPiece[]): string | undefined {
  const pieces = readRules(text, read);
  return pieces.find(({ kind }, index) => kind === 'damage' && /^ (?:damage|hasar)/.test(pieces[index + 1]?.text ?? ''))?.term;
}

/** Where a spell's text turns to what a higher slot or level adds; the rest of it stands on its own line. */
const MORE = /(?<=[.!?]) (?=(?:Daha y\p{L}+ (?:bir )?|\p{Lu}st )seviye|Using a Higher-Level Spell Slot\.)/u;

export const paragraphsOf = (text: string): string[] => text.split(/\n+/).flatMap((line) => line.split(MORE));
