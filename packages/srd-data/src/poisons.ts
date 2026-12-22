import type { PoisonDef, SaveConsequence } from '@dnd/rules-engine';
import { asAbility } from './ids.ts';
import { isCondition } from './monster-specials.ts';
import { loadSrd, type SrdEntry } from './raw.ts';

/**
 * The SRD poisons as the rules engine reads them. Everything comes out of
 * each poison's own rule text: the saving throw, the damage, how long the
 * Poisoned condition lasts, what else holds while it does, and the saves a
 * creature repeats by the turn or by the day.
 */

const key = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const COUNTS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 };

/** "repeat the save at the start of each of its turns", "repeats the save every 24 hours": how often, what a failure costs, and how many successes end it. */
function repeatOf(text: string): SaveConsequence['repeat'] {
  const every = /repeats? the save (?:at the (?:start|end) of each of its turns|(every 24 hours))/.exec(text);
  if (!every) return undefined;
  const damage = /(?:each successive failed save, the creature takes|every 24 hours, taking) \d+ \((\d+d\d+)\)/.exec(text);
  const successes = /After (\w+) successful saves/.exec(text);
  return { every: every[1] ? 'day' : 'turn', successes: COUNTS[successes?.[1] ?? 'one'] ?? 1, ...(damage ? { damage: damage[1]! } : {}) };
}

function convert(entry: SrdEntry): PoisonDef | undefined {
  const text = String(entry.description ?? '');
  const save = /DC (\d+) ([A-Z][a-z]+) saving throw/.exec(text);
  if (!save) return undefined;
  const damage = /\((\d+d\d+)\) Poison damage/.exec(text);
  const poisoned = /Poisoned condition(?: for (\d+d\d+|\d+) (hour|minute)s?)?/.exec(text);
  // "also has the Unconscious condition while Poisoned in this way", for some only "if the creature fails the save by 5 or more".
  const also = /also has the ([A-Z][a-z]+) condition while Poisoned in this way/.exec(text)?.[1]?.toLowerCase();
  const by = /fails the save by (\d+) or more/.exec(text);
  const repeat = repeatOf(text);
  // Whatever ends the Poisoned condition undoes a poison that waits: the engine keeps it as that condition, not yet felt.
  const delayed = /no effect until the stroke of midnight/.test(text);
  const hours = poisoned?.[2] === 'hour' ? (/^\d+$/.test(poisoned[1]!) ? Number(poisoned[1]) : poisoned[1]!) : undefined;
  return {
    index: entry.index,
    name: entry.name,
    ability: asAbility(save[2]!.toLowerCase().slice(0, 3)),
    dc: Number(save[1]),
    onFail: {
      ...(damage ? { damage: { dice: damage[1]!, type: 'poison' as const, ...(/half as much damage/.test(text) ? { half: true } : {}) } } : {}),
      ...(poisoned && !delayed ? { condition: 'poisoned' as const, ...(hours !== undefined ? { hours } : {}) } : {}),
      ...(also && isCondition(also) ? { also: [{ id: also, ...(by ? { by: Number(by[1]) } : {}), ...(/wakes up if it takes damage/.test(text) ? { wakes: true } : {}) }] } : {}),
      ...(/Speed is halved/.test(text) ? { slows: true } : {}),
      ...(repeat ? { repeat } : {}),
      ...(delayed ? { delayed } : {}),
    },
    text,
  };
}

let poisons: Map<string, PoisonDef> | undefined;

function all(): Map<string, PoisonDef> {
  poisons ??= new Map(loadSrd('poisons').flatMap((entry) => {
    const poison = convert(entry);
    return poison ? [[poison.index, poison] as const] : [];
  }));
  return poisons;
}

/** A poison by its index or its English name ("Serpent Venom", "serpent-venom"). */
export function findPoison(name: string): PoisonDef | undefined {
  return all().get(key(name));
}

/** Every poison of the rules: the engine applies everything each of them does. */
export function allPoisons(): PoisonDef[] {
  return [...all().values()];
}
