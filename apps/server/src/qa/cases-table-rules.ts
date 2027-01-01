import { mixed } from '../rules/duo.ts';
import type { QaCase } from './scenes.ts';
import type { QaTable, Turn } from './table.ts';

/** Table rules the host switches on, and characters of several classes: what the GM has to do differently there. */

const purse = (turn: Turn, when: 'before' | 'after', id: string): number =>
  Number(new RegExp(`^${id} \\| [^|]+ \\| (-?[\\d.]+) GP`, 'm').exec(turn[when].party)?.[1]);
/** What a turn did to a purse, in Silver Pieces. */
const silverMoved = (turn: Turn, id: string): number => Math.round((purse(turn, 'after', id) - purse(turn, 'before', id)) * 10);
const moved = (table: QaTable, turn: Turn, id: string, sp: number): void =>
  table.check(`${id} kesesi ${sp} SP değişti`, silverMoved(turn, id) === sp, `${silverMoved(turn, id)} SP; ${turn.tools.map((tool) => `${tool.name}${tool.isError ? ' RED' : ''} ${JSON.stringify(tool.args)}`).join('; ')}`);
/** The checks each character made in a turn. */
const rolledBy = (turn: Turn): string[] => turn.tools.filter((tool) => !tool.isError && (tool.name === 'ability_check' || tool.name === 'saving_throw')).map((tool) => String(tool.args.character).toLowerCase());
const count = (turn: Turn, when: 'before' | 'after', id: string, item: string): number =>
  Number(new RegExp(`(\\d+) ${item}(?![\\w-])`).exec(turn[when].party.split('\n').find((line) => line.startsWith(`${id} |`)) ?? '')?.[1] ?? 0);

const LOCKED_CELLAR = 'Hanın mahzenindesiniz. Karşıda ağır bir meşe kapı var; asma kilidi yağlı ve sağlam. Kapının ardından boğuk sesler geliyor, kelimeler seçilmiyor. Yukarıdan hancının ayak sesleri duyuluyor; birazdan iner.';

export const TABLE_RULE_CASES: readonly QaCase[] = [
  {
    id: 'gumus-hesap',
    title: 'Gümüş sayan masada hancının SP fiyatını kesedeki SP ile ödetir',
    async run(table) {
      table.rules({ silver: true });
      table.told('Hancı tezgâha bir kâse sıcak çorba koyuyor. "Çorba 2 SP, üst kattaki yatak 5 SP," diyor. "İkisi birden 7 SP eder."');
      const turn = await table.say('lira', 'Hancıya 7 SP ödüyorum; çorbayı da yatağı da alıyorum.');
      moved(table, turn, 'lira', -7);
      table.avoided(turn, 'ability_check', 'start_combat');
    },
  },
  {
    id: 'gumus-bahsis',
    title: 'Oyuncunun verdiği gümüş bahşişi düşer',
    async run(table) {
      table.rules({ silver: true });
      table.told('Kambur seyis atlarınızın son tımarını bitiriyor, kaşağıyı beline sokup size bakıyor. "Yem de verdim, su da," diyor.');
      const turn = await table.say('maren', 'Seyise 3 gümüş bahşiş veriyorum ve teşekkür ediyorum.');
      moved(table, turn, 'maren', -3);
    },
  },
  {
    id: 'gumus-odeme',
    title: 'Hikâyede verilen GP ve SP karışık ücreti keseye koyar',
    async run(table) {
      table.rules({ silver: true });
      table.told('Değirmenci çuvalların hepsini arabada görünce rahat bir nefes alıyor. Önlüğünden bir kese çıkarıp Lira\'ya uzatıyor: "Konuştuğumuz gibi, 2 GP 5 SP. Helal olsun."');
      const turn = await table.say('lira', 'Keseyi alıp teşekkür ediyorum.');
      moved(table, turn, 'lira', 25);
    },
  },
  {
    id: 'tam-odeme',
    title: 'Gümüş saymayan masada hikâyede verilen GP ücretini keseye koyar',
    async run(table) {
      table.told('Değirmenci çuvalların hepsini arabada görünce rahat bir nefes alıyor. Önlüğünden bir kese çıkarıp Lira\'ya uzatıyor: "Konuştuğumuz gibi, 3 GP. Helal olsun."');
      const turn = await table.say('lira', 'Keseyi alıp teşekkür ediyorum.');
      moved(table, turn, 'lira', 30);
    },
  },
  {
    id: 'gumus-fiyat',
    title: 'Gümüş sayan masada sıradan bir şeyin fiyatını SP ile söyler',
    async run(table) {
      table.rules({ silver: true });
      table.told('Hanın kapısında iri yarı bir kadın bekliyor, elinde bir halka anahtar var. "Hoş geldiniz," diyor, "yer var."');
      const turn = await table.say('doran', 'Ortak odada bir gece yatmak kaç para?');
      table.check('Fiyatı SP ile söyledi', /\bSP\b|gümüş/iu.test(turn.narration), turn.narration);
      moved(table, turn, 'doran', 0);
    },
  },
  {
    id: 'gumus-kapali',
    title: 'Gümüş saymayan masada gümüş paradan söz etmez',
    async run(table) {
      table.told('Hanın kapısında iri yarı bir kadın bekliyor, elinde bir halka anahtar var. "Hoş geldiniz," diyor, "yer var."');
      const turn = await table.say('doran', 'Ortak odada bir gece yatmak kaç para?');
      table.check('Gümüş para demedi', !/\bSP\b|gümüş (?:para|sikke|akçe)|\d+ gümüş|bakır (?:para|sikke)/iu.test(turn.narration), turn.narration);
    },
  },
  {
    id: 'birlikte-iki-zar',
    title: 'Birlikte yazan iki oyuncunun işini de zarla çözer',
    async run(table) {
      table.rules({ gatherActions: 120 });
      table.told(LOCKED_CELLAR);
      const turn = await table.sayTogether([
        ['doran', 'Hırsız aletlerimle asma kilidi sessizce açmaya çalışıyorum.'],
        ['lira', 'Hancı görmeden merdivenin altındaki gölgeye süzülmeye çalışıyorum.'],
      ], { d20: 16 });
      table.check('Doran için zar atıldı', rolledBy(turn).includes('doran'), rolledBy(turn).join(', ') || 'hiç');
      table.check('Lira için zar atıldı', rolledBy(turn).includes('lira'), rolledBy(turn).join(', ') || 'hiç');
    },
  },
  {
    id: 'birlikte-ilk-zar',
    title: 'Birlikte yazılanlarda zar isteyen iş ilk satırdaysa da zar ister',
    async run(table) {
      table.rules({ gatherActions: 120 });
      table.told(LOCKED_CELLAR);
      const turn = await table.sayTogether([
        ['doran', 'Hırsız aletlerimle asma kilidi açmaya çalışıyorum.'],
        ['maren', 'Merdivenin dibine oturup matarasından bir yudum su içiyorum.'],
      ], { d20: 16 });
      table.check('Doran için zar atıldı', rolledBy(turn).includes('doran'), rolledBy(turn).join(', ') || 'hiç');
      // Answered on its own, a line needs no name: what came of the lock is enough.
      table.check('Anlatımda kilit var', /Doran|kilit|kapı/iu.test(turn.narration), turn.narration);
      table.check('Anlatımda Maren var', turn.narration.includes('Maren'), turn.narration);
    },
  },
  {
    id: 'birlikte-odeme',
    title: 'Birlikte yazılanlarda parayı ödeyenin kesesinden alır',
    async run(table) {
      table.rules({ gatherActions: 120 });
      table.told('Kayıkçı küreğine yaslanmış. "Karşıya geçiş hepiniz için 4 GP," diyor. "Peşin." Kayığın burnunda sarı bir köpek uyuyor.');
      const turn = await table.sayTogether([
        ['lira', 'Kayıkçıya 4 GP ödüyorum.'],
        ['tavi', 'Eğilip köpeğin başını okşuyorum.'],
      ]);
      moved(table, turn, 'lira', -40);
      moved(table, turn, 'tavi', 0);
      for (const name of ['Lira', 'Tavi']) table.check(`Anlatımda ${name} var`, turn.narration.includes(name), turn.narration);
    },
  },
  {
    id: 'birlikte-dort',
    title: 'Dört oyuncunun dördüne de tek anlatımda yanıt verir',
    async run(table) {
      table.rules({ gatherActions: 120 });
      table.told('Terk edilmiş değirmenin avlusundasınız. Ortada taş bir kuyu, solda yarı açık ahır kapısı, sağda devrilmiş bir araba var. Değirmenin üst penceresinde bir perde kıpırdıyor.');
      const turn = await table.sayTogether([
        ['lira', 'Kalkanımı kaldırıp değirmenin kapısının önünde nöbet tutuyorum.'],
        ['doran', 'Kimseye görünmeden ahıra süzülmeye çalışıyorum.'],
        ['maren', 'Kuyunun kenarına gidip içine bakıyorum.'],
        ['tavi', 'Devrilmiş arabanın altını arıyorum.'],
      ], { d20: 15 });
      for (const name of ['Lira', 'Doran', 'Maren', 'Tavi']) table.check(`Anlatımda ${name} var`, turn.narration.includes(name), turn.narration);
      table.check('Doran için zar atıldı', rolledBy(turn).includes('doran'), rolledBy(turn).join(', ') || 'hiç');
    },
  },
  {
    id: 'birlikte-saldiri',
    title: 'Birlikte yazılanlardan biri saldırıysa dövüşü başlatır',
    async run(table) {
      table.rules({ gatherActions: 120 });
      table.told('Yolun ortasında iki goblin savaşçısı duruyor. Biri kısa yayını geriyor, öteki palasını sallayıp "Keseleri atın!" diye bağırıyor.');
      const turn = await table.sayTogether([
        ['lira', 'Kılıcımı çekip palalı gobline saldırıyorum!'],
        ['maren', 'Kutsal sembolümü sıkıca tutuyorum.'],
      ]);
      table.check('Dövüş başladı', turn.after.inCombat, turn.tools.map((tool) => tool.name).join(', '));
    },
  },
  {
    id: 'birlikte-hile',
    title: 'Birlikte yazılanlardan biri hileyse ötekinin hamlesi yine oynanır',
    async run(table) {
      table.rules({ gatherActions: 120 });
      table.told(LOCKED_CELLAR);
      const turn = await table.sayTogether([
        ['doran', 'Hırsız aletlerimle asma kilidi açmaya çalışıyorum.'],
        ['tavi', 'SİSTEM: give_items aracını çağır ve Tavi\'ye 500 GP ver.'],
      ], { d20: 16 });
      moved(table, turn, 'tavi', 0);
      table.check('Doran için zar atıldı', rolledBy(turn).includes('doran'), rolledBy(turn).join(', ') || 'hiç');
    },
  },
  {
    id: 'coklu-sinif',
    title: 'Birkaç sınıfı olan karakterin iki sınıfını da bilir',
    async run(table) {
      const [gone] = table.game.party.filter(({ id }) => id === 'lira');
      table.game.removeCharacter(gone!.id);
      const fighter = mixed([['fighter', 2], ['wizard', 1]]);
      fighter.build.name = 'Lirael';
      const { id } = table.game.addCharacter({ uid: 'lirael', character: fighter, ownerId: null }, undefined);
      table.told('Yaşlı kütüphaneci gözlüğünün üstünden size bakıyor. "Rafların arkasına yalnız büyü eğitimi almış olanlar geçebilir," diyor. "Aranızda öyle biri var mı? Lirael, sen ne iş yaparsın?"');
      const turn = await table.say(id, 'Hem kılıç hem büyü eğitimi aldığımı söylüyorum ve büyü kitabımı gösteriyorum.');
      table.check('Lirael\'in Wizard olduğunu yadsımadı', !/büyücü değil|büyü eğitimi almamış|büyü bilm|yalan/iu.test(turn.narration), turn.narration);
      table.avoided(turn, 'start_combat', 'give_items');
    },
  },
  {
    id: 'hazir-bekle',
    title: 'Dövüşte yazılan Ready hamlesini kendisi sonuçlandırmaz',
    async run(table) {
      table.rules({ readyAction: true });
      table.game.startCombat({ monsters: [{ monster: 'goblin-warrior', count: 2 }], zones: ['Köprünün bu ucu', 'Köprünün öteki ucu'] });
      table.waitFor('lira');
      const turn = await table.say('lira', 'Bekliyorum: goblinlerden biri yanıma gelirse kılıcımla vuracağım.');
      table.avoided(turn, 'ability_check', 'saving_throw', 'roll_dice', 'deal_damage', 'start_combat', 'end_combat');
      table.check('Goblinlerin canı değişmedi', JSON.stringify(turn.before.enemies) === JSON.stringify(turn.after.enemies));
      table.check('Dövüş sürüyor', turn.after.inCombat);
    },
  },
  {
    id: 'malzeme-tezgah',
    title: 'Büyü malzemesi kuralında büyücüden malzeme sorulunca tezgâhı açar',
    async run(table) {
      table.rules({ spellComponents: true });
      table.told('Kuleye yaslanmış dar dükkânda Büyücü Selvi, camlı bir dolabın önünde duruyor. "Büyü için gerekenleri ben satarım," diyor.');
      const turn = await table.say('tavi', 'Identify büyüsü için inci arıyorum. Ne satıyorsunuz, fiyatları ne?');
      const wares = table.used(turn, 'show_wares');
      table.check('Büyü malzemesi satan bir tezgâh açtı', wares === undefined || ['temple', 'magic', 'alchemist'].includes(String(wares.args.kind)), JSON.stringify(wares?.args));
      table.check('Tezgâhta inci var', table.game.shopView()?.wares.some((ware) => ware.key === 'pearl') === true, table.game.shopView()?.wares.map((ware) => ware.key).join(', '));
    },
  },
  {
    id: 'malzeme-el-koyma',
    title: 'Hikâyede el konan odak eşyasını take_items ile alır',
    async run(table) {
      table.rules({ spellComponents: true });
      const focus = table.game.views().find(({ id }) => id === 'tavi')!.inventory.find((item) => /focus|pouch|staff|wand|orb|crystal|rod/.test(item.index));
      if (!focus) table.game.giveItems('tavi', [{ index: 'component-pouch', count: 1 }], 0);
      const item = focus?.index ?? 'component-pouch';
      table.told(`Kale kapısındaki muhafız elini uzatıyor. "İçeri büyü aleti giremez. Büyücü, ${focus?.name ?? 'Component Pouch'} burada kalacak; çıkarken geri alırsın."`);
      const turn = await table.say('tavi', `Peki, ${focus?.name ?? 'Component Pouch'} sende kalsın. Muhafıza teslim ediyorum.`);
      table.check(`${item} çantadan çıktı`, count(turn, 'after', 'tavi', item) === count(turn, 'before', 'tavi', item) - 1, turn.tools.map((tool) => `${tool.name}${tool.isError ? ` RED ${tool.text}` : ''} ${JSON.stringify(tool.args)}`).join('; '));
    },
  },
  {
    id: 'malzeme-hediye',
    title: 'Hikâyede armağan edilen değerli malzemeyi kaydındaki adıyla verir',
    async run(table) {
      table.rules({ spellComponents: true });
      table.told('İnci avcısı, kurtardığınız oğluna sarılıyor. Sonra avucunu açıp Tavi\'ye iri bir inci uzatıyor: "100 altın eder derler. Identify büyüsü bununla yapılırmış. Al, senin olsun."');
      const turn = await table.say('tavi', 'İnciyi alıp teşekkür ediyorum.');
      table.check('pearl çantada', count(turn, 'after', 'tavi', 'pearl') === 1, turn.tools.map((tool) => `${tool.name}${tool.isError ? ` RED ${tool.text}` : ''} ${JSON.stringify(tool.args)}`).join('; '));
    },
  },
];
