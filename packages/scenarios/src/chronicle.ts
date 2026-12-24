import { z } from 'zod';
import { SCENE_TAGS, type Scenario, type SceneTag } from './schema.ts';

/**
 * What the GM adds to the world during play. The GM sees only the recent log,
 * so a place, a person or a promise it made up lasts only if it is written
 * down here. The server stores the entries; this file says what one looks like
 * and how the GM reads them back.
 */

export const CHRONICLE_KINDS = ['place', 'person', 'group', 'thread'] as const;
export type ChronicleKind = (typeof CHRONICLE_KINDS)[number];

export const ChronicleEntrySchema = z
  .strictObject({
    /** Lower-case slug. Writing an entry again under the same id replaces it. */
    id: z
      .string()
      .max(60)
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    kind: z.enum(CHRONICLE_KINDS),
    name: z.string().trim().min(1).max(80),
    /** What must stay true: for a place its law, people and trouble; for a person want, voice and secret; for a thread what is owed. */
    note: z.string().trim().min(1).max(600),
    /** What the players know of it, in one line: it stands in their journal, while `note` is never shown to them. Without it they see nothing of the entry. */
    told: z.string().trim().min(1).max(200).optional(),
    /** Places only: the background image. */
    scene: z.enum(SCENE_TAGS).optional(),
    /** Where it is: the id of a location of the scenario or of a place in the chronicle. */
    at: z.string().max(60).optional(),
    /** Settled: a thread that is resolved, a person who is gone, a place left behind for good. */
    closed: z.boolean().optional(),
  })
  .refine((entry) => entry.kind !== 'place' || entry.scene !== undefined, { path: ['scene'], message: 'a place needs a scene tag' });
export type ChronicleEntry = z.infer<typeof ChronicleEntrySchema>;

/** Adds an entry, or replaces the one with the same id. */
export function recordEntry(entries: readonly ChronicleEntry[], entry: ChronicleEntry): ChronicleEntry[] {
  const at = entries.findIndex(({ id }) => id === entry.id);
  return at < 0 ? [...entries, entry] : entries.with(at, entry);
}

/** The place of that id the GM made during play, if there is one. */
export function chroniclePlace(entries: readonly ChronicleEntry[], id: string): ChronicleEntry | undefined {
  return entries.find((entry) => entry.kind === 'place' && entry.id === id);
}

/** A place the party can be in, whether the scenario or the GM made it. Undefined when there is no such place. */
export function findPlace(
  scenario: Scenario,
  entries: readonly ChronicleEntry[],
  id: string,
): { id: string; name: string; scene: SceneTag } | undefined {
  const place = scenario.locations.find((location) => location.id === id) ?? chroniclePlace(entries, id);
  return place?.scene && { id: place.id, name: place.name, scene: place.scene };
}

/**
 * The chronicle for the GM's turn prompt. The place the party is in, whatever
 * is there and every open thread come in full; the rest by name only, so a
 * long campaign does not make every turn longer.
 */
export function renderChronicle(entries: readonly ChronicleEntry[], locationId?: string): string {
  if (entries.length === 0) return '';
  const present = (entry: ChronicleEntry) => locationId !== undefined && (entry.id === locationId || entry.at === locationId);
  const full = entries.filter((entry) => present(entry) || (entry.kind === 'thread' && !entry.closed));
  const rest = entries.filter((entry) => !full.includes(entry));
  const label = (entry: ChronicleEntry) =>
    `${entry.name} (${entry.id}, ${entry.kind}${entry.at ? `, at ${entry.at}` : ''}${entry.closed ? ', settled' : ''})`;
  return [
    'What you have added to this world. It stays true:',
    ...full.map((entry) => `- ${label(entry)}: ${entry.note}`),
    ...(rest.length > 0 ? [`Elsewhere: ${rest.map(label).join('; ')}.`] : []),
  ].join('\n');
}
