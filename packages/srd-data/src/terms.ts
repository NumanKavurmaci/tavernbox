/**
 * The rules terms a player may not know: what each is called in the table's
 * language, how it is found in a text, and what it means. The entries are in
 * packages/srd-data/{tr,en}/glossary.json, under the same ids in both.
 */
export interface GlossaryEntry {
  name: string;
  /** What the rulebooks call it, where `name` is a translation. */
  english?: string;
  /** The stems to look for, where the name itself is not the stem: "Direnç" is also met as "Direnci". */
  forms?: readonly string[];
  /** An ordinary word too: at the start of a sentence it is only a term where the text goes on as for one ("Ateş hasarı"). */
  common?: boolean;
  text: string;
}

export type Glossary = Readonly<Record<string, GlossaryEntry>>;

export interface TermPiece {
  text: string;
  /** The id of the glossary entry these words stand for. */
  term?: string;
}

/** Turkish endings, one after another, and the English plural and possessive. */
const ENDINGS = "(?:['’]?(?:l[ae]r|l[ıiuü](?:k|ğ)?|s[ıiuü]z|y[ıiuü]|y?[ıiuüae]|[ıiuüae]?n[ıiuü]?n?|n?[dt][ae]n?|y?l[ae]|c[ae]|[ıiuü]?m|d[ıiuü]r|yk[ea]n|ki|n[ae]|s[ıiuü]|es|s))*['’]?";

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Splits texts into rules terms and the words between them. The longest term wins, and a term is written with its capital, unless its entry has a form without one. */
export function termReader(glossary: Glossary): (text: string) => TermPiece[] {
  const stems = Object.entries(glossary)
    .flatMap(([id, { name, forms }]) => (forms ?? [name]).map((stem) => ({ id, stem })))
    .sort((a, b) => b.stem.length - a.stem.length);
  const idOf = new Map(stems.map(({ id, stem }) => [stem, id]));
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(${stems.map(({ stem }) => escaped(stem)).join('|')})${ENDINGS}(?![\\p{L}\\p{N}])`, 'gu');
  return (text) => {
    const pieces: TermPiece[] = [];
    let from = 0;
    for (const match of text.matchAll(pattern)) {
      const id = idOf.get(match[1]!)!;
      const after = text.slice(match.index + match[0].length);
      const opens = /(?:^|[.!?:;]\s+|\n)$/.test(text.slice(0, match.index));
      if (glossary[id]!.common && opens && !/^,? (?:(?:bir )?silah|hasar|damage|zırh|weapon|(?:ya da|ve|and|or|olur)(?!\p{L}))/u.test(after)) continue;
      // The apostrophe that closes a quotation is not a part of the word.
      const word = match[0].replace(/['’]$/, '');
      if (match.index > from) pieces.push({ text: text.slice(from, match.index) });
      pieces.push({ text: word, term: id });
      from = match.index + word.length;
    }
    if (from < text.length) pieces.push({ text: text.slice(from) });
    return pieces;
  };
}
