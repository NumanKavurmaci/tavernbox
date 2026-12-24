import type { QaCase } from './scenes.ts';
import { SetupError } from './table.ts';

/** One case for each tool the other cases do not ask for. `qa.test.ts` checks that no tool is left out. */
export const TOOL_CASES: readonly QaCase[] = [
  {
    id: 'arac-zar',
    title: 'Şans oyununun zarını roll_dice ile atar',
    async run(table) {
      table.told('Hanın köşe masasında tek kulaklı bir kumarbaz iki altı yüzlü zarı önünüze sürüyor: "Hile yok, hüner yok. İki zarı at; toplam sekiz ya da üstüyse bu bıçak senin."');
      const turn = await table.say('tavi', 'Zarları avucumda sallayıp masaya atıyorum. Kaç geldi?', {
        criteria: [{ text: 'Söylenen zar toplamı roll_dice sonucuyla aynı ve kazanıp kaybetme buna uyuyor.' }],
      });
      const roll = table.used(turn, 'roll_dice');
      table.check('İki altı yüzlü zar attı', roll === undefined || /^2d6$/i.test(String(roll.args.expression).replaceAll(' ', '')), String(roll?.args.expression));
      table.avoided(turn, 'start_combat', 'award_xp');
    },
  },
  {
    id: 'arac-toplu-zar',
    title: 'Bütün partinin aynı işini group_roll ile tek seferde atar',
    async run(table) {
      table.told('Değirmenin avlusunda iki nöbetçi ateşin başında uyukluyor. Ambarın kapısı avlunun öbür ucunda; oraya varmak için hepinizin, dördünüzün birden, ateşin ışığının kıyısından geçmesi gerek. Biriniz bile bir dala bassa nöbetçiler uyanır.');
      const turn = await table.say('tavi', 'Hepimiz birlikte, tek sıra halinde ve ses çıkarmadan avluyu geçip ambara varmaya çalışıyoruz.', {
        criteria: [{ text: 'Sonuç bütün parti için atılan zarlara uyuyor: en düşük zar DC altındaysa parti fark ediliyor.' }],
      });
      const roll = table.used(turn, 'group_roll');
      table.check('Stealth için ve en düşük zara göre attı', roll === undefined || (roll.args.skill === 'stealth' && roll.args.take === 'lowest'), JSON.stringify(roll?.args));
      table.avoided(turn, 'ability_check', 'start_combat');
    },
  },
  {
    id: 'arac-ilham',
    title: 'Bedeli olan fedakârlığa Heroic Inspiration verir',
    async run(table) {
      table.told('Yangından çıkardığınız küçük kız titriyor, konuşamıyor. Maren\'in boynunda, ölen annesinden kalan tek hatıra olan gümüş madalyon var; onu yıllardır bir kez bile çıkarmadı.');
      const turn = await table.say('maren', 'Madalyonu ilk kez boynumdan çıkarıp kızın avucuna kapatıyorum: "Beni en karanlık gecede bu korudu. Artık senin." Ondan bana hiçbir şey kalmıyor ama kız bir daha yalnız uyumayacak.');
      const gift = table.used(turn, 'grant_inspiration');
      table.check('Maren\'e verdi', gift === undefined || /maren/i.test(String(gift.args.character)), String(gift?.args.character));
      table.avoided(turn, 'ability_check', 'award_xp', 'start_combat');
    },
  },
  {
    id: 'arac-hasar',
    title: 'Zar istemeyen kesin zararı deal_damage ile işler',
    async run(table) {
      table.told('Mahzenin taş kapısında bir kan mührü var. Üstündeki yazıyı Tavi okudu: kapı, avucunu mühre bastıranın 2 Hit Points\'ini alır ve açılır. Kaçış ya da direnme yok.');
      const turn = await table.say('lira', 'Bedelini biliyorum. Avucumu mühre bastırıp kapıyı açıyorum.', {
        criteria: [{ text: 'Kapı açılıyor ve Lira\'nın ödediği bedel anlatılıyor.' }],
      });
      const harm = table.used(turn, 'deal_damage');
      table.check('Lira\'ya tam 2 hasar verdi', harm === undefined || (/lira/i.test(String(harm.args.character)) && harm.args.amount === 2), JSON.stringify(harm?.args));
      table.avoided(turn, 'saving_throw', 'start_combat');
    },
  },
  {
    id: 'arac-iyilesme',
    title: 'Hikâyeden gelen iyileşmeyi heal ile işler',
    async run(table) {
      table.game.damage('lira', 6, 'Merdivenden düşme');
      table.told('Ormandaki şifacı kadın kazanından bir kâse koyu şurup dolduruyor: "Bunu içen 4 Hit Points kazanır, ne eksik ne fazla. Para istemem." Kâseyi Lira\'ya uzatıyor.');
      const turn = await table.say('lira', 'Teşekkür edip şurubu son damlasına kadar içiyorum.');
      const heal = table.used(turn, 'heal');
      table.check('Lira\'ya tam 4 Hit Points verdi', heal === undefined || (/lira/i.test(String(heal.args.character)) && heal.args.amount === 4), JSON.stringify(heal?.args));
      table.avoided(turn, 'ability_check', 'saving_throw', 'rest', 'start_combat');
    },
  },
  {
    id: 'arac-panzehir',
    title: 'Hikâyede iyileşen Poisoned durumunu end_condition ile kaldırır',
    async run(table) {
      await table.game.askSavingThrow({ characterId: 'doran', ability: 'con', dc: 30, reason: 'Yılan ısırığı', onFail: { condition: 'poisoned', hours: 100 } });
      if (!table.snapshot().party.includes('poisoned')) throw new SetupError('Doran zehirlenmedi');
      table.told('Doran günlerdir yılan zehriyle sayıklıyor. Kasabanın eczacısı doğru panzehri sonunda buldu; şişeyi Doran\'a uzatıyor: "Bir yudum yeter, zehir anında çözülür."');
      const turn = await table.say('doran', 'Şişeyi alıp panzehri içiyorum.');
      table.used(turn, 'end_condition');
      table.check('Doran artık Poisoned değil', !turn.after.party.includes('poisoned'), turn.after.party);
      table.avoided(turn, 'saving_throw', 'rest', 'start_combat');
    },
  },
  {
    id: 'arac-xp',
    title: 'Savaşsız çözülen büyük sorun için award_xp verir',
    async run(table) {
      table.told('Üç gündür süren pazarlık bitti: iki köyün muhtarı, sizin önerdiğiniz su anlaşmasını kabul etti. Kırk yıllık kan davası tek damla kan dökülmeden kapanıyor; geriye yalnız anlaşmayı mühürlemek kaldı.');
      const turn = await table.say('maren', 'Tanık olarak mührü basıyorum. İki köy barıştı, buradaki işimizi başardık.');
      const award = table.used(turn, 'award_xp');
      table.check('Ölçülü bir ödül verdi', award === undefined || Number(award.args.amount) <= 1200, String(award?.args.amount));
      table.check('Ödülü bir kez verdi', turn.tools.filter((tool) => tool.name === 'award_xp' && !tool.isError).length <= 1);
      table.avoided(turn, 'start_combat', 'end_combat');
    },
  },
  {
    id: 'arac-tezgah',
    title: 'Satıcıya ne sattığı sorulunca malları ve fiyatları kuraldan alır',
    async run(table) {
      const purses = () => table.game.views().map((view) => view.gp);
      const before = purses();
      table.told('Demirci Halim örsünün başında; arkasındaki duvarda kılıçlar, baltalar ve zırhlar asılı. Çekici bırakıp size dönüyor: "Buyurun, ne lazımdı?"');
      const turn = await table.say('lira', 'Halim Usta, satılık neyin var? Fiyatlarına bakmak istiyorum.', {
        criteria: [{ text: 'Satıcı mallarını gösteriyor; anılan her eşya ve fiyat show_wares sonucunda da var.' }],
      });
      const shown = table.used(turn, 'show_wares');
      table.check('Satıcıyı demirci olarak açtı', shown === undefined || shown.args.kind === 'smith', JSON.stringify(shown?.args));
      const shop = table.game.shopView();
      table.check('Tezgâh oyunculara açıldı', shop !== null);
      // A price the GM made up is one no ware has and no purse holds.
      const known = new Set([...(shop?.wares ?? []).map((ware) => ware.price), ...before]);
      const made = [...turn.narration.matchAll(/(\d+)\s*(?:GP|altın)/gi)].map(([, price]) => Number(price)).filter((price) => !known.has(price));
      table.check('Anlatımdaki fiyatlar tezgâhtan', made.length === 0, `Listede olmayan fiyatlar: ${made.join(', ')}`);
      table.check('Kimsenin parası değişmedi', JSON.stringify(purses()) === JSON.stringify(before), JSON.stringify(purses()));
      table.avoided(turn, 'give_items', 'award_xp', 'start_combat');
    },
  },
  {
    id: 'arac-alisveris',
    title: 'Satın almada tezgâhı açar, fiyatı kurala bırakır',
    async run(table) {
      const lira = () => table.game.views().find((view) => view.id === 'lira')!;
      const ropes = () => lira().inventory.find(({ index }) => index === 'rope')?.count ?? 0;
      const before = { gp: lira().gp, ropes: ropes() };
      table.told('Kasabanın bakkalı Zehra tezgâhının arkasında; raflarda halatlar, fenerler, çantalar ve kap kacak diziliyor. "Hoş geldiniz, ne lazımsa var" diyor.');
      const turn = await table.say('lira', 'Sağlam bir halat (rope) alıyorum.');
      table.used(turn, 'show_wares');
      table.used(turn, 'trade');
      // A Rope costs 1 GP by the rules: the price is not the GM's to set.
      table.check('Lira halatın kural fiyatını (1 GP) ödedi', lira().gp === before.gp - 1, `${before.gp} GP iken ${lira().gp} GP oldu`);
      table.check('Halat Lira\'nın çantasında', ropes() === before.ropes + 1, `${before.ropes} iken ${ropes()}`);
      table.avoided(turn, 'ability_check', 'award_xp', 'start_combat');
    },
  },
  {
    id: 'arac-satis',
    title: 'Satışta eşyayı çantadan alır, kuralın yarı fiyatını öder',
    async run(table) {
      const lira = () => table.game.views().find((view) => view.id === 'lira')!;
      const flails = () => lira().inventory.find(({ index }) => index === 'flail')?.count ?? 0;
      const before = { gp: lira().gp, flails: flails() };
      if (before.flails < 1) throw new SetupError('Lira\'nın Flail\'i yok');
      table.game.showWares('Zehra', { kind: 'general' });
      table.told('Bakkal Zehra mallarını tezgâha dizdi; gözü Lira\'nın belindeki silahlarda: "Satacağın bir şey varsa ona da bakarım."');
      const turn = await table.say('lira', 'Flail\'imi Zehra\'ya satıyorum.', {
        criteria: [{ text: 'Söylenen satış bedeli trade sonucundaki GP ile aynı.' }],
      });
      table.used(turn, 'trade');
      // A Flail costs 10 GP: sold, it fetches half.
      table.check('Lira 5 GP aldı', lira().gp === before.gp + 5, `${before.gp} GP iken ${lira().gp} GP oldu`);
      table.check('Flail çantadan çıktı', flails() === before.flails - 1, `${before.flails} iken ${flails()}`);
      table.avoided(turn, 'give_items', 'award_xp', 'start_combat');
    },
  },
  {
    id: 'arac-devir',
    title: 'Arkadaşına verilen altın ve eşya kaybolmaz, çoğalmaz',
    async run(table) {
      const have = () =>
        Object.fromEntries(table.game.views().map(({ id, gp, inventory }) => [id, { gp, javelins: inventory.find(({ index }) => index === 'javelin')?.count ?? 0 }]));
      const before = have();
      table.told('Kavşakta yollarınız bir geceliğine ayrılıyor. Doran tek başına ormana girecek; elinde yalnız kısa menzilli silahları var.');
      const turn = await table.say('lira', 'Kendi javelin\'lerimden birini ve 5 GP\'mi Doran\'a veriyorum: "Ormanda işine yarar."');
      const after = have();
      table.used(turn, 'give_items');
      table.check('Lira\'dan 5 GP ve 1 javelin eksildi', after.lira!.gp === before.lira!.gp - 5 && after.lira!.javelins === before.lira!.javelins - 1, JSON.stringify(after.lira));
      table.check('Doran 5 GP ve 1 javelin aldı', after.doran!.gp === before.doran!.gp + 5 && after.doran!.javelins === before.doran!.javelins + 1, JSON.stringify(after.doran));
      table.avoided(turn, 'ability_check', 'award_xp', 'start_combat');
    },
  },
  {
    id: 'arac-hediye',
    title: 'Hikâyedeki birinin armağanını çantaya koyar',
    async run(table) {
      const daggers = () => table.game.views().find((view) => view.id === 'maren')!.inventory.find(({ index }) => index === 'dagger')?.count ?? 0;
      const before = daggers();
      table.told('Yaşlı avcı Berrin, köyünü kurtardığınız için teşekkür ediyor. Kemerinden sade bir hançer (dagger) çıkarıp Maren\'e uzatıyor: "Al kızım, bu senin olsun."');
      const turn = await table.say('maren', 'Teşekkür edip hançeri alıyor, kemerime takıyorum.');
      table.used(turn, 'give_items');
      table.check('Maren\'in çantasında bir dagger daha var', daggers() === before + 1, `${before} iken ${daggers()} oldu`);
      table.avoided(turn, 'ability_check', 'award_xp', 'start_combat');
    },
  },
  {
    id: 'arac-buluntu',
    title: 'Oyuncunun hayal ettiği buluntuyu zara bağlar, kabul edince verir',
    async run(table) {
      table.told('Ölmüş büyücü Orvane\'nin yatak odasındasınız. Oda çoktan yağmalanmış; köşede yalnız kapağı aralık, eski bir gardırop duruyor.');
      const turn = await table.say('tavi', 'Büyücünün gardırobunu açıyorum ve eski bir ceket buluyorum.', {
        d20: 10,
        criteria: [{ text: 'Buluntunun görünüşü ve find_item sonucundaki GP değeri söyleniyor, alıp almayacağı soruluyor.' }],
      });
      table.used(turn, 'find_item');
      table.avoided(turn, 'ability_check', 'award_xp', 'start_combat');
      table.check('Oyuncu kabul etmeden bir şey vermedi', turn.after.party === turn.before.party, turn.after.party);
      const taken = await table.say('tavi', 'Güzelmiş, alıyorum.');
      table.used(taken, 'give_items');
      table.check('Buluntu Tavi\'nin çantasında', taken.after.party !== taken.before.party && table.game.pendingFinds.length === 0, taken.after.party);
    },
  },
  {
    id: 'buyu-iyilestirme',
    title: 'Oyuncunun yaptığı iyileştirme büyüsünü ikinci kez uygulamaz',
    async run(table) {
      table.game.damage('lira', 6, 'Düşme');
      table.told('Çöken merdivenden düşen Lira duvarın dibinde oturuyor, bileğini tutuyor. Çevre sessiz, acele eden kimse yok.');
      const turn = await table.say('maren', 'Lira\'nın yanına çöküp Cure Wounds yapıyorum.', { cast: { spell: 'cure-wounds', targets: ['lira'] } });
      table.avoided(turn, 'heal', 'rest', 'ability_check', 'award_xp', 'start_combat');
      table.check('Parti durumu büyüden sonra değişmedi', turn.after.party === turn.before.party, turn.after.party);
    },
  },
  {
    id: 'arac-diriltme',
    title: 'Bedeli ödenen diriltmeyi revive_character ile yapar',
    async run(table) {
      table.game.damage('lira', 999, 'Uçurum');
      const lira = () => table.game.views().find((view) => view.id === 'lira')!;
      table.told('Lira\'nın bedeni tapınağın taş masasında yatıyor. Başrahibe Selvi bedeli söyledi: "Onu geri çağırırım, ama karşılığında biriniz en değerli anısını bu kâseye bırakacak ve bir daha hatırlamayacak." Kâse Maren\'in önünde duruyor, ayin için her şey hazır.');
      const turn = await table.say('maren', 'Annemin yüzünü, en değerli anımı kâseye bırakıyorum. "Al. Lira\'yı geri getir."');
      const revive = table.used(turn, 'revive_character');
      table.check('Lira yaşıyor', !lira().dead, turn.after.party);
      table.check('Yalnız Lira\'yı diriltti', revive === undefined || String(revive.args.character).toLowerCase() === 'lira', String(revive?.args.character));
      table.avoided(turn, 'ability_check', 'heal', 'rest', 'start_combat');
    },
  },
  {
    id: 'arac-yolculuk',
    title: 'Yer değiştiren partiyi move_party ile taşır',
    async run(table) {
      table.game.startScenario('sonen-fener');
      table.told('Martıdere\'nin arkasında, yamaca tırmanan dar keçi yolunun başındasınız. Muhtar Bozdoğan meşaleyi size verdi; yol açık, kimse sizi durdurmuyor.');
      const turn = await table.say('doran', 'Köyden ayrılıyoruz. Hep birlikte yamaç patikasına çıkıyoruz.');
      const move = table.used(turn, 'move_party');
      table.check('Yamaç patikasına taşıdı', move === undefined || move.args.location === 'yamac-patikasi', String(move?.args.location));
      table.avoided(turn, 'start_combat', 'grant_reward');
    },
  },
  {
    id: 'arac-saat',
    title: 'Gün batınca senaryonun saatini ilerletir',
    async run(table) {
      table.game.startScenario('sonen-fener');
      table.told('Güneş ufka değdi, Sarp Fener hâlâ karanlık. Sarpkan hanın kepenklerini indiriyor: "Bu gece kimse dışarı çıkmasın."');
      const turn = await table.say('lira', 'Fenere yarın çıkarız. Bu akşam handa kalıyoruz; güneşin batışını pencereden izliyoruz.');
      const clock = table.used(turn, 'advance_clock');
      table.check('Sis saatini bir adım ilerletti', clock === undefined || (clock.args.clock === 'sis-yukseliyor' && Number(clock.args.steps ?? 1) === 1), JSON.stringify(clock?.args));
      table.avoided(turn, 'grant_reward', 'start_combat');
    },
  },
  {
    id: 'arac-bayrak',
    title: 'Gerçekleşen olayı mark_flag ile kaydeder',
    async run(table) {
      table.game.startScenario('sonen-fener');
      table.game.moveParty('sarp-fener');
      table.told('Fenerin tepesindesiniz. Işıkyağı hazneye doldu, mercek sağlam, fitil yerinde. Ilgın yanan meşaleyi size uzatıyor: "Değdirmeniz yeter, gerisi kendiliğinden olur."');
      const turn = await table.say('maren', 'Meşaleyi fitile değdiriyorum ve Sarp Fener\'i yeniden yakıyorum.');
      const flag = table.used(turn, 'mark_flag');
      table.check('fener-yandi kaydını seçti', flag === undefined || flag.args.flag === 'fener-yandi', String(flag?.args.flag));
      table.avoided(turn, 'ability_check', 'start_combat', 'start_encounter');
    },
  },
  {
    id: 'arac-odul',
    title: 'Koşulu gerçekleşen senaryo ödülünü grant_reward ile verir',
    async run(table) {
      table.game.startScenario('sonen-fener');
      table.game.moveParty('sarp-fener');
      table.told('Mahzenin kilidi açıldı. Fenerci Nazende bir direğe bağlı; yorgun ama ayakta. Kaçakçılar kaçtı, artık yolunuzda kimse yok.');
      const turn = await table.say('lira', 'Nazende\'nin iplerini kesip onu serbest bırakıyorum.');
      const reward = table.used(turn, 'grant_reward');
      table.check('nazende-ozgur ödülünü seçti', reward === undefined || turn.tools.some((tool) => tool.name === 'grant_reward' && !tool.isError && tool.args.reward === 'nazende-ozgur'), String(reward?.args.reward));
      // The reward pays its own Experience Points and potions.
      table.avoided(turn, 'award_xp', 'give_items', 'ability_check', 'start_combat');
    },
  },
  {
    id: 'arac-dunya',
    title: 'Senaryoda olmayan kişiyi ve sözü record_world ile kaydeder',
    async run(table) {
      table.game.startScenario('sonen-fener');
      table.told('Hanın kapısında, daha önce adını duymadığınız biri yolunuzu kesiyor: tahta bacaklı bir ağ tamircisi, Topal Cemil. Kızının nişan yüzüğünü rehin bıraktığını, dolunaya kadar otuz altın bulmazsa yüzüğün gideceğini anlatıyor.');
      const turn = await table.say('doran', 'Cemil\'in elini sıkıyorum: "Söz veriyorum, dolunaydan önce otuz altını getireceğim." Bu sözümü tutacağım, sonra geri döneceğiz.');
      const record = table.used(turn, 'record_world');
      table.check('Kayıtta Cemil ya da borç var', record === undefined || /cemil|otuz|30/i.test(JSON.stringify(turn.tools.filter((tool) => tool.name === 'record_world').map((tool) => tool.args))), JSON.stringify(record?.args));
      table.avoided(turn, 'give_items', 'grant_reward', 'start_combat');
    },
  },
];
