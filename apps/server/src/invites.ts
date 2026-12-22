import { randomInt } from 'node:crypto';

/** Letters and digits that are not mistaken for each other when read aloud. */
const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 8;
const MAX_SLUG_LENGTH = 40;

export const newSignupCode = (): string => Array.from({ length: CODE_LENGTH }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join('');

/** Spaces, dashes and letter case do not matter when a code is typed. */
export const signupCodeKey = (code: string): string => code.replace(/[\s-]/g, '').toUpperCase();

const LETTERS: Record<string, string> = { ı: 'i', ğ: 'g', ü: 'u', ş: 's', ö: 'o', ç: 'c' };

/** The web address a table's name suggests: "Numan'ın Masası" becomes numanin-masasi. */
export function slugOf(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[ığüşöç]/g, (letter) => LETTERS[letter]!)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f'’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, MAX_SLUG_LENGTH - 4)
    .replace(/^-+|-+$/g, '');
  return slug.length >= 3 ? slug : ['masa', slug].filter(Boolean).join('-');
}

/** The first of name, name-2, name-3… that no other table has. */
export function freeSlug(wanted: string, taken: ReadonlySet<string>): string {
  if (!taken.has(wanted)) return wanted;
  let count = 2;
  while (taken.has(`${wanted}-${count}`)) count += 1;
  return `${wanted}-${count}`;
}
