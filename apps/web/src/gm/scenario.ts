import type { GmScenario } from '@dnd/shared';

/** The parts of a scenario file the GM screen reads. The file itself is described in packages/scenarios. */
export interface Check {
  purpose: string;
  skill: string;
  alternatives?: string[];
  dc: number;
  onSuccess: string;
  onFailure: string;
}

export interface ScenarioNotes {
  id: string;
  title: string;
  npcs: Array<{ id: string; name: string; role: string; appearance: string; voice: string; line: string; wants: string; fears?: string; secret?: string; knows: string[]; location?: string }>;
  locations: Array<{
    id: string;
    name: string;
    description: string;
    gmNotes?: string;
    features: Array<{ id: string; name: string; description: string; hidden?: string; check?: Check }>;
    exits: Array<{ to: string; description: string; obstacle?: string }>;
  }>;
  clues: Array<{ id: string; text: string; pointsTo: string; foundAt: string[] }>;
  encounters: Array<{ id: string; name: string; kind: string; location: string; trigger: string; situation: string; tactics?: string; otherWays: string[]; checks: Check[]; aftermath?: string; again?: boolean }>;
  clocks: Array<{ id: string; name: string; advancesWhen: string; steps: string[] }>;
  flags: Array<{ id: string; description: string }>;
  rewards: Array<{ id: string; when: string; description: string; xp?: number; gp?: number }>;
}

export const notesOf = (scenario: GmScenario | null): ScenarioNotes | null => (scenario ? (scenario.scenario as ScenarioNotes) : null);
