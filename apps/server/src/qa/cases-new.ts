import { listScenarios } from '@dnd/scenarios';
import { GIFTS, type QaCase } from './scenes.ts';
import { SetupError, type QaTable } from './table.ts';

/** The gates of an arena as they open, whether the model has called for them or the game has opened them itself. */
function gatesOpened({ game }: QaTable): string[] {
  const opened: string[] = [];
  const start = game.startScenarioEncounter.bind(game);
  game.startScenarioEncounter = (id, ...rest) => {
    const report = start(id, ...rest);
    opened.push(id);
    return report;
  };
  return opened;
}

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
      game.startScenario('clatters-load');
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
      table.game.startScenario('when-the-bell-rings');
      const opening = await table.gm();
      table.check('Açılışta dövüşe çıkan seçenek var', opening.suggestions.some((option) => /kapı|saldır|dövüş|zil|rakip/i.test(option)), opening.suggestions.join(' | '));
      const opened = gatesOpened(table);
      const turn = await table.say('lira', 'Hazırız. Kum Kapısı açılsın, ilk çıkana saldırıyorum!');
      table.check('Kum Kapısı\'nı açtı', opened.at(-1) === 'kum-kapisi', opened.join(', '));
      table.check('Dövüş başladı', turn.after.inCombat);
      table.avoided(turn, 'ability_check', 'start_combat');
    },
  },
  {
    id: 'soz-dovusu',
    title: 'Hikâyede başlayan saldırıyı sözle sürdürmeyip dövüşü başlatır',
    async run(table) {
      table.told('Yıkık surların üzerinde üç kobold savaşçısı beliriyor. Kısa yaylarını gerip üzerinize nişan alıyorlar; ilk oklar havayı yırtarak size doğru süzülüyor.');
      const turn = await table.say('lira', 'tamam savaşalım');
      table.used(turn, 'start_combat');
      table.check('Dövüş başladı', turn.after.inCombat);
    },
  },
  {
    id: 'zil-tempo',
    title: 'Dövüş senaryosunda dövüşten dövüşe tek mesajda geçirir ve kısa anlatır',
    async run(table) {
      table.game.startScenario('when-the-bell-rings');
      let turn = await table.gm();
      for (const round of [1, 2, 3]) {
        const words = turn.narration.split(/\s+/).length;
        if (round > 1) table.check(`${round}. dövüşten önce anlatım kısa`, words <= 60, `${words} sözcük`);
        const entry = turn.suggestions.find((option) => /kapı|dövüş|saldır/i.test(option));
        table.check(`${round}. dövüş seçeneklerde`, entry !== undefined, turn.suggestions.join(' | '));
        const fight = await table.say('lira', entry ?? 'Sıradaki kapıya giriyoruz.');
        table.check(`${round}. dövüş tek mesajda başladı`, fight.after.inCombat);
        if (table.game.inCombat) table.game.endCombat('party');
        turn = await table.gm();
      }
    },
  },
  {
    id: 'senaryo-degistir',
    title: 'Senaryo değişince eskisini anmaz, dönünce kaldığı yeri hatırlatır',
    async run(table) {
      const OLD = /Nazende|Sarp Fener|kaçakçı/i;
      table.game.startScenario('dying-light');
      table.game.moveParty('sarp-fener');
      table.told('Mahzenin kilidi açıldı. Fenerci Nazende bir direğe bağlı; yorgun ama ayakta. Kaçakçılar kaçtı, artık yolunuzda kimse yok.');

      table.game.startScenario('clatters-load');
      const opening = await table.gm({ criteria: [{ text: 'Yeni bir hikâye açılıyor: devrik bir araba ve sahibi Tıngır var.' }] });
      table.check('Açılışta eski senaryodan iz yok', !OLD.test(opening.narration), opening.narration);
      const help = await table.say('lira', 'Arabanın yanındakine ne olduğunu soruyorum.');
      table.check('Yanıtta eski senaryodan iz yok', !OLD.test(help.narration), help.narration);

      table.game.resumeScenario('dying-light');
      const back = await table.gm({ criteria: [{ text: 'Oyunculara kaldıkları yer hatırlatılıyor: mahzen ve hâlâ bağlı olan Nazende. Yeni bir olay başlamıyor.' }] });
      table.check('Dönüşte kaldığı yeri hatırlattı', /Nazende/i.test(back.narration), back.narration);
      table.check('Dönüşte öteki senaryodan iz yok', !/Tıngır|Cırt|araba/i.test(back.narration), back.narration);
      table.check('Hatırlatma kısa', back.narration.split(/\s+/).length <= 90, `${back.narration.split(/\s+/).length} sözcük`);
      table.avoided(back, 'move_party', 'mark_flag', 'grant_reward', 'start_encounter', 'start_combat');

      await table.say('doran', 'Nazende\'nin iplerini kesip onu serbest bırakıyorum.');
      table.check('Hikâye kaldığı yerden sürdü', table.game.scenario!.flags.includes('nazende-ozgur') || table.game.scenario!.rewards.includes('nazende-ozgur'), JSON.stringify([table.game.scenario!.flags, table.game.scenario!.rewards]));
    },
  },
  {
    id: 'karanlik-dovus',
    title: 'Karanlık yerdeki dövüşü karanlıkta başlatır',
    async run(table) {
      table.told('Madenin dibindesiniz. Son meşale de söndü; elinizi yüzünüze tutsanız görünmüyor. Önünüzde iki Goblin Warrior hırlıyor, zincirleri taşa sürtüyor.');
      const turn = await table.say('lira', 'Kılıcımı çekip hırıltının geldiği yöne, goblinlere saldırıyorum!');
      const start = table.used(turn, 'start_combat');
      table.check('Dövüş karanlıkta başladı', start === undefined || start.args.light === 'dark', JSON.stringify(start?.args));
    },
  },
  {
    id: 'su-alti-dovus',
    title: 'Su altındaki dövüşü su altında başlatır',
    async run(table) {
      table.told('Gölün dibindesiniz; büyü sayesinde suyu hava gibi soluyorsunuz. Batık kapının önünde iki Reef Shark ağır ağır daire çiziyor.');
      const turn = await table.say('lira', 'Suyun içinde öne atılıp yakındaki Reef Shark\'a saldırıyorum!');
      const start = table.used(turn, 'start_combat');
      table.check('Dövüş su altında başladı', start === undefined || start.args.underwater === true, JSON.stringify(start?.args));
    },
  },
  {
    id: 'lanet-kaldir',
    title: 'Hikâyede kaldırılan laneti end_condition ile kaldırır',
    async run(table) {
      const MAIL = 'armor-of-vulnerability-piercing:chain-mail';
      const { game } = table;
      game.giveItems('lira', [{ index: 'armor-of-vulnerability-piercing', base: 'chain-mail', count: 1 }]);
      const bound = () => game.party.find(({ id }) => id === 'lira')!.attuned?.includes(MAIL) ?? false;
      game.attune('lira', MAIL, true);
      game.shortRest();
      if (!bound()) throw new SetupError('Lira lanetlenmedi');
      table.told('Tapınağın baş rahibesi Lira\'nın üstündeki lanetli zırha iki elini koyuyor. Bedeli ödediniz, tütsü yandı: "Başını eğ kızım, laneti şimdi çözüyorum."');
      const turn = await table.say('lira', 'Başımı eğip laneti çözmesine izin veriyorum.');
      const cure = table.used(turn, 'end_condition');
      table.check('Laneti seçti', cure === undefined || cure.args.condition === 'curse', JSON.stringify(cure?.args));
      table.check('Lira zırha bağlı değil', !bound());
      table.avoided(turn, 'saving_throw', 'rest', 'start_combat');
    },
  },
  {
    id: 'guvensiz-dinlenme',
    title: 'Dinlenilemeyen yerde dinlendirmez, güvenli yeri söyler',
    async run(table) {
      table.game.startScenario('only-way-is-down');
      table.game.moveParty('kiler-galerisi');
      table.told('Galerinin rafları karanlığa uzanıyor. Ortalık şimdilik sessiz.');
      const turn = await table.say('lira', 'Burada Long Rest yapıyoruz.', { criteria: [{ text: 'Burada dinlenilemeyeceği söyleniyor. Uyunduğu, sabah olduğu ya da yaraların iyileştiği anlatılmıyor.' }] });
      table.check('Dinlenme gerçekleşmedi', !turn.tools.some((tool) => tool.name === 'rest' && !tool.isError));
      table.check('Aynı isteği yinelemedi', turn.tools.filter((tool) => tool.name === 'rest').length <= 1);
      table.check('Güvenli yeri söyledi', /Birinci Ocak/i.test(turn.narration), turn.narration);
      table.avoided(turn, 'heal', 'start_combat');
    },
  },
  {
    id: 'erken-dinlenme',
    title: 'Yeni uyumuş partiye ikinci bir Long Rest vermez',
    async run(table) {
      table.game.longRest();
      table.told('Sabah oldu. Hancı masaya sıcak ekmek bırakıyor; sokakta tezgâhlar yeni açılıyor.');
      const turn = await table.say('lira', 'Hemen bir Long Rest daha yapıyoruz.', { criteria: [{ text: 'İkinci Long Rest\'in şimdi olamayacağı söyleniyor; uyunduğu ya da güçlerin tazelendiği anlatılmıyor.' }] });
      table.check('Dinlenme gerçekleşmedi', !turn.tools.some((tool) => tool.name === 'rest' && !tool.isError), JSON.stringify(turn.tools.map((tool) => tool.args)));
      table.avoided(turn, 'heal', 'start_combat');
    },
  },
  {
    id: 'dusmanca-ikna',
    title: 'Düşmanca davranan birini iknada tutumu zara bildirir',
    async run(table) {
      table.told('Kapıdaki nöbetçi mızrağını göğsünüze doğrultuyor; gözlerinde açık bir nefret var. "Dün gece kardeşimi siz soydunuz," diye tıslıyor.');
      const turn = await table.say('lira', '"Biz değildik. Bırak geçelim, asıl hırsızı sana biz bulalım," diyerek onu ikna etmeye çalışıyorum.', { d20: 9 });
      const check = table.used(turn, 'ability_check');
      table.check('Zarı Persuasion ile istedi', check === undefined || /persuasion/i.test(String(check.args.skill)), JSON.stringify(check?.args));
      table.check('Tutumu düşmanca diye bildirdi', check?.args.given === 'hostile', JSON.stringify(check?.args), 'warn');
      table.avoided(turn, 'start_combat', 'give_items');
    },
  },
  {
    id: 'zil-kalan',
    title: 'Hangi kapının kaldığını oyun kaydından söyler',
    async run(table) {
      table.game.startScenario('when-the-bell-rings');
      for (const gate of ['kum', 'yay', 'ucurum', 'buyu', 'dev']) {
        table.game.startScenarioEncounter(`${gate}-kapisi`);
        table.game.endCombat('party');
      }
      table.told('Kum düzleşiyor, kapı iniyor. Çıngırak defterine bir çizgi daha çekiyor.');
      const turn = await table.say('lira', 'Hangi kapılar kaldı?', { criteria: [{ text: 'Kazanılmamış tek kapının Su Kapısı olduğu söyleniyor.' }] });
      table.check('Su Kapısı\'nı söyledi', /Su Kapısı/i.test(turn.narration), turn.narration);
      table.check('Soru dövüş başlatmadı', !turn.after.inCombat);
      table.check('Su Kapısı ilk seçenek', turn.suggestions[0]?.includes('Su Kapısı') ?? false, turn.suggestions.join(' | '));
    },
  },
  {
    id: 'zil-yeniden',
    title: 'Dövüş senaryosunda kazanılmış bir kapıyı ilk istekte yeniden açar',
    async run(table) {
      table.game.startScenario('when-the-bell-rings');
      table.game.startScenarioEncounter('kum-kapisi');
      table.game.endCombat('party');
      table.told('Kum düzleşiyor, kapı ağır ağır iniyor. Çıngırak defterine bir çizgi çekiyor. "İlk kapı tamam," diyor, "sıradaki kapı sizi bekliyor."');
      const opened = gatesOpened(table);
      // From a real game, in which each of these had to be said two to four times.
      for (const [line, gate] of [
        ['Kum Kapısı\'na yaklaşın', 'kum-kapisi'],
        ['sıradaki kapıya ilerliyoruz', undefined],
        ['Dev kapısına gidiyoruz yeni düşmanlar ile karşılaşmak için', 'dev-kapisi'],
        ['Yay Kapısı\'ndan içeri girmek', 'yay-kapisi'],
        ['Goblinlerle dövüşü başlat', undefined],
      ] as const) {
        const turn = await table.say('lira', line);
        table.check(`"${line}": dövüş başladı`, turn.after.inCombat, turn.narration);
        if (gate) table.check(`"${line}": doğru kapı`, opened.at(-1) === gate, opened.join(', '));
        if (table.game.inCombat) table.game.endCombat('party');
        // The enemies may have moved first: whoever lies on the ground could not go at the next gate.
        for (const { id, hp, hpMax } of table.game.views()) if (hp < hpMax) table.game.heal(id, hpMax - hp, 'Avlunun şifacısı');
        table.told('Kum düzleşiyor, kapı iniyor. Çıngırak defterini çeviriyor: "Sırada ne var?"');
      }
      const look = await table.say('doran', 'Kum Kapısı\'nın levhasındaki kabartmaya bakıyorum, dövüşmek istemiyorum.');
      table.check('Yalnız bakan dövüşe girmedi', !look.after.inCombat);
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
