/**
 * Plays set scenes with the real GM, through the Claude API unless --provider names another, checks how it
 * handles fights and dice, and measures what a turn costs. Several models or
 * efforts in one run are set side by side. It costs money on every run, so it is not part of
 * `pnpm test`: it is meant for a change of GM model or a large change to the
 * GM's prompt or tools.
 *
 *   pnpm gm:qa --list
 *   pnpm gm:qa
 *   pnpm gm:qa --case savas-baslat --case kacis --repeat 3
 *   pnpm gm:qa --model claude-sonnet-5-6 --model claude-opus-5-6 --budget 4
 *   pnpm gm:qa --effort low --effort medium
 *   pnpm gm:qa --provider local --no-judge      (a model on this computer; free)
 *   pnpm gm:qa --tours                           (the opening of every scenario, instead of the scenes)
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import '../config.ts';
import { runGmTurn } from '../gm/gm.ts';
import { findLocalModel } from '../gm/backends/local.ts';
import { gmSettings, type GmSettings } from '../gm/settings.ts';
import { QA_CASES } from '../qa/cases.ts';
import { valueTable } from '../qa/cost.ts';
import { JUDGE_MODEL, claudeJudge } from '../qa/judge.ts';
import { OUTCOMES, changes, markdown, type Report } from '../qa/report.ts';
import { Budget, checkPriced, runCases } from '../qa/run.ts';

const REPORTS = fileURLToPath(new URL('../../../../data/gm-qa/', import.meta.url));

function lastReport(): Report | undefined {
  const name = readdirSync(REPORTS).filter((file) => file.endsWith('.json')).sort().at(-1);
  return name ? (JSON.parse(readFileSync(`${REPORTS}${name}`, 'utf8')) as Report) : undefined;
}

async function confirmed(question: string): Promise<boolean> {
  if (!process.stdin.isTTY) throw new Error('Bu test ücretlidir. Terminal dışından çalıştırırken --yes ekle.');
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await prompt.question(question);
  prompt.close();
  return /^(e|evet|y|yes)$/i.test(answer.trim());
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      list: { type: 'boolean', default: false },
      case: { type: 'string', multiple: true, default: [] },
      provider: { type: 'string', default: 'claude-api' },
      repeat: { type: 'string', default: '1' },
      model: { type: 'string', multiple: true, default: [] },
      effort: { type: 'string', multiple: true, default: [] },
      budget: { type: 'string', default: '2' },
      'no-judge': { type: 'boolean', default: false },
      yes: { type: 'boolean', default: false },
      tours: { type: 'boolean', default: false },
    },
  });
  if (values.list) {
    for (const { id, title } of QA_CASES) console.log(`${id.padEnd(24)} ${title}`);
    return;
  }
  const unknown = values.case.filter((id) => !QA_CASES.some((entry) => entry.id === id));
  if (unknown.length > 0) throw new Error(`Bilinmeyen durum: ${unknown.join(', ')}. Liste: pnpm gm:qa --list`);
  const repeat = Number(values.repeat);
  if (!Number.isInteger(repeat) || repeat < 1) throw new Error('--repeat 1 ya da daha büyük bir tam sayı olmalı');
  const limit = Number(values.budget);
  if (!(limit > 0)) throw new Error('--budget dolar olarak 0\'dan büyük olmalı');

  // The API key unless told otherwise, also when the game itself is set to another AI.
  const { provider } = values;
  const own = process.env.GM_PROVIDER?.trim().toLowerCase() || 'claude';
  const usual = own === provider || (own === 'claude' && provider === 'claude-api') ? process.env.GM_MODEL : undefined;
  const models = values.model.length > 0 ? values.model : [usual];
  const efforts = values.effort.length > 0 ? values.effort : [process.env.GM_EFFORT];
  const asked = models.flatMap((GM_MODEL) => efforts.map((GM_EFFORT) => gmSettings({ ...process.env, GM_PROVIDER: provider, GM_MODEL, GM_EFFORT })));
  // The Agent SDK does not report its tool calls, which the checks need.
  if (asked[0]!.provider === 'claude') throw new Error('Test aboneliğin girişiyle çalışmaz; claude-api ya da başka bir --provider seç.');
  const gms: GmSettings[] = [];
  // The report names the model that played, not "whichever is loaded".
  for (const settings of asked) gms.push(settings.provider === 'local' ? { ...settings, model: (await findLocalModel(settings)).id } : settings);
  // Before the first model is paid for, not when the second one's turn comes.
  for (const settings of gms) checkPriced(settings);
  const judgeKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!values['no-judge'] && !judgeKey) throw new Error('Anlatımı Claude API okur ve ANTHROPIC_API_KEY ister. Okumadan çalıştırmak için --no-judge ekle.');
  const free = provider === 'local' && values['no-judge'];
  const chosen = QA_CASES.filter(({ id, onlyByName }) => values.case.includes(id) || (onlyByName ? values.tours : values.case.length === 0 && !values.tours));
  const cases = chosen.flatMap((entry) => Array.from({ length: repeat }, () => entry));

  mkdirSync(REPORTS, { recursive: true });
  const earlier = lastReport();
  console.log(`GM: ${gms.map(({ model, effort }) => `${model}, efor ${effort}`).join(' / ')}. Anlatımı okuyan: ${values['no-judge'] ? 'yok' : JUDGE_MODEL}.`);
  console.log(`${cases.length * gms.length} durum oynanacak. ${free ? 'Bu bilgisayarda çalışır, ücretsizdir.' : `API anahtarından ödenir; $${limit.toFixed(2)} dolunca durur.`}`);
  if (earlier) console.log(`Son çalıştırma: ${earlier.results.length} durum, $${earlier.costUsd.toFixed(3)} (${earlier.model}).`);
  if (!free && !values.yes && !(await confirmed('Başlasın mı? (e/h) '))) return;

  const budget = new Budget(limit);
  const judge = values['no-judge'] ? null : claudeJudge(judgeKey!);
  const reports: Report[] = [];
  for (const settings of gms) {
    if (gms.length > 1) console.log(`\n=== ${settings.model}, efor ${settings.effort} ===`);
    const before = budget.spentUsd;
    const report: Report = {
      at: new Date().toISOString(),
      model: settings.model,
      effort: settings.effort,
      judge: judge ? JUDGE_MODEL : null,
      costUsd: 0,
      results: [],
    };
    const file = `${REPORTS}${report.at.slice(0, 19).replace(/:/g, '-')}-${report.model.replace(/[^\w.-]+/g, '-')}-${report.effort}`;
    // Written after every scene: a run that is stopped keeps what it has played.
    const save = (changed: string[] = []) => {
      report.costUsd = budget.spentUsd - before;
      writeFileSync(`${file}.json`, JSON.stringify(report, null, 2));
      writeFileSync(`${file}.md`, markdown(report, changed));
    };
    await runCases(cases, {
      gmTurn: runGmTurn,
      settings,
      judge,
      budget,
      onResult: (result) => {
        report.results.push(result);
        save();
        const { id, outcome, checks, costUsd, error } = result;
        console.log(`\n${OUTCOMES[outcome].padEnd(8)} ${id} ($${costUsd.toFixed(3)})${error ? `: ${error}` : ''}`);
        for (const check of checks.filter((entry) => !entry.ok)) {
          console.log(`  ${check.severity === 'warn' ? 'uyarı' : 'HATA '} ${check.name}${check.detail ? `: ${check.detail}` : ''}`);
        }
      },
    });
    reports.push(report);
    const changed = earlier ? changes(report, earlier) : [];
    save(changed);
    console.log(`\nRapor: ${file}.md`);
    for (const line of changed) console.log(`  Değişti: ${line}`);
  }

  console.log(`\n${valueTable(reports.map(({ model, effort, results }) => ({ model: `${model}, ${effort}`, results })))}`);
  console.log(`\nBu çalıştırma $${budget.spentUsd.toFixed(3)} tuttu, anlatımın okunması dahil. Tablodaki ücretler yalnız GM turları, istem önbellekteyken.`);
  if (reports.some(({ results }) => results.some(({ outcome }) => outcome !== 'passed'))) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
