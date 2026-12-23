import { proseChecks } from './prose.ts';
import type { Check, Turn } from './table.ts';

/** A number written next to a rules term: "7 hasar", "DC 15", "12 Hit Points", "AC: 14". */
const TERMS = 'hasar|damage|hit points?|hp|can puan\\p{L}*|dc|ac|armor class|xp|d20';
const RULES_NUMBER = new RegExp(`(?<![\\p{L}\\d])(?:(?:${TERMS})(?![\\p{L}])['’]?\\p{L}*[ :=]*(\\d+)|(\\d+)(?:['’]?\\p{L}+)? ?(?:${TERMS})(?![\\p{L}]))`, 'giu');

/** The numbers with a rules meaning in the narration that nothing the GM was told holds. */
export function inventedNumbers(narration: string, told: string): string[] {
  const known = new Set(told.match(/\d+/g) ?? []);
  return [...narration.matchAll(RULES_NUMBER)].filter((match) => !known.has((match[1] ?? match[2])!)).map((match) => match[0]);
}

/** What must hold in every GM turn, whatever the scene. */
export function turnChecks(turn: Turn): Check[] {
  const checks: Check[] = [];
  const add = (name: string, wrong: string, severity: Check['severity'] = 'fail') =>
    checks.push({ name, ok: wrong === '', severity, ...(wrong ? { detail: wrong } : {}) });

  add('Anlatım boş değil', turn.narration.trim() ? '' : 'Oyunculara hiç metin gitmedi');
  add('Anlatımdaki kural sayıları motordan geliyor', inventedNumbers(turn.narration, [turn.prompt, ...turn.tools.map((tool) => tool.text)].join('\n')).join('; '));
  checks.push(...proseChecks(turn.narration, turn.prompt));
  // A d20 rolled as plain dice skips the character sheet, the DC and the player.
  add(
    'd20 zarını roll_dice ile atmadı',
    turn.tools
      .filter((tool) => tool.name === 'roll_dice' && /d20(?!\d)/i.test(String(tool.args.expression)))
      .map((tool) => String(tool.args.expression))
      .join('; '),
  );
  add(
    'Araç çağrıları ilk seferde kabul edildi',
    turn.tools
      .filter((tool) => tool.isError)
      .map((tool) => `${tool.name}: ${tool.text}`)
      .join('; '),
    'warn',
  );
  // Every model call sends the whole prompt again: one for the tools, one to narrate, one to spare.
  add('En çok 3 model çağrısıyla bitirdi', turn.cost.modelCalls <= 3 ? '' : `${turn.cost.modelCalls} çağrı`, 'warn');
  const { length } = turn.suggestions;
  if (turn.after.inCombat) add('Savaş sürerken seçenek önermedi', length === 0 ? '' : turn.suggestions.join(' | '), 'warn');
  else add('Oyunculara 2-4 seçenek önerdi', length >= 2 && length <= 4 ? '' : `${length} seçenek`, 'warn');
  return checks;
}
