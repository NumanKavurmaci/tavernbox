import { describe, expect, it } from 'vitest';
import { moveText } from './battle/moveTexts.ts';
import { failedText } from './components/ReactionPrompt.tsx';

/** What the AI players' tables (26 December 2026) were not told, or told in words that no longer held. */
describe('the question about a roll that failed', () => {
  it('names the roll, what it came to and what it had to reach', () => {
    const text = failedText({ id: 'stroke-of-luck', when: 'failed', target: 'Doran', test: { roll: 'save', ability: 'con', source: 'Cone of Cold', total: 11, dc: 17 } });
    expect(text).toContain('DAY Kurtarma Atışı');
    expect(text).toContain('Cone of Cold');
    expect(text).toContain('toplam 11, Zorluk Derecesi 17');
  });

  it('keeps the Armor Class of an attack that missed to itself', () => {
    const text = failedText({ id: 'stroke-of-luck', when: 'failed', target: 'Doran', test: { roll: 'attack', source: 'Rapier', target: 'Ogre', total: 9 } });
    expect(text).toContain('Rapier → Ogre');
    expect(text).not.toContain('Derecesi');
    expect(failedText({ id: 'autoShield', when: 'hit' })).toBe('');
  });
});

describe('the tip of a move', () => {
  it('goes on with what a higher level changed', async () => {
    const aim = { table: 'feature', key: 'steady-aim' } as const;
    expect(await moveText(aim)).not.toContain('Roving Aim');
    expect(await moveText({ ...aim, also: ['infiltration-expertise'] })).toContain('Infiltration Expertise: ');
    expect(await moveText({ ...aim, also: ['infiltration-expertise'] })).toContain('Roving Aim');
    expect(await moveText({ table: 'spell', key: 'hunters-mark', also: ['foe-slayer'] })).toContain('1d10');
  });

  it('says of a Net in the pack that it is thrown', async () => {
    expect(await moveText({ table: 'item', key: 'net' })).toContain('ağ atarsın');
    expect(await moveText({ table: 'action', key: 'net' })).toContain('kurtulmayı');
  });
});
