import { readFileSync } from 'node:fs';
import { translate } from '../page/translate.mjs';

/** The languages the whole game can be played in; the host chooses one of them. */
export const OFFERED = ['tr', 'en'];
/** What the game server plays in when nothing was chosen. */
export const DEFAULT = 'tr';

/** The language the host chose for the game and this panel; null when they have not chosen yet. */
export function chosenLanguage(env) {
  const id = env.values().GAME_LANGUAGE?.trim().toLowerCase();
  return OFFERED.includes(id) ? id : null;
}

/**
 * Says something outside the panel's page, in the chosen language or else in
 * that of this computer, as Tavernbox.exe does.
 */
export function say(env, text) {
  const spoken = Intl.DateTimeFormat().resolvedOptions().locale.split('-')[0];
  const language = chosenLanguage(env) ?? (spoken === DEFAULT ? DEFAULT : 'en');
  return language === 'tr' ? text : translate(JSON.parse(readFileSync(new URL('../page/en.json', import.meta.url), 'utf8')), text);
}
