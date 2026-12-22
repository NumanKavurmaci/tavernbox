import { valueTable } from './cost.ts';
import type { CaseResult, Outcome } from './run.ts';

export interface Report {
  at: string;
  model: string;
  effort: string;
  /** Null when the prose was not read. */
  judge: string | null;
  /** What was paid, the reading of the prose included. */
  costUsd: number;
  results: CaseResult[];
}

export const OUTCOMES: Readonly<Record<Outcome, string>> = { passed: 'GEÇTİ', failed: 'KALDI', error: 'HATA', skipped: 'ATLANDI' };

/** "2/3" per case, over the repeats that reached a verdict. */
function rates(results: readonly CaseResult[]): Map<string, { passed: number; played: number }> {
  const rates = new Map<string, { passed: number; played: number }>();
  for (const { id, outcome } of results) {
    const rate = rates.get(id) ?? { passed: 0, played: 0 };
    if (outcome === 'passed' || outcome === 'failed') rate.played += 1;
    if (outcome === 'passed') rate.passed += 1;
    rates.set(id, rate);
  }
  return rates;
}

/** The cases that went better or worse than in an earlier run. */
export function changes(now: Report, earlier: Report): string[] {
  const old = rates(earlier.results);
  return [...rates(now.results)].flatMap(([id, { passed, played }]) => {
    const was = old.get(id);
    if (!was || was.played === 0 || played === 0 || passed / played === was.passed / was.played) return [];
    return [`${id}: ${was.passed}/${was.played} iken ${passed}/${played} geçti`];
  });
}

const quote = (text: string): string => text.split('\n').map((line) => `> ${line}`).join('\n');

function caseSection({ title, id, outcome, checks, turns, costUsd, error }: CaseResult): string {
  const failed = checks.filter((check) => !check.ok);
  const lines = [`## ${OUTCOMES[outcome]}: ${title}`, '', `\`${id}\`, $${costUsd.toFixed(3)}, ${checks.length - failed.length}/${checks.length} denetim geçti`];
  if (error) lines.push('', `Durma nedeni: ${error}`);
  if (failed.length > 0) {
    lines.push('', ...failed.map((check) => `- ${check.severity === 'warn' ? 'Uyarı' : '**Hata**'}: ${check.name}${check.detail ? `. ${check.detail.replace(/\s*\n\s*/g, ' / ')}` : ''}`));
  }
  for (const turn of turns) {
    lines.push('', 'Araçlar:', '', ...(turn.tools.length > 0 ? turn.tools.map((tool) => `- \`${tool.name} ${JSON.stringify(tool.args)}\`${tool.isError ? ' (reddedildi)' : ''}`) : ['- yok']));
    const { warmUsd, modelCalls, outputTokens, durationMs } = turn.cost;
    lines.push('', `GM turu: $${warmUsd.toFixed(4)}, ${modelCalls} model çağrısı, ${outputTokens} çıktı token'ı, ${(durationMs / 1000).toFixed(1)} sn`);
    lines.push('', 'Anlatım:', '', quote(turn.narration));
    if (turn.suggestions.length > 0) lines.push('', `Seçenekler: ${turn.suggestions.join(' | ')}`);
  }
  return lines.join('\n');
}

/** The report a person reads; the JSON beside it keeps everything, the GM's input included. */
export function markdown(report: Report, changed: readonly string[]): string {
  const count = (outcome: Outcome) => report.results.filter((result) => result.outcome === outcome).length;
  const head = [
    '# Gerçek GM ile QA testi',
    '',
    `${report.at}, model ${report.model}, efor ${report.effort}, anlatımı okuyan: ${report.judge ?? 'yok'}`,
    '',
    `${count('passed')} geçti, ${count('failed')} kaldı, ${count('error')} hata, ${count('skipped')} atlandı. Bu çalıştırma liste fiyatıyla $${report.costUsd.toFixed(3)} tuttu, anlatımın okunması dahil.`,
    '',
    '## Maliyet ve başarı',
    '',
    'Yalnız GM turları; sistem istemi önbellekteyken, yani oyunun ortasındaki gibi.',
    '',
    valueTable([{ model: `${report.model}, ${report.effort}`, results: report.results }]),
  ];
  if (changed.length > 0) head.push('', 'Önceki çalıştırmaya göre değişenler:', '', ...changed.map((line) => `- ${line}`));
  return `${[head.join('\n'), ...report.results.map(caseSection)].join('\n\n')}\n`;
}
