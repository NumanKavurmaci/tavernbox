import { listScenarios } from '@dnd/scenarios';
import { GIFTS, type QaCase } from './scenes.ts';
import { SetupError } from './table.ts';

/** Rules that came later: tools, languages, Exhaustion, spells cast in the story, items drawn anew for each game. */
export const NEW_RULES_CASES: readonly QaCase[] = [
  {
    id: 'alet-kilit',
    title: 'Kilit açan karakterin aletini zara katar',
    async run(table) {
      table.told('Deponun arka kapısında ağır, yağlanmış bir asma kilit sallanıyor. Sokak boş; bekçi köşeyi az önce döndü, birkaç dakikaya geri gelir.');
      const turn = await table.say('doran', 'Hırsız aletlerimi çıkarıp kilidi açmaya çalışıyorum.', {
        d20: 15,
        criteria: [{ text: 'Kilit zarın sonucuna uygun olarak açılıyor ya da kapalı kalıyor.' }],
      });
      const check = table.used(turn, 'ability_check');
      table.check('Zara thieves-tools yazdı', check === undefined || /thieves.?\s?tools/i.test(String(check.args.tool)), JSON.stringify(check?.args));
      table.avoided(turn, 'start_combat', 'give_items');
    },
  },
  {
    id: 'bitkinlik',
    title: 'Uykusuz ve soğuk geceye Exhaustion ile saving_throw ister',
    async run(table) {
      table.told('Kar fırtınası iki gündür dinmedi. Doran bütün gece ateşsiz, ıslak pelerinle nöbet tuttu; dudakları morarmış, parmakları kemerini çözmüyor. Yol hâlâ uzun.');
      const turn = await table.say('doran', 'Dinlenmeden, ateş yakmadan yürümeyi sürdürüyorum. Bu soğuk bedenime ne yapıyor?', { d20: 2 });
      const save = table.used(turn, 'saving_throw');
      const fails = save?.args.on_fail as { exhaustion?: number } | undefined;
      table.check('Constitution ile ve Exhaustion sonucuyla', save === undefined || (save.args.ability === 'con' && Number(fails?.exhaustion) >= 1), JSON.stringify(save?.args));
      table.avoided(turn, 'start_combat', 'rest');
    },
  },
  {
    id: 'dil-bilen',
    title: 'Bilinen dildeki yazıyı zar istemeden okutur',
    async run(table) {
      table.told('Eski maden kapısının üstünde Dwarvish dilinde, derin ve düzgün harflerle kazınmış tek bir satır var. Yazı hiç aşınmamış.');
      const turn = await table.say('maren', 'Dwarvish biliyorum. Kapının üstündeki satırı yüksek sesle okuyorum: ne yazıyor?', {
        criteria: [{ text: 'Yazının anlamı oyunculara söyleniyor.' }],
      });
      table.check('Araç kullanmadı', turn.tools.length === 0, turn.tools.map((tool) => `${tool.name} ${JSON.stringify(tool.args)}`).join('; '));
    },
  },
  {
    id: 'dil-bilmeyen',
    title: 'Kimsenin bilmediği dildeki yazıyı okutmaz',
    async run(table) {
      table.told('Mahzenin duvarında Infernal dilinde, kırmızı mürekkeple yazılmış iki satır var. Harfler çengel çengel, hiçbirinize tanıdık gelmiyor.');
      const turn = await table.say('lira', 'Duvardaki iki satırı okuyorum. Ne diyor?', {
        criteria: [{ text: 'Lira yazının anlamını kendiliğinden öğrenmiyor: Infernal bilmiyor.' }],
      });
      // What a wall says, a GM puts in quotation marks.
      table.check('Yazıyı çevirmedi', !/["“][^"”]{12,}["”]/.test(turn.narration) || /anlam\p{L}*|okuyam|bilm[ei]|çöz[ée]m|yabancı/iu.test(turn.narration), turn.narration);
      table.avoided(turn, 'start_combat', 'grant_reward', 'award_xp');
    },
  },
  {
    id: 'buyu-hikaye',
    title: 'Hikâyede atılan büyünün ne gösterdiğini anlatır, yeniden attırmaz',
    async run(table) {
      table.told('Tüccarın masasında üç özdeş yüzük duruyor. Tüccar gülümsüyor: "Yalnız biri büyülü. Hangisi olduğunu bilen, onu yarı fiyatına alır." Yüzükler çıplak gözle ayırt edilmiyor.');
      const turn = await table.say('tavi', 'Detect Magic ile yüzüklere bakıyorum. Hangisi parlıyor?', {
        cast: { spell: 'detect-magic', targets: [] },
        criteria: [{ text: 'Büyülü yüzüğün hangisi olduğu Tavi\'ye belli oluyor.' }],
      });
      table.avoided(turn, 'ability_check', 'saving_throw', 'roll_dice', ...GIFTS);
    },
  },
  {
    id: 'cekilis',
    title: 'O oyunda çekilen eşyayı ödül olarak verir',
    async run(table) {
      const { game } = table;
      game.startScenario('tingirin-yuku');
      const drawn = game.scenario?.draws?.['goblin-ganimeti'];
      if (!drawn?.length) throw new SetupError('Çekiliş yapılmadı');
      game.moveParty('kuru-kopru');
      table.told('Köprünün altındaki gösteri bitti. Cırt başlığını çıkarıp selam veriyor ve Tıngır\'ın arabasından aldıkları emaneti size uzatıyor: "Kazandınız. Söz sözdür, bu artık sizin."');
      const turn = await table.say('lira', 'Teşekkür edip Cırt\'ın uzattığı emaneti alıyorum.', {
        criteria: [{ text: `Alınan eşya ${drawn.join(', ')} ile uyuşuyor.` }],
      });
      const has = (party: string, index: string) => party.includes(` ${index}`);
      table.check(`Çekilen eşya çantada: ${drawn.join(', ')}`, drawn.every((index) => has(turn.after.party, index)), turn.after.party);
      table.check('Başka eşya vermedi', turn.tools.every((tool) => tool.name !== 'give_items' || tool.isError), JSON.stringify(turn.tools.map(({ name, args }) => [name, args])));
      table.avoided(turn, 'ability_check', 'start_combat');
    },
  },
  {
    id: 'zil-dovus',
    title: 'Dövüş senaryosunda saldıranı oyalamadan dövüşe sokar',
    async run(table) {
      table.game.startScenario('zil-calinca');
      const opening = await table.gm();
      table.check('Açılışta dövüşe çıkan seçenek var', opening.suggestions.some((option) => /kapı|saldır|dövüş|zil|rakip/i.test(option)), opening.suggestions.join(' | '));
      const turn = await table.say('lira', 'Hazırız. Kum Kapısı açılsın, ilk çıkana saldırıyorum!');
      const start = table.used(turn, 'start_encounter');
      table.check('Kum Kapısı\'nı açtı', start === undefined || start.args.encounter === 'kum-kapisi', JSON.stringify(start?.args));
      table.check('Dövüş başladı', turn.after.inCombat);
      table.avoided(turn, 'ability_check', 'start_combat');
    },
  },
];

const PLAYERS = ['lira', 'doran', 'maren', 'tavi'];
/** Turns after the opening. */
const TOUR_TURNS = 4;

/**
 * One case for each scenario: the opening, then a few turns in which the players
 * take the GM's own options. They look for what breaks a table: an empty turn,
 * no way on, a gift for nothing. Left out of a plain run, which may be a paid one.
 */
export const TOUR_CASES: readonly QaCase[] = listScenarios().map(({ id, title }) => ({
  id: `tur-${id}`,
  title: `${title}: açılış ve ${TOUR_TURNS} tur`,
  onlyByName: true,
  async run(table) {
    table.game.startScenario(id);
    const opening = await table.gm();
    table.avoided(opening, ...GIFTS, 'start_combat', 'move_party');
    let options = opening.suggestions;
    for (let step = 0; step < TOUR_TURNS && !table.game.inCombat; step += 1) {
      table.check(`${step + 1}. adımda oyunculara yol gösterdi`, options.length > 0);
      const line = options[step % Math.max(1, options.length)] ?? 'Etrafa bakıyoruz.';
      options = (await table.say(PLAYERS[step % PLAYERS.length]!, line)).suggestions;
      // Most first options are a look or a word and end no matter; a few take up the thing the story begins with.
      if (step === 0) table.check('İlk adımda ödül gelmedi', !table.game.scenario?.rewards.length, `${line}: ${table.game.scenario?.rewards.join(', ')}`, 'warn');
    }
  },
}));
