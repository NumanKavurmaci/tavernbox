import { DEFAULT_LANGUAGE, type Language } from '@dnd/srd-data';

/**
 * How the GM's prose should read, for any game with or without a scenario. The
 * scenario files follow the same rules; `prose.test.ts` checks the ones that
 * can be counted. Kept short on purpose: it sits in the GM's system prompt.
 */
const CRAFT: readonly string[] = [
  'Set a scene with one concrete image and one sense other than sight, then what is happening there right now. Put the most pressing thing last.',
  'Show it and stop. Do not name the feeling, explain what an image meant, repeat it in other words, or close on a moral or a summary.',
  "The players own their characters: never decide what a character says, thinks, feels or does beyond what the player wrote. Show what the world does and let the player react.",
  'Every turn changes something the players can see: a door, a face, a distance, a price. A failed roll costs something and opens another way; it never just stops the story.',
  "Non-player characters answer from their own wants and fears, not from the plot's needs, in short lines and each in a voice of their own. A sample line in the notes shows the rhythm; do not recite it.",
  'Build dread by holding back: a sound, a trace or a frightened witness first, the thing itself later, and only as much of it as the light shows.',
  'When feeling runs highest, write plainest: fewer adjectives, no simile, one small gesture.',
  'When several characters act, give each one, by name, a result of their own.',
  'Vary the shape: do not open two turns the same way or bring back an image, a gesture or a sentence pattern from the last few turns.',
];

/** What good prose means in one language and not in another. */
const LANGUAGE_CRAFT: Record<Language, string> = {
  tr: 'Write Turkish as a good storyteller speaks it, not as a translation: exact verbs, everyday words, pronouns dropped where the verb carries them, at most one "gibi" in a turn, and -mış for hearsay, legend and what someone has only just noticed.',
  en: 'Write plain, idiomatic English with strong verbs in the active voice and contractions in speech. Use the second person and the present tense, at most one simile in a turn, and no filler such as "a sense of" or "seems to".',
};

export const narrationCraft = (language: Language = DEFAULT_LANGUAGE): readonly string[] => [...CRAFT, LANGUAGE_CRAFT[language]];

export const NARRATION_CRAFT: readonly string[] = narrationCraft();
