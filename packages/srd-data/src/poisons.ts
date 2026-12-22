import type { PoisonDef } from '@dnd/rules-engine';
import { asAbility } from './ids.ts';
import { loadSrd, type SrdEntry } from './raw.ts';

/**
 * The SRD poisons as the rules engine reads them. The numbers come out of
 * each poison's own rule text: the saving throw, the damage and how long the
 * Poisoned condition lasts.
 */

/** Wording that means the poison does more than one save with damage and Poisoned: the engine does not run those yet. */
const SPECIAL = /also has|repeats? the save|midnight|is halved|by 5 or more|\dd\d+ hours/i;

const key = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

function convert(entry: SrdEntry): PoisonDef | undefined {
  const text = String(entry.description ?? '');
  const save = /DC (\d+) ([A-Z][a-z]+) saving throw/.exec(text);
  if (!save) return undefined;
  const damage = /\((\d+d\d+)\) Poison damage/.exec(text);
  const poisoned = /Poisoned condition(?: for (\d+) (hour|minute)s?)?/.exec(text);
  return {
    index: entry.index,
    name: entry.name,
    ability: asAbility(save[2]!.toLowerCase().slice(0, 3)),
    dc: Number(save[1]),
    onFail: {
      ...(damage ? { damage: { dice: damage[1]!, type: 'poison' as const, ...(/half as much damage/.test(text) ? { half: true } : {}) } } : {}),
      ...(poisoned ? { condition: 'poisoned' as const, ...(poisoned[1] && poisoned[2] === 'hour' ? { hours: Number(poisoned[1]) } : {}) } : {}),
    },
    text,
    special: SPECIAL.test(text),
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

/** The poisons one saving throw settles: the engine applies everything they do. */
export function plainPoisons(): PoisonDef[] {
  return [...all().values()].filter((poison) => !poison.special);
}
