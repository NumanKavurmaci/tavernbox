import { CLASS_IDS, type Character, type ClassId } from '@dnd/rules-engine';
import { describe, it } from 'vitest';
import { mixed } from './duo.ts';
import { endedWell, runFight } from './random-fights.ts';

/** Each class beside each other one, in whole fights: what the options offer a character of two classes, the rules accept. */

const PAIRS: ReadonlyArray<readonly [ClassId, ClassId]> = CLASS_IDS.flatMap((first, at) => CLASS_IDS.slice(at + 1).map((second) => [first, second] as const));

/** The pairs four by four, spread so that a party has many classes in it. */
const PARTIES = Array.from({ length: Math.ceil(PAIRS.length / 4) }, (_, n) => PAIRS.filter((_pair, at) => at % Math.ceil(PAIRS.length / 4) === n));

// FUZZ_SEEDS=10 plays more of them.
const SEEDS = Array.from({ length: Number(process.env.FUZZ_SEEDS ?? 1) }, (_, index) => index + 1);

describe('fights with characters of two classes', () => {
  it.each([
    [7, 4, 3, ['troll', 'hill-giant', 'wraith', 'mummy']],
    [12, 6, 6, ['stone-giant', 'young-black-dragon', 'vampire-spawn', 'wraith']],
    [20, 9, 11, ['pit-fiend', 'archmage', 'iron-golem']],
  ] as const)('plays to the end at level %i', (level, ofFirst, ofSecond, enemies) => {
    PARTIES.forEach((pairs, n) => {
      const members: Character[] = pairs.map(([one, other]) => {
        // Half of the pairs started in the class that comes later in the list.
        const [first, second] = n % 2 === 0 ? [one, other] : [other, one];
        return mixed([[first, ofFirst], [second, ofSecond]]);
      });
      for (const seed of SEEDS) {
        const { encounter, refused } = runFight(seed * 31 + level + n, level, enemies, members, undefined, n % 4 === 1 ? 'full' : undefined);
        endedWell(`${members.map((member) => member.id).join(', ')} at level ${level}, seed ${seed}`, encounter, refused);
      }
    });
  }, 60_000 + SEEDS.length * PARTIES.length * 12_000);
});
