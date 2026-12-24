import { describe, expect, it } from 'vitest';
import { renderGmBrief } from './brief.ts';
import { parseScenario, ScenarioError } from './load.ts';
import { restAt } from './rests.ts';
import type { ScenarioInput } from './schema.ts';

const cave = (rests: ScenarioInput['rests']): ScenarioInput => ({
  id: 'cave',
  title: 'Cave',
  teaser: 'x',
  levels: { min: 1, max: 2 },
  estimatedMinutes: 60,
  premise: 'x',
  start: { location: 'mouth', opening: 'x', hooks: ['x'] },
  locations: [
    { id: 'mouth', name: 'Mouth', scene: 'tunnel', description: 'x', exits: [{ to: 'hearth', description: 'x' }] },
    { id: 'hearth', name: 'Hearth', scene: 'tunnel', description: 'x', exits: [{ to: 'mouth', description: 'x' }] },
  ],
  flags: [{ id: 'lit', description: 'x' }],
  rests,
  endings: [
    { id: 'a', title: 'A', when: 'x', outcome: 'x' },
    { id: 'b', title: 'B', when: 'x', outcome: 'x' },
  ],
});

describe('resting places', () => {
  it('leaves resting to the GM when a scenario names none', () => {
    const scenario = parseScenario(cave([]));
    expect(restAt(scenario, 'mouth', [])).toBe('long');
    expect(renderGmBrief(scenario, { partySize: 1, locationId: 'mouth' })).not.toMatch(/rest/i);
  });

  it('allows a rest only where one is named, and only once its flag is recorded', () => {
    const scenario = parseScenario(cave([{ location: 'hearth', kind: 'short' }, { location: 'hearth', kind: 'long', flag: 'lit' }]));
    expect(restAt(scenario, 'mouth', ['lit'])).toBeUndefined();
    expect(restAt(scenario, 'a-place-the-gm-made', ['lit'])).toBeUndefined();
    expect(restAt(scenario, 'hearth', [])).toBe('short');
    expect(restAt(scenario, 'hearth', ['lit'])).toBe('long');
  });

  it('tells the GM where the party rests', () => {
    const scenario = parseScenario(cave([{ location: 'hearth', kind: 'long', flag: 'lit' }]));
    expect(renderGmBrief(scenario, { partySize: 1, locationId: 'mouth' })).toContain('Rest here: none');
    expect(renderGmBrief(scenario, { partySize: 1, locationId: 'hearth' })).toContain('Rest here: Short Rest and Long Rest, once lit is recorded.');
  });

  it('refuses a resting place or a flag that does not exist', () => {
    expect(() => parseScenario(cave([{ location: 'attic', kind: 'long' }]))).toThrow(ScenarioError);
    expect(() => parseScenario(cave([{ location: 'hearth', kind: 'long', flag: 'dark' }]))).toThrow(ScenarioError);
  });
});
