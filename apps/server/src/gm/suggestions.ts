/**
 * The GM ends its narration with a marker line and a few options for the
 * players. They travel inside the narration instead of through a tool, because
 * every tool call costs a whole extra model call with the full prompt.
 */

/** The line that separates the narration from the options. */
export const SUGGESTION_MARKER = '>>>';

/** How many options one player is shown. */
const MAX_SHOWN = 4;
/** How many a turn may hold in all: some for everyone and one or two for each character. */
export const MAX_SUGGESTIONS = 10;
const MAX_LENGTH = 80;

export interface SplitNarration {
  narration: string;
  suggestions: string[];
}

/** Position of the marker at the start of a line, or -1. Some models put every option behind a marker of its own. */
function markerIndex(text: string): number {
  const match = /(^|\n)[ \t]*>>>/.exec(text);
  return match ? match.index + (match[1] ? 1 : 0) : -1;
}

/** Separates what the players read from the options offered as buttons. */
export function splitNarration(text: string): SplitNarration {
  const at = markerIndex(text);
  if (at < 0) return { narration: text.trim(), suggestions: [] };
  const suggestions = text
    .slice(at)
    .split('\n')
    .map((line) => line.replace(/^\s*>>>/, '').replace(/^[\s\-*•\d.)]+/, '').trim())
    // A line without letters is a marker too, such as a closing <<<.
    .filter((line) => line.length >= 2 && /\p{L}/u.test(line))
    .map((line) => (line.length > MAX_LENGTH ? `${line.slice(0, MAX_LENGTH - 1).trimEnd()}…` : line))
    .slice(0, MAX_SUGGESTIONS);
  return { narration: text.slice(0, at).trim(), suggestions };
}

/**
 * Passes streamed narration through and holds back the marker and everything
 * after it, so the players never see the options as raw text.
 */
export class NarrationStream {
  private pending = '';
  private closed = false;

  /** Returns the part of the stream that is safe to show now. */
  push(delta: string): string {
    if (this.closed) return '';
    this.pending += delta;
    const at = markerIndex(this.pending);
    if (at >= 0) {
      this.closed = true;
      const shown = this.pending.slice(0, at).trimEnd();
      this.pending = '';
      return shown;
    }
    // Keep the last line back while it could still turn out to be the marker.
    const lineStart = this.pending.lastIndexOf('\n') + 1;
    const tail = this.pending.slice(lineStart).trim();
    const couldBeMarker = tail.length <= SUGGESTION_MARKER.length && SUGGESTION_MARKER.startsWith(tail);
    const keep = couldBeMarker ? Math.max(0, lineStart - 1) : this.pending.length;
    const shown = this.pending.slice(0, keep);
    this.pending = this.pending.slice(keep);
    return shown;
  }

  /** Whatever was held back when the stream ended without a marker. */
  end(): string {
    if (this.closed) return '';
    const rest = this.pending;
    this.pending = '';
    this.closed = true;
    return rest.trimEnd();
  }
}

/** Someone an option can be meant for. */
interface Addressee {
  id: string;
  name: string;
}

/** Whom an option is for: one that starts with a character's name and a colon is for that character alone. */
function addressed(option: string, party: readonly Addressee[], language: string): { to?: string; text: string } {
  const colon = option.indexOf(':');
  const lower = (text: string): string => text.trim().toLocaleLowerCase(language);
  const who = colon < 0 ? undefined : party.find(({ name }) => lower(name) === lower(option.slice(0, colon)));
  const text = option.slice(colon + 1).trim();
  if (!who || !text) return { text: option };
  return { to: who.id, text: text.charAt(0).toLocaleUpperCase(language) + text.slice(1) };
}

/**
 * The options as one player is shown them: first those meant for the character they play, without the name, then
 * the ones for everyone. An option for somebody else's character is not theirs to take, so it stays out; one for a
 * character nobody at the table plays is shown to all, with the name. `mine` counts those for this player alone.
 */
export function suggestionsFor(options: readonly string[], party: readonly Addressee[], characterId: string | null, played: ReadonlySet<string>, language: string): { actions: string[]; mine: number } {
  const read = options.map((option) => ({ option, ...addressed(option, party, language) }));
  const mine = read.filter(({ to }) => to !== undefined && to === characterId).map(({ text }) => text).slice(0, MAX_SHOWN - 1);
  const everyone = read.filter(({ to }) => to === undefined || !played.has(to)).map(({ to, option, text }) => (to === undefined ? text : option));
  return { actions: [...mine, ...everyone].slice(0, MAX_SHOWN), mine: mine.length };
}

/** The names of a story the players may not have heard yet. */
export interface StoryNames {
  people: readonly string[];
  places: readonly string[];
}

/** Whether the word stands in the text as a name: capitalised, with at most a suffix behind an apostrophe. */
const names = (text: string, word: string): boolean => text.split(/[^\p{L}\p{M}]+/u).includes(word);

/**
 * Drops the options that lead to a person or a place only the GM's notes know.
 * `told` is all the players have read and written so far, with the new
 * narration. A person told of by one part of the name may be called by another.
 */
export function withoutUntold(suggestions: readonly string[], told: string, { people, places }: StoryNames, language: string): string[] {
  const lower = (text: string): string => text.toLocaleLowerCase(language);
  const heard = lower(told);
  return suggestions.filter((option) => {
    const stranger = people.some((name) => {
      const words = name.split(/[^\p{L}\p{M}]+/u).filter((word) => word.length > 1 && /^\p{Lu}/u.test(word));
      const said = words.filter((word) => names(option, word));
      return said.some((word) => !heard.includes(lower(word))) && !words.some((word) => !said.includes(word) && names(told, word));
    });
    // The last letter may give way to a suffix.
    return !stranger && !places.some((name) => lower(option).includes(lower(name).slice(0, -1)) && !heard.includes(lower(name).slice(0, -1)));
  });
}
