import type { Square } from './contract.ts';
import { CELL } from './scenery/shapes.ts';

/** A creature on the map with the name that would stand under its disc. */
export interface Named {
  id: string;
  name: string;
  at: Square;
  /** How many squares wide it is. */
  side: number;
}

/** What a letter of `.map-name` takes, and how high its line is, in the units of the map. */
const LETTER = 7.4;
const LINE = 15;

/** The first name, but "Goblin 2" whole: the number is what tells it from the others. */
const shortName = (name: string): string => (/\d$/.test(name) ? name : (name.split(' ')[0] ?? name));

const covers = (a: Named, nameOfA: string, b: Named, nameOfB: string): boolean => {
  const middle = ({ at, side }: Named) => (at.x + side / 2) * CELL;
  const foot = ({ at, side }: Named) => (at.y + side * 0.93) * CELL;
  return Math.abs(middle(a) - middle(b)) < ((nameOfA.length + nameOfB.length) * LETTER) / 2 && Math.abs(foot(a) - foot(b)) < LINE;
};

/**
 * What is written under each disc. Two names that would lie over one another are cut to the first word, and where
 * even those do not fit side by side the later one is left out: pointing at a creature shows its name anyway.
 * Whoever comes first in the list is written first.
 */
export function nameTags(creatures: readonly Named[]): Map<string, string> {
  const crowded = new Set(creatures.filter((one) => creatures.some((other) => other !== one && covers(one, one.name, other, other.name))));
  const written: Array<[Named, string]> = [];
  for (const one of creatures) {
    const name = crowded.has(one) ? shortName(one.name) : one.name;
    if (!written.some(([other, its]) => covers(one, name, other, its))) written.push([one, name]);
  }
  return new Map(written.map(([{ id }, name]) => [id, name]));
}
