import { readFileSync } from 'node:fs';
import { DEFAULT_LANGUAGE, type Language } from '@dnd/srd-data';
import { z } from 'zod';
import { text, translate } from './translate.ts';

/**
 * The original setting every shipped scenario takes place in. It is small on
 * purpose: enough for the GM to improvise places, faiths and names that fit
 * together, and for players to say where their characters come from.
 */

const id = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export const WorldSchema = z.strictObject({
  name: text,
  /** One or two sentences a player can read before making a character. */
  pitch: text,
  /** What everybody who lives here knows. Safe to show players. */
  commonKnowledge: z.array(text).min(1),
  /** GM only: the truths behind the setting. */
  secrets: z.array(text).default([]),
  tone: z.array(text).default([]),
  places: z.array(z.strictObject({ id, name: text, kind: text, description: text })).min(1),
  /** The faiths a Cleric or an Acolyte can follow. */
  powers: z.array(z.strictObject({ id, name: text, title: text, domains: text, symbol: text, description: text })).min(1),
  groups: z.array(z.strictObject({ id, name: text, description: text })).default([]),
  customs: z.array(text).default([]),
  /** Example names by species index, plus family names. */
  names: z.record(z.string(), z.array(text).min(1)),
});
export type World = z.infer<typeof WorldSchema>;

const cache = new Map<Language, World>();

export function worldPrimer(language: Language = DEFAULT_LANGUAGE): World {
  const cached = cache.get(language);
  if (cached) return cached;
  const world = WorldSchema.parse(JSON.parse(readFileSync(new URL('../data/tr/world.json', import.meta.url), 'utf8')));
  const translated = translate(WorldSchema, world, 'world', language);
  cache.set(language, translated);
  return translated;
}

const bullet = (lines: readonly string[]): string => lines.map((line) => `- ${line}`).join('\n');

/** The setting as text for the GM's prompt. Leave the secrets out for anything players read. */
export function renderWorldPrimer(options: { secrets?: boolean; language?: Language } = {}): string {
  const world = worldPrimer(options.language);
  const parts = [
    `SETTING: ${world.name}\n${world.pitch}`,
    `What everyone knows:\n${bullet(world.commonKnowledge)}`,
  ];
  if (options.secrets !== false && world.secrets.length > 0) parts.push(`What only the GM knows:\n${bullet(world.secrets)}`);
  if (world.tone.length > 0) parts.push(`Tone:\n${bullet(world.tone)}`);
  parts.push(`Places:\n${bullet(world.places.map((place) => `${place.name} (${place.kind}): ${place.description}`))}`);
  parts.push(
    `Faiths:\n${bullet(world.powers.map((power) => `${power.name}, ${power.title}. ${power.domains} Symbol: ${power.symbol}. ${power.description}`))}`,
  );
  if (world.groups.length > 0) parts.push(`Groups:\n${bullet(world.groups.map((group) => `${group.name}: ${group.description}`))}`);
  if (world.customs.length > 0) parts.push(`Customs:\n${bullet(world.customs)}`);
  parts.push(`Names to draw on:\n${bullet(Object.entries(world.names).map(([kind, names]) => `${kind}: ${names.join(', ')}`))}`);
  return parts.join('\n\n');
}
