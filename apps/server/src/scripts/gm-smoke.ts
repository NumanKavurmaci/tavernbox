/**
 * Phase 0 check: one GM turn against an in-memory game. Shows that the chosen AI calls
 * the rules engine for the roll, prints how long the turn took and what it used,
 * and lists the tools the session held. It fails if the session held any tool
 * that is not the game's own.
 *
 *   pnpm gm:smoke
 *   pnpm gm:smoke "Doran muhafızın anahtarını çalmaya çalışıyor"
 */
import { cryptoRng } from '@dnd/rules-engine';
import { config } from '../config.ts';
import { EventLog } from '../event-log.ts';
import { Game } from '../game.ts';
import { runGmTurn } from '../gm/gm.ts';
import { GmSurfaceError } from '../gm/guard.ts';
import { GM_PROVIDERS } from '../gm/settings.ts';
import { unsavedParty } from '../party-save.ts';
import { GameStore } from '../store.ts';

const action = process.argv[2] ?? 'Lira, mahzenin sıkışmış demir kapısını omuzlayarak açmaya çalışıyor.';

const save = unsavedParty();
const log = new EventLog(save);
const game = new Game({ log, rng: cryptoRng(), store: new GameStore(save), seedParty: true });

log.subscribe((event) => {
  if (event.type === 'ability_check') {
    console.log(
      `\n[kural motoru] ${event.characterName} ${event.skill ?? event.ability}: d20 ${event.rolls.join(', ')} ${event.modifier >= 0 ? '+' : ''}${event.modifier} = ${event.total}, DC ${event.dc}, ${event.success ? 'başarılı' : 'başarısız'}\n`,
    );
  } else if (event.type === 'dice_roll') {
    console.log(`\n[kural motoru] ${event.result.expression} = ${event.result.total}\n`);
  } else if (event.type === 'combat') {
    console.log(`\n${event.lines.map((line) => `[kural motoru] ${line}`).join('\n')}\n`);
  } else if (event.type === 'character') {
    console.log(`\n[kural motoru] ${event.text}\n`);
  }
});

log.append({
  type: 'narration',
  text: 'Terk edilmiş değirmenin mahzenine indiniz. Karşınızda paslı, demir bir kapı var; arkasından su sesi geliyor.',
});
log.append({ type: 'player_action', actor: 'Lira', text: action });

const provider = GM_PROVIDERS[config.gm.provider];
console.log(`Yapay zekâ: ${provider.label}`);
console.log(`Model: ${config.gm.model}, efor: ${config.gm.effort}`);
console.log(`Oyuncu: ${action}\n`);

const started = Date.now();
try {
  // Which tools the AI called: two tools can leave the same lines in the log. The Agent SDK path does not report its calls.
  const called: string[] = [];
  const result = await runGmTurn(game, (text) => process.stdout.write(text), config.gm, { usage: () => {}, tool: (call) => called.push(call.name) });
  const rolls = log.recent(50).filter((e) => e.type === 'ability_check' || e.type === 'dice_roll' || e.type === 'saving_throw' || e.type === 'combat').length;
  console.log(`\n\nÖneriler (${result.suggestions.length}): ${result.suggestions.join(' | ') || 'yok'}`);
  console.log('\n\n--- Ölçüm ---');
  console.log(`Toplam süre: ${(result.durationMs / 1000).toFixed(1)} sn (duvar saati ${((Date.now() - started) / 1000).toFixed(1)} sn)`);
  if (result.firstTokenMs !== undefined) console.log(`İlk token: ${(result.firstTokenMs / 1000).toFixed(1)} sn`);
  console.log(`Model çağrısı: ${result.modelCalls}, motor zarı: ${rolls}`);
  const fresh = result.inputTokens - result.cacheReadTokens - result.cacheWriteTokens;
  console.log(`Token: ${result.inputTokens} girdi (${fresh} yeni, ${result.cacheWriteTokens} önbelleğe yazıldı, ${result.cacheReadTokens} önbellekten okundu), ${result.outputTokens} çıktı`);
  console.log(`API fiyatıyla karşılığı: ${result.costKnown === false ? 'bu modelin fiyatı tabloda yok' : `$${result.costUsd.toFixed(4)}`}`);
  if (called.length > 0) console.log(`Çağrılan araçlar (${called.length}): ${called.join(', ')}`);
  console.log(`Oturumdaki araçlar (${result.sessionTools.length}): ${result.sessionTools.join(', ')}`);
  console.log(`Oturumdaki MCP sunucuları (${result.sessionMcpServers.length}): ${result.sessionMcpServers.join(', ') || 'yok'}`);
  console.log('Araç denetimi: oturumda yalnızca oyunun kendi araçları var.');
  if (rolls === 0) console.log('UYARI: GM hiç zar aracı çağırmadı.');
} catch (error) {
  if (error instanceof GmSurfaceError) {
    console.error('\nHATA: GM oturumunda oyunun dışında araçlar var; tur durduruldu.');
    console.error(`Yabancı araç sayısı: ${error.tools.length}, yabancı MCP sunucuları: ${error.mcpServers.join(', ') || 'yok'}`);
    for (const name of error.tools) console.error(`  ${name}`);
  } else {
    console.error('\nGM turu çalışmadı:', error instanceof Error ? error.message : error);
    console.error(
      config.gm.provider === 'local'
        ? 'LM Studio açık, sunucusu başlatılmış ve modeli yüklü olmalı. Başka bir adresteyse .env dosyasındaki LOCAL_AI_URL satırını kontrol et.'
        : provider.keyName
          ? `.env dosyasındaki ${provider.keyName} anahtarını, hesabın bakiyesini ve GM_MODEL adını kontrol et.`
          : 'Claude girişini kontrol et: terminalde `claude` çalıştırıp /login yaz ya da .env dosyasında başka bir GM_PROVIDER seç.',
    );
  }
  process.exitCode = 1;
}
