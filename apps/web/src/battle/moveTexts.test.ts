import { describe, expect, it } from 'vitest';
import { moveText } from './moveTexts.ts';

const textOf = (key: string) => moveText({ table: 'term', key });

describe('the words of the fight log', () => {
  it('finds what a feature does by the name the log writes', async () => {
    const names = ['Graze', 'Topple', 'Vex', 'Slowed', 'Prone', 'Advantage', 'Sneak Attack', 'Rage', 'Hunter’s Mark', "Hunter's Mark", 'Great Weapon Master', 'Heavy Armor Master', 'Potent Cantrip', 'Agonizing Blast', 'Divine Smite', 'Divine Strike', 'Frost’s Chill', 'Shield Bash', 'Pack Tactics'];
    for (const name of names) expect(await textOf(name), name).toBeTruthy();
    expect(await textOf('Graze')).toContain('Iskalasan bile');
  });

  it('tells the spell Slow from the weapon mastery, and says nothing where there is nothing to say', async () => {
    expect(await textOf('Slow')).not.toBe(await textOf('Slowed'));
    expect(await textOf('Slow')).not.toContain('10 feet düşer');
    expect(await textOf('Greatsword')).toBeNull();
    // Not the Monk's Slow Fall and the Rogue's Uncanny Dodge.
    expect(await textOf('Fall')).toContain('1d6');
    expect(await textOf('Dodge')).not.toContain('Reaction');
  });
});
