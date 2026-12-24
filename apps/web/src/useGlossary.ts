import { useEffect, useState } from 'react';
import { termReader, type Glossary, type TermPiece } from '@dnd/srd-data/terms';
import { currentLanguage } from './i18n.ts';
import { withEnglish } from './ruleWords.ts';

export interface RuleGlossary {
  terms: Glossary;
  read: (text: string) => TermPiece[];
}

let glossary: RuleGlossary | null = null;
let coming: Promise<void> | undefined;

async function load() {
  const { default: terms } = await (currentLanguage() === 'en' ? import('@dnd/srd-data/en/glossary.json') : import('@dnd/srd-data/tr/glossary.json'));
  glossary = { terms, read: termReader(withEnglish(terms)) };
}

/** The rules terms in the table's language and what finds them in a text; null until they are here. */
export function useGlossary(): RuleGlossary | null {
  const [, redraw] = useState(glossary !== null);
  useEffect(() => {
    if (glossary) return;
    let wanted = true;
    // Without the terms a text is still there to read.
    (coming ??= load().catch(() => void (coming = undefined))).then(() => wanted && redraw(glossary !== null));
    return () => {
      wanted = false;
    };
  }, []);
  return glossary;
}
