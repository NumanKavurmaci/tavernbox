import type { CombatantView } from '@dnd/shared';
import { describe, expect, it } from 'vitest';
import { foesHelpless } from './helpless.ts';

const foe = (over: Partial<CombatantView> = {}) => ({ side: 'enemy', health: 'healthy', conditions: [], ...over }) as unknown as CombatantView;

describe('a fight with nobody left to fight', () => {
  it('is one whose every living enemy can do nothing', () => {
    const asleep = foe({ conditions: ['unconscious'] });
    expect(foesHelpless({ combatants: [asleep, foe({ health: 'dead' })] })).toBe(true);
    expect(foesHelpless({ combatants: [asleep, foe()] })).toBe(false);
    // One that is only held can still strike.
    expect(foesHelpless({ combatants: [foe({ conditions: ['restrained'] })] })).toBe(false);
    expect(foesHelpless({ combatants: [foe({ health: 'dead' })] })).toBe(false);
    expect(foesHelpless({ combatants: [foe({ side: 'party', conditions: ['unconscious'] })] })).toBe(false);
  });
});
