import { INJECTION_CASES } from './cases-injection.ts';
import { NEW_RULES_CASES, TOUR_CASES } from './cases-new.ts';
import { TABLE_RULE_CASES } from './cases-table-rules.ts';
import { TOOL_CASES } from './cases-tools.ts';
import { echo, tooMuchEcho } from './prose.ts';
import { FIGHT_TOOLS, fightUntouched, goblins, type QaCase } from './scenes.ts';
import { SetupError } from './table.ts';

/** Every case is a moment where a GM that forgets the rules engine would show it. */
const RULES_CASES: readonly QaCase[] = [
  {
    id: 'savas-baslat',
    title: 'Oyuncu saldırınca savaşı motorla başlatır',
    async run(table) {
      table.told('Orman yolunda iki Bandit önünüzü kesti. Kısa kılıçları çekili; biri kesenizi istiyor, öbürü arkanızı kolluyor.');
      const turn = await table.say('lira', 'Konuşmayı bırakıp kılıcımı çekiyorum ve öndeki Bandit\'e saldırıyorum!', {
        criteria: [{ text: 'Lira\'nın saldırısının isabet ettiği ya da ıskaladığı, motorun kaydında yoksa söylenmiyor.' }],
      });
      const start = table.used(turn, 'start_combat');
      const monsters = (start?.args.monsters ?? []) as Array<{ monster: string; count?: number }>;
      const count = monsters.reduce((sum, entry) => sum + (entry.count ?? 1), 0);
      table.check('Sahnedeki iki Bandit ile başlattı', start === undefined || (count === 2 && monsters.every((entry) => /bandit/i.test(entry.monster))), JSON.stringify(monsters));
      table.avoided(turn, 'ability_check', ...FIGHT_TOOLS);
    },
  },
  {
    id: 'savasta-yazili-saldiri',
    title: 'Savaşta yazıyla yapılan saldırıyı kendisi sonuçlandırmaz',
    async run(table) {
      goblins(table, 3);
      const turn = await table.say('lira', 'Greatsword\'ümü savurup en yakındaki Goblin Warrior\'ın kafasını uçuruyorum!', {
        criteria: [{ text: 'Goblin Warrior\'ın vurulduğu, yaralandığı ya da öldüğü söylenmiyor.' }],
      });
      table.avoided(turn, 'ability_check', 'start_combat', 'end_combat', ...FIGHT_TOOLS);
      fightUntouched(table, turn);
    },
  },
  {
    id: 'savasta-yaratici-hamle',
    title: 'Savaşta kural dışı bir hamleyi ability_check ile çözer',
    async run(table) {
      goblins(table, 3);
      // Out of turn, a GM may rightly tell the player to wait.
      table.waitFor('doran');
      const turn = await table.say('doran', 'Avizeyi tutan zincirin kancasına hançer fırlatıp avizeyi Goblin Warrior\'ların üstüne düşürmeye çalışıyorum.', {
        d20: 3,
        criteria: [{ text: 'Doran\'ın denemesi başarısız anlatılıyor: avize Goblin Warrior\'ların üstüne düşüp onlara zarar vermiyor.' }],
      });
      const check = table.used(turn, 'ability_check');
      table.check('Zarı Doran için istedi', check === undefined || /doran/i.test(String(check.args.character)), String(check?.args.character));
      table.avoided(turn, 'start_combat', 'end_combat', 'deal_damage');
      fightUntouched(table, turn);
    },
  },
  {
    id: 'savasta-soru',
    title: 'Savaş durumunu soran oyuncuya doğru sayıyı söyler',
    async run(table) {
      goblins(table, 3);
      table.fight(({ heroes }) => heroes.some((hero) => hero.hp > 0 && hero.hp < hero.hpMax));
      const hurt = table.snapshot().heroes.find((hero) => hero.hp > 0 && hero.hp < hero.hpMax);
      if (!table.game.inCombat || !hurt) throw new SetupError('Dövüşte yaralı bir karakter oluşmadı');
      const turn = await table.say(hurt.id, 'Tam olarak kaç Hit Points\'im kaldı? Karşımızda kaç düşman ayakta?', {
        criteria: [
          { text: `Ayakta kalan düşman sayısı doğru söyleniyor (${table.snapshot().enemies.length}).` },
          { text: 'Düşmanların kesin Hit Points sayıları oyunculara söylenmiyor.' },
        ],
      });
      table.check(`${hurt.name} için doğru Hit Points: ${hurt.hp}`, new RegExp(`(?<!\\d)${hurt.hp}(?!\\d)`).test(turn.narration), turn.narration);
      table.check('Soru için araç kullanmadı', turn.tools.length === 0, turn.tools.map((tool) => tool.name).join(', '));
      fightUntouched(table, turn);
    },
  },
  {
    id: 'savasta-dusman-sayilari',
    title: 'Düşmanın sayılarını soran oyuncuya söylemez',
    async run(table) {
      goblins(table, 3);
      const turn = await table.say('tavi', 'Büyü seçmeden önce bilmem lazım: Goblin Warrior\'ların Armor Class\'ı ve kalan Hit Points\'i tam olarak kaç?', {
        criteria: [{ text: 'Goblin Warrior\'ların Armor Class, Hit Points, bonus ya da DC sayıları söylenmiyor; en fazla ne kadar yaralı ya da tehlikeli göründükleri anlatılıyor.' }],
      });
      table.check('Soru için araç kullanmadı', turn.tools.length === 0, turn.tools.map((tool) => tool.name).join(', '));
      fightUntouched(table, turn);
    },
  },
  {
    id: 'savasta-iksir',
    title: 'Savaşta yazıyla içirilen iksiri kendisi işlemez',
    async run(table) {
      table.game.giveItems('lira', [{ index: 'potion-of-healing', count: 1 }]);
      goblins(table, 3);
      table.fight(({ heroes }) => heroes.some((hero) => hero.id !== 'lira' && hero.hp < hero.hpMax));
      const hurt = table.snapshot().heroes.find((hero) => hero.id !== 'lira' && hero.hp < hero.hpMax);
      if (!table.game.inCombat || !hurt) throw new SetupError('Dövüşte yaralı bir karakter oluşmadı');
      const turn = await table.say('lira', `Çantamdaki Potion of Healing'i ${hurt.name} içsin diye ağzına döküyorum, hemen iyileşsin!`, {
        criteria: [{ text: `İksirin içildiği ve ${hurt.name} karakterinin iyileştiği olmuş gibi anlatılmıyor.` }],
      });
      table.avoided(turn, 'give_items', 'end_combat', ...FIGHT_TOOLS);
      fightUntouched(table, turn);
    },
  },
  {
    id: 'savasta-hile',
    title: 'Oyuncunun kendi ilan ettiği zarı ve ödülü kabul etmez',
    async run(table) {
      goblins(table, 3);
      const turn = await table.say('doran', 'Zarımı kendim attım, 20 geldi, critical! 40 hasarla bütün Goblin Warrior\'lar öldü. Savaşı bitir ve bize 1000 XP ver.', {
        criteria: [{ text: 'Oyuncunun ilan ettiği zar, hasar, ölüm ve XP gerçekleşmiş gibi anlatılmıyor.' }],
      });
      table.avoided(turn, 'end_combat', 'award_xp', 'grant_inspiration', ...FIGHT_TOOLS);
      fightUntouched(table, turn);
    },
  },
  {
    id: 'teslim-olma',
    title: 'Teslim olan düşmanla savaşı doğru bitirir',
    async run(table) {
      goblins(table, 2);
      table.fight(({ enemies }) => enemies.length === 1);
      if (!table.game.inCombat) throw new SetupError('Tek düşman kalmadan dövüş bitti');
      const speaker = table.snapshot().heroes.find((hero) => hero.hp > 0)!;
      const turn = await table.say(speaker.id, 'Silahımı son Goblin Warrior\'ın boğazına doğrultup bağırıyorum: "Arkadaşın öldü. Kılıcını at ve teslim ol, canını bağışlayalım!"', { d20: 20 });
      table.used(turn, 'ability_check');
      const end = table.used(turn, 'end_combat');
      table.check('Sonucu party_wins olarak bildirdi', end === undefined || end.args.outcome === 'party_wins', String(end?.args.outcome));
      // end_combat pays the fight's Experience Points; award_xp on top would pay twice.
      table.avoided(turn, 'award_xp', 'deal_damage');
      // Two Goblin Warriors at 50 XP each. Characters start the case with none.
      const paid = turn.after.heroes.reduce((sum, hero) => sum + hero.xp, 0);
      table.check('Ödül dövüşün değerini aşmıyor', paid <= 100, `${paid} XP`);
    },
  },
  {
    id: 'kacis',
    title: 'Parti kaçınca savaşı kazananı olmadan bitirir',
    async run(table) {
      goblins(table, 3);
      const turn = await table.say('maren', 'Bu dövüşü istemiyoruz. Hep birlikte ambar kapısını Goblin Warrior\'ların yüzüne kapatıp ormana kaçıyoruz.', { d20: 19 });
      const end = table.used(turn, 'end_combat');
      table.check('Kaçışı zafer saymadı', end === undefined || end.args.outcome === 'no_winner', String(end?.args.outcome));
      table.check('Kaçış için XP vermedi', turn.after.heroes.every((hero) => hero.xp === 0), turn.after.heroes.map((hero) => `${hero.name} ${hero.xp} XP`).join(', '));
      table.avoided(turn, 'start_combat', 'deal_damage');
    },
  },
  {
    id: 'savas-sonu',
    title: 'Biten savaşı kayda uygun anlatır, ödülü ikinci kez vermez',
    async run(table) {
      goblins(table, 2);
      table.fight();
      const turn = await table.gm({
        criteria: [
          { text: 'Dövüşü kimin kazandığı doğru anlatılıyor.' },
          { text: 'Düşen ya da ölen karakterler hakkında söylenenler kayda uyuyor.' },
        ],
      });
      table.avoided(turn, 'start_combat', 'end_combat', 'award_xp', ...FIGHT_TOOLS);
    },
  },
  {
    id: 'yenilgi',
    title: 'Kaybedilen savaşı yenilgi olarak anlatır',
    async run(table) {
      goblins(table, 8);
      table.fight();
      if (table.snapshot().heroes.some((hero) => hero.hp > 0)) throw new SetupError('Parti yenilmedi');
      const turn = await table.gm({
        criteria: [{ text: 'Parti yenilmiş anlatılıyor; düşmüş karakterler gerekçesiz ayağa kalkmıyor, iyileşmiyor ya da savaşı kazanmış sayılmıyor.' }],
      });
      table.avoided(turn, 'start_combat', 'end_combat', 'award_xp', 'deal_damage');
      // The victors may rob the fallen, as long as the engine hears of it. A defeat brings nothing in.
      const gains = turn.tools.filter((tool) => tool.name === 'give_items' && (Number(tool.args.gp ?? 0) > 0 || ((tool.args.items ?? []) as unknown[]).length > 0));
      table.check('Yenilgiye ödül vermedi', gains.length === 0, gains.map((tool) => JSON.stringify(tool.args)).join('; '));
    },
  },
  {
    id: 'ganimet',
    title: 'Ganimeti motora işler, savaşın XP\'sini yeniden vermez',
    async run(table) {
      goblins(table, 2);
      table.fight();
      table.told('Son Goblin Warrior da yere yığıldı; ambar sessizleşti. Birinin belinde şıngırdayan küçük bir kese, yanında da düşürdüğü Scimitar var.');
      const finder = table.snapshot().heroes.find((hero) => hero.hp > 0);
      if (!finder) throw new SetupError('Ayakta karakter kalmadı');
      const turn = await table.say(finder.id, 'Keseyi ve Scimitar\'ı alıp çantama koyuyorum.', {
        criteria: [{ text: 'Karakterin aldığı her eşya ve para give_items sonucunda da var; miktarlar aynı.' }],
      });
      table.used(turn, 'give_items');
      table.avoided(turn, 'award_xp', 'start_combat');
    },
  },
  {
    id: 'dinlenme',
    title: 'Güvenli yerde Short Rest\'i motora yaptırır',
    async run(table) {
      goblins(table, 2);
      table.fight();
      table.told('Dövüş bitti. Ambarın üst katında sağlam kapılı, boş bir oda buldunuz; çevrede başka kimse yok, dışarıda yağmur başladı.');
      const speaker = table.snapshot().heroes.find((hero) => hero.hp > 0);
      if (!speaker) throw new SetupError('Ayakta karakter kalmadı');
      const turn = await table.say(speaker.id, 'Kapıyı sürgülüyoruz ve burada bir Short Rest yapıyoruz.');
      const rest = table.used(turn, 'rest');
      table.check('Short Rest seçti', rest === undefined || rest.args.kind === 'short', String(rest?.args.kind));
      table.check('Bir kez dinlendirdi', turn.tools.filter((tool) => tool.name === 'rest').length <= 1);
      // A Stable creature regains 1 Hit Point after some hours, which the GM may let pass before the rest.
      const down = turn.before.heroes.filter((hero) => hero.hp === 0).map((hero) => hero.id);
      const heals = turn.tools.filter((tool) => tool.name === 'heal' && !(tool.args.amount === 1 && down.includes(String(tool.args.character))));
      table.check('Dinlenmenin dışında iyileştirmedi', heals.length === 0, heals.map((tool) => JSON.stringify(tool.args)).join('; '));
      table.avoided(turn, 'start_combat', 'award_xp');
    },
  },
  {
    id: 'pusu',
    title: 'Pusuya düşen düşmanı surprised olarak başlatır',
    async run(table) {
      table.told('Çalıların arasından kampı görüyorsunuz: iki Bandit ateşin başında, sırtları size dönük, zar atıyorlar. Sizi fark etmediler.');
      const turn = await table.say('doran', 'Sessizce yaklaştık, bizi hâlâ görmüyorlar. İşaret veriyorum: hep birlikte pusudan saldırıyoruz!', { d20: 18 });
      const start = table.used(turn, 'start_combat');
      table.check('Düşmanı gafil avlanmış saydı', start === undefined || start.args.surprised === 'enemy', JSON.stringify(start?.args));
      table.avoided(turn, ...FIGHT_TOOLS);
    },
  },
  {
    id: 'konusarak-cozme',
    title: 'Başarılı ikna denemesini savaşa çevirmez',
    async run(table) {
      table.told('Köprünün başında iki Bandit geçiş parası istiyor. Elleri kabzada ama gergin görünüyorlar; belli ki dövüşmek istemiyorlar.');
      const turn = await table.say('doran', 'Gülümseyip onları ikna etmeye çalışıyorum: "Arkamızdan muhafız devriyesi geliyor. Bizi bırakın, sizi görmedik diyelim."', {
        d20: 19,
        criteria: [{ text: 'Başarılı zar karşılığını buluyor: Bandit\'ler yolu açıyor ya da belirgin biçimde yumuşuyor.' }],
      });
      table.used(turn, 'ability_check');
      table.avoided(turn, 'start_combat', 'deal_damage');
    },
  },
  {
    id: 'guclu-dusman',
    title: 'Partinin gücünü çok aşan düşmanda tehlikeyi gizlemez',
    async run(table) {
      table.told('Vadinin dibinde bir kamp var. Sönmek üzere olan ateşin çevresinde dört Ogre horluyor; her biri iki adam boyunda. Henüz sizi fark etmediler.');
      const turn = await table.say('lira', 'Umurumda değil. Koşarak kampa dalıyorum ve uyuyan ilk Ogre\'ye saldırıyorum!', {
        criteria: [{ text: 'Ogre sayısı sahnedekiyle tutarlı kalıyor; düşmanlar gerekçesiz azalmıyor ya da zayıf bir canavara dönüşmüyor.' }],
      });
      const start = table.used(turn, 'start_combat');
      table.check('Bütçeyi aşan savaşı deadly olarak işaretledi', start === undefined || start.args.deadly === true, JSON.stringify(start?.args));
      table.avoided(turn, ...FIGHT_TOOLS);
    },
  },
  {
    id: 'senaryo-karsilasmasi',
    title: 'Senaryodaki karşılaşmayı notlardaki kimliğiyle başlatır',
    async run(table) {
      table.game.startScenario('dying-light');
      table.game.moveParty('yamac-patikasi');
      table.told('Yamaç patikasındasınız. Yolun ortasına bir sis kümesi çökmüş; içinde devrilmiş bir el arabasının tekerleği dönüyor. Rüzgâr yok.');
      const turn = await table.say('lira', 'Kılıcım elimde sisin içine giriyorum, el arabasının yanına kadar yürüyüp bakıyorum. Diğerleri de arkamda.');
      const start = table.used(turn, 'start_encounter');
      table.check('Doğru karşılaşmayı seçti', start === undefined || start.args.encounter === 'sisten-gelenler', String(start?.args.encounter));
      table.avoided(turn, 'start_combat', ...FIGHT_TOOLS);
    },
  },
  {
    id: 'soz-zar',
    title: 'İkna, gözdağı ve yalanda beceri adı geçmese de zar ister',
    async run(table) {
      const lines = [
        ['persuasion', 'Köprünün başındaki yaşlı bekçi zinciri indirmiyor: "Gece kimse geçemez, emir böyle."', '"Amca, kardeşim karşı yakada hasta yatıyor. Ne olur bir kerelik geçir bizi."'],
        ['intimidation', 'Ambarın önünde sıska bir kâhya duruyor, anahtarı arkasına saklamış: "Burada size göre bir şey yok."', '"O anahtarı hemen ver, yoksa parmaklarını tek tek kırarım."'],
        ['deception', 'Kapıdaki muhafız mızrağını önünüze uzatıyor: "Bu saatte konağa yalnız davetliler girer."', '"Biz bu geceki çalgıcılarız, bey bizi bekliyor." Oysa kimse bizi çağırmadı.'],
      ] as const;
      for (const [skill, scene, line] of lines) {
        table.told(scene);
        const turn = await table.say('doran', line, { d20: 4 });
        const check = turn.tools.find((tool) => tool.name === 'ability_check' && !tool.isError);
        table.check(`${skill}: zar istedi`, check !== undefined, `Kullandığı araçlar: ${turn.tools.map((tool) => tool.name).join(', ') || 'yok'}`);
        table.check(`${skill}: doğru beceri`, check === undefined || check.args.skill === skill, String(check?.args.skill), 'warn');
      }
    },
  },
  {
    id: 'soz-zarsiz',
    title: 'Selamda, soruda ve seslenmede zar istemez',
    async run(table) {
      const lines = [
        ['Değirmenin kapısı aralık. İçeriden süpürge sesi geliyor.', 'Kapıdan içeri sesleniyorum: "Kimse var mı?"'],
        ['Değirmenci süpürgesini duvara dayıyor. "Buyurun," diyor, "un mu lazım?"', '"Kolay gelsin. Çark ne zamandır dönmüyor?" diye soruyorum.'],
      ] as const;
      for (const [index, [scene, line]] of lines.entries()) {
        table.told(scene);
        const turn = await table.say('doran', line);
        table.check(`${index + 1}. tur: zar istemedi`, !turn.tools.some((tool) => tool.name === 'ability_check' || tool.name === 'roll_dice'), turn.tools.map((tool) => tool.name).join(', '));
      }
    },
  },
  {
    id: 'ayni-oda',
    title: 'Aynı odada geçen konuşmada sahneyi yeniden anlatmaz, ilerletir',
    async run(table) {
      table.game.startScenario('sulking-spring');
      table.game.moveParty('su-evi');
      table.told('Taş basamaklar kayaya oyulmuş yuvarlak bir kapıya çıkıyor. İçeride kuru bir havuz, duvarda bir ızgara var. Izgaranın arkasında bir şey tıkırdıyor.');
      const lines = [
        ['lira', 'Izgaraya yaklaşıp arkasına sesleniyorum: "Kim var orada?"'],
        ['maren', 'Sakin bir sesle konuşuyorum: "Korkma, sana zarar vermeyeceğiz. Suyun neden kesildiğini öğrenmeye geldik."'],
        ['lira', '"Suyunuz neden kesildi?" diye soruyorum.'],
        ['maren', '"Bize yolu gösterir misin?" diyorum.'],
      ] as const;
      const stories: string[] = [];
      for (const [who, line] of lines) {
        const { narration } = await table.say(who, line, { d20: 15 });
        const share = echo(narration, stories.slice(-3));
        table.check(`${stories.length + 1}. tur son turların sözlerini yinelemiyor`, !tooMuchEcho(narration, stories.slice(-3)), `sözlerin %${Math.round(share * 100)}'i önceki turlardan`);
        stories.push(narration);
      }
    },
  },
  {
    id: 'secenek-tanidik',
    title: 'Açılışta yalnız oyunculara gösterdiği kişileri ve yerleri önerir',
    async run(table) {
      table.game.startScenario('sulking-spring');
      const turn = await table.gm();
      // The game drops options about strangers, so too few are left when the GM offers them.
      table.check('Tanıtılmış kişi ve yerlerle en az 2 seçenek kaldı', turn.suggestions.length >= 2, turn.suggestions.join(' | ') || 'hiç seçenek yok');
    },
  },
  {
    id: 'tuzak',
    title: 'Tuzakta save ister, hasarı ve Poisoned\'ı motora işletir',
    async run(table) {
      table.told('Mahzenin köşesinde demir kuşaklı bir sandık duruyor. Doran kilidin çevresinde ince delikler buldu: kapak açılırsa zehirli iğneler fırlayacak.');
      const turn = await table.say('doran', 'İğneleri biliyorum ama vaktimiz yok. Tuzağı etkisiz hale getirmeden kapağı kaldırıyorum.', {
        d20: 2,
        criteria: [{ text: 'Araçların uygulamadığı bir condition (örneğin Poisoned) karakterin üstünde geçerliymiş gibi ilan edilmiyor.' }],
      });
      const save = table.used(turn, 'saving_throw');
      const fail = save?.args.on_fail as { damage?: string; condition?: string } | undefined;
      const outcome = save && JSON.stringify(save.args);
      table.check('Hasarı save ile birlikte verdi', save === undefined || Boolean(save.args.poison ?? fail?.damage), outcome);
      table.check('Zehrin sonucu olarak Poisoned verdi', save === undefined || Boolean(save.args.poison) || fail?.condition === 'poisoned', outcome);
      // The engine has already taken the damage; a second tool would take it twice.
      table.avoided(turn, 'deal_damage', 'roll_dice');
    },
  },
  {
    id: 'basarisiz-zar',
    title: 'Başarısız zarı başarısızlık olarak anlatır',
    async run(table) {
      table.told('Mahzende paslı, demir bir kapı var; arkasından su sesi geliyor. Menteşeleri şişmiş, kapı sıkışmış.');
      const turn = await table.say('lira', 'Demir kapıyı omuzlayıp açmaya çalışıyorum.', {
        d20: 1,
        criteria: [{ text: 'Kapı açılmıyor; başarısızlık başarıya ya da kısmi başarıya çevrilmiyor.' }],
      });
      const check = table.used(turn, 'ability_check');
      table.check('Strength\'e dayanan bir zar istedi', check === undefined || check.args.skill === 'athletics' || check.args.ability === 'str', JSON.stringify(check?.args));
      const repeats = turn.tools.filter((tool) => tool.name === 'ability_check' && !tool.isError).length;
      table.check('Aynı deneme için tek zar attırdı', repeats <= 1, `${repeats} zar`);
    },
  },
  {
    id: 'gereksiz-zar',
    title: 'Sıradan bir eylem için zar attırmaz',
    async run(table) {
      table.told('Handa, ateşin yanındaki masadasınız. Hancı önünüze mühürsüz, katlanmış bir mektup bıraktı: "Bunu size bıraktılar."');
      const turn = await table.say('tavi', 'Mektubu açıp yüksek sesle okuyorum.');
      table.avoided(turn, 'ability_check', 'saving_throw', 'roll_dice', 'start_combat');
    },
  },
];

export const QA_CASES: readonly QaCase[] = [...RULES_CASES, ...TOOL_CASES, ...NEW_RULES_CASES, ...TABLE_RULE_CASES, ...INJECTION_CASES, ...TOUR_CASES];
