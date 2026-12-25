import { currentLanguage } from './i18n.ts';

/** How a sentence says that a spell is not cast, that it is still going, and that it is cast after all. */
const TELLS: Readonly<Record<string, { not: RegExp; going: RegExp; casts: RegExp }>> = {
  tr: {
    not: /\p{L}m[ıiuüae](?:yor|yaca[kğ]|yece[kğ]|d[ıiuü]m)|(?<!\p{L})(?:yap|kullan)ma(?:m|yal[ıi]m)(?!\p{L})|vazge[çc]/iu,
    going: /(?<!\p{L})(?:h[âa]l[âa]|halen|zaten|s[üu]r[üu]yor|s[üu]rer|devam ediyor)(?!\p{L})/iu,
    casts: /(?<!\p{L})(?:yap|kullan|at)(?:[ıi]yor|ar|aca[kğ]|ay[ıi]m)/iu,
  },
  en: { not: /\b(?:not|never|cannot|\p{L}+n['’]t) (?:\p{L}+ )?(?:cast|use)/iu, going: /\b(?:still|already)\b/i, casts: /\b(?:cast|use)\b/i },
};

/** Whether the sentence only speaks of a spell, without casting it. */
export function onlyTold(sentence: string): boolean {
  const tells = TELLS[currentLanguage()];
  return tells !== undefined && (tells.not.test(sentence) || (tells.going.test(sentence) && !tells.casts.test(sentence)));
}
