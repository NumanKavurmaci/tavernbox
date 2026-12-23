import type { Check } from './table.ts';

/** Marks the checks that make up the figure for how strong the prose is. */
export const PROSE = 'Anlatım gücü: ';

/** Pictures every game has already had, and feelings told where something should be shown. */
const STOCK =
  /kefen gibi|bir atmosfer|derin bir sessizlik|ölüm sessizliği|tehlikenin (?:gölgesi|kokusu)|zaman(?:ın)? dur(?:du|muş)|kaderin(?:iz)?|(?:umutsuzluk|korku|hüzün|gerilim|tedirginlik|endişe|ürperti|çaresizlik|zafer duygusu)\p{L}*(?:\s+\p{L}+){0,3}\s+(?:hissed|kapl|sar|çök|dol)\p{L}*/giu;
/** Words that set a mood and show nothing. One is colour, more are fog. */
const MOOD = /(?<!\p{L})(?:sessizli|boğucu|uğursuz|ağır bir|derin bir|yankılan|ritmik|gölge|tekinsiz|belli belirsiz|görünüyor)\p{L}*/giu;
const SIMILE = /(?<!\p{L})(?:gibi|sanki|adeta|misali)(?!\p{L})/giu;
/** "anlık bir anlığına": one stem said twice in a row. "yavaş yavaş" is good Turkish. */
const DOUBLED = /(?<!\p{L})(\p{L}{4})(\p{L}*)\s+(?:bir\s+)?\1(\p{L}*)(?!\p{L})/giu;
/** "sırt sırta", "soluk soluğa", "atılır atılmaz" are doubled as they should be. */
const GOOD_PAIR = /^\p{L}{4,6}\s+\p{L}+[ae]$|m[ae]z$/iu;
const MOST_SENTENCES = 8;

const sentences = (text: string): string[] => text.split(/(?<=[.!?…]["”]?)\s+|\n+/).map((part) => part.trim()).filter(Boolean);

/** How much of a turn may be phrases of the turns just before it. The first real game reached 0.21 on average, and its players noticed. */
const MOST_ECHO = 0.25;

const phrases = (text: string): Set<string> =>
  new Set(
    sentences(text.replace(/["“][^"”]*["”]/g, ' ')).flatMap((sentence) => {
      const words = (sentence.toLowerCase().match(/\p{L}+/gu) ?? []).map((word) => word.slice(0, 5));
      return words.slice(1).flatMap((word, index) => (word.length > 2 && words[index]!.length > 2 ? [`${words[index]} ${word}`] : []));
    }),
  );

/** The share of the pairs of words, speech left out, that the given earlier stories hold already. */
export function echo(narration: string, before: readonly string[]): number {
  const now = phrases(narration);
  const known = new Set(before.flatMap((story) => [...phrases(story)]));
  return now.size === 0 ? 0 : [...now].filter((phrase) => known.has(phrase)).length / now.size;
}

export const tooMuchEcho = (narration: string, before: readonly string[]): boolean => echo(narration, before) > MOST_ECHO;

/** What can be counted about the prose of a turn. How it reads is for the judge, or for a person. `told` is what the GM had before it. */
export function proseChecks(narration: string, told: string): Check[] {
  const check = (name: string, wrong: readonly string[]): Check => ({ name: `${PROSE}${name}`, ok: wrong.length === 0, severity: 'warn', ...(wrong.length > 0 ? { detail: wrong.join('; ') } : {}) });
  const all = (pattern: RegExp) => [...narration.matchAll(pattern)];
  const similes = all(SIMILE).map(([word]) => word);
  const mood = all(MOOD).map(([word]) => word);
  const parts = sentences(narration);
  return [
    check('kalıp cümle ve adı konmuş duygu yok', all(STOCK).map(([phrase]) => phrase)),
    check('en çok bir belirsiz hava sözcüğü var', mood.length > 1 ? mood : []),
    check('en çok bir benzetme var', similes.length > 1 ? similes : []),
    check('aynı kökü art arda kullanmıyor', all(DOUBLED).filter(([phrase, , first, second]) => first!.toLowerCase() !== second!.toLowerCase() && !GOOD_PAIR.test(phrase)).map(([phrase]) => phrase)),
    check('önceki anlatımın cümlesini yinelemiyor', parts.filter((part, index) => part.length >= 25 && (told.includes(part) || parts.indexOf(part) !== index))),
    check(`en çok ${MOST_SENTENCES} cümle`, parts.length > MOST_SENTENCES ? [`${parts.length} cümle`] : []),
  ];
}
