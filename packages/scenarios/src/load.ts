import { readdirSync, readFileSync } from 'node:fs';
import { DEFAULT_LANGUAGE, type Language } from '@dnd/srd-data';
import { z } from 'zod';
import { formerScenarioId } from './renamed.ts';
import { ScenarioSchema, type Scenario } from './schema.ts';
import { translate } from './translate.ts';
import { validateScenario, type ScenarioIssue } from './validate.ts';

const SCENARIO_DIR = new URL('../data/tr/scenarios/', import.meta.url);

export class ScenarioError extends Error {
  constructor(
    readonly scenarioId: string,
    readonly issues: ScenarioIssue[],
  ) {
    super(`Scenario "${scenarioId}" is not valid:\n${issues.map((issue) => `- ${issue.path}: ${issue.message}`).join('\n')}`);
    this.name = 'ScenarioError';
  }
}

/** Parses scenario data and checks its references. Throws ScenarioError when anything is wrong. */
export function parseScenario(data: unknown, name = 'scenario'): Scenario {
  const parsed = ScenarioSchema.safeParse(data);
  if (!parsed.success) {
    throw new ScenarioError(
      name,
      parsed.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    );
  }
  const issues = validateScenario(parsed.data);
  if (issues.length > 0) throw new ScenarioError(parsed.data.id, issues);
  return parsed.data;
}

const cache = new Map<string, Scenario>();

/**
 * Ids of the scenarios shipped in data/tr/scenarios. They keep the order of their
 * former names (renamed.ts): of scenarios alike in level, the opening one is suggested first.
 */
export function scenarioIds(): string[] {
  return readdirSync(SCENARIO_DIR)
    .filter((file) => file.endsWith('.json'))
    .map((file) => file.slice(0, -'.json'.length))
    .sort((a, b) => (formerScenarioId(a) < formerScenarioId(b) ? -1 : 1));
}

/** Loads a shipped scenario by id. Throws ScenarioError when it is missing or not valid. */
export function loadScenario(id: string, language: Language = DEFAULT_LANGUAGE): Scenario {
  const key = `${language}/${id}`;
  const cached = cache.get(key);
  if (cached) return cached;
  if (!scenarioIds().includes(id)) {
    throw new ScenarioError(id, [{ path: 'id', message: `no such scenario; known: ${scenarioIds().join(', ')}` }]);
  }
  const data: unknown = JSON.parse(readFileSync(new URL(`${id}.json`, SCENARIO_DIR), 'utf8'));
  const scenario = parseScenario(data, id);
  if (scenario.id !== id) {
    throw new ScenarioError(id, [{ path: 'id', message: `the file is named "${id}" but its id is "${scenario.id}"` }]);
  }
  const translated = translate(ScenarioSchema, scenario, `scenarios/${id}`, language);
  cache.set(key, translated);
  return translated;
}

/** What players may see before they pick a scenario: no spoilers. */
export const ScenarioSummarySchema = ScenarioSchema.pick({
  id: true,
  title: true,
  teaser: true,
  levels: true,
  estimatedMinutes: true,
  kinds: true,
  tags: true,
});
export type ScenarioSummary = z.infer<typeof ScenarioSummarySchema>;

export function listScenarios(language: Language = DEFAULT_LANGUAGE): ScenarioSummary[] {
  return scenarioIds().map((id) => {
    const { title, teaser, levels, estimatedMinutes, kinds, tags } = loadScenario(id, language);
    return { id, title, teaser, levels, estimatedMinutes, kinds, tags };
  });
}

/**
 * Scenarios a party of this level can play next. Scenarios stand on their
 * own, so the same characters can take them in any order: the level only has
 * to be inside the scenario's range. Scenarios that start at the character's level come first;
 * of two alike, the one set in the shared world does.
 */
export function suggestScenarios(options: { level: number; completed?: readonly string[]; language?: Language }): ScenarioSummary[] {
  const done = new Set(options.completed ?? []);
  const apart = ({ id }: ScenarioSummary) => Number(loadScenario(id).standalone);
  return listScenarios(options.language)
    .filter((entry) => !done.has(entry.id) && options.level >= entry.levels.min && options.level <= entry.levels.max)
    .sort((a, b) => b.levels.min - a.levels.min || a.levels.max - b.levels.max || apart(a) - apart(b));
}
