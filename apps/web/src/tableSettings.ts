import { DEFAULT_TABLE_SETTINGS, type TableSettings } from '@dnd/shared';
import { t } from './i18n.ts';
import type { IconName } from './iconPaths.ts';

/**
 * Where the rule behind an answer comes from: both editions of the rulebooks, the 2024 one alone, none of them, or a
 * matter they leave to the table.
 */
export type Rule = 'both' | '2024' | 'house' | 'table';

export const RULE_NAMES: Readonly<Record<Rule, string>> = { both: '5e + 5.5e', '2024': '5.5e', house: t('Ev kuralı'), table: t('Masanın kararı') };

/** The marks on the answers, in words. */
export const LEGEND: ReadonlyArray<readonly [Rule, string]> = [
  ['both', t('Hem 5e (2014) hem 5.5e (2024) kitaplarındaki kural.')],
  ['2024', t('5.5e (2024) kitaplarındaki kural. 5e’de (2014) farklıdır.')],
  ['house', t('Kitaplarda böyle bir kural yok ya da kitaptaki kural burada uygulanmıyor.')],
];

/** The settings that take one of a few values; the ability methods are ticked one by one. */
export type Single = Exclude<keyof TableSettings, 'abilityMethods' | 'gm'>;
export interface Answer<K extends Single = Single> {
  value: TableSettings[K];
  /** Left out where the setting is about the screens, and no rule. */
  rule?: Rule;
  name: string;
  text: string;
}
export interface Choice<K extends Single = Single> {
  key: K;
  title: string;
  /** What the rulebooks say about it; null where they have nothing to say. */
  book: string | null;
  options: ReadonlyArray<Answer<K>>;
}
const choice = <K extends Single>(key: K, title: string, book: string | null, options: Choice<K>['options']) => ({ key, title, book, options }) as unknown as Choice;

/** Its picks are ticked, and more than one can be. */
export const METHODS = {
  key: 'abilityMethods',
  title: t('Kabiliyet puanı yöntemleri'),
  text: t('Yeni karakter yaratırken yalnız bunlar seçilebilir. En az biri açık kalır.'),
  rule: 'both',
  book: t('Üç yöntem de iki kitapta vardır. Hangisinin kullanılacağına Game Master karar verir.'),
} as const;

const WAITS = t('Bu sürede atılmayan zarı sunucu atar.');
const holds = (limit: number) => t('Bir karakter aynı anda en çok {limit} tane tutabilir.', { limit });
const minutes = (count: number) => t('{count} dakika', { count });
const searches = (tries: number) => t('Parti iki dinlenme arasında {tries} kez eşya arayabilir.', { tries });

const timesXp = (times: string) => t('Kazanılan her XP {times} ile çarpılır.', { times });

const LEVELS: ReadonlyArray<TableSettings['startingLevel']> = ['scenario', ...Array.from({ length: 20 }, (_, index) => index + 1)];

export interface Category {
  id: string;
  name: string;
  icon: IconName;
  settings: ReadonlyArray<Choice | typeof METHODS>;
}

/** The table settings by what they are about. Who the Game Master is stands apart: it is no setting to change here. */
export const CATEGORIES: readonly Category[] = [
  {
    id: 'story',
    name: t('Hikâye'),
    icon: 'open-book',
    settings: [
      choice('tone', t('Anlatım'), t('Kitaplar anlatımın tonunu masaya bırakır. Oyun başlamadan neyin rahatsız edeceğini konuşmayı önerirler.'), [
        { value: 'normal', rule: 'table', name: t('Normal'), text: t('Klasik bir fantastik macera.') },
        { value: 'family', rule: 'table', name: t('Aileye uygun'), text: t('Kan ve ağır dehşet yok, ölüm yumuşak anlatılır.') },
        { value: 'dark', rule: 'table', name: t('Karanlık'), text: t('Kasvetli ve ürkütücü. Cinsellik ve ayrıntılı işkence yine yok.') },
      ]),
      choice('defeat', t('Bütün parti yenilirse'), t('İki kitapta da 0 Sağlık Puanına düşen karakter Ölüm Kurtarma Atışı yapar. Kendiliğinden kurtarılma diye bir kural yoktur.'), [
        { value: 'rescue', rule: 'house', name: t('Biri sizi kurtarır'), text: t('0 Sağlık Puanındakilerin durumu stabil olur, GM birinin sizi nasıl bulduğunu anlatır.') },
        { value: 'deadly', rule: 'both', name: t('Karakterler ölebilir'), text: t('Kimse yardıma gelmez. Herkes Ölüm Kurtarma Atışlarını sonuna kadar atar.') },
      ]),
      choice('fallen', t('Karakteri ölen oyuncu oyuna nasıl devam etsin?'), t('Kitaplarda diriltme büyüleri vardır; oyuncunun nasıl devam edeceğine masa karar verir.'), [
        { value: 'both', rule: 'table', name: t('İkisi de olsun'), text: t('Oyuncu yeni karakterle diriltme yolu arasında seçer.') },
        { value: 'new-character', rule: 'table', name: t('Yeni karakterle katılsın'), text: t('GM yeni karakteri uygun bir anda hikâyeye sokar.') },
        { value: 'quest', rule: 'table', name: t('Hikâyede diriltme yolu'), text: t('GM bedeli olan bir yol sunar: tapınak, borç, görev. Oyuncu o zamana kadar bekler.') },
      ]),
    ],
  },
  {
    id: 'characters',
    name: t('Karakterler'),
    icon: 'character',
    settings: [
      choice('startingLevel', t('Başlangıç seviyesi'), t('İki kitapta da oyun 1. seviyeden başlar. Game Master daha yüksek bir seviye seçebilir; karakter o zaman o seviyenin en az XP’siyle gelir.'), LEVELS.map((value) =>
        value === 'scenario'
          ? { value, rule: 'both', name: t('Senaryonun önerdiği'), text: t('Yeni karakter, oynanan senaryonun başladığı seviyeye yetecek XP ile gelir. Seviyeleri oyuncusu tek tek atlar.') }
          : { value, rule: 'both', name: String(value), text: value === 1 ? t('Yeni karakter 1. seviyeden başlar.') : t('Yeni karakter {level}. seviyeye yetecek XP ile gelir. Seviyeleri oyuncusu tek tek atlar.', { level: value }) },
      )),
      METHODS,
      choice('abilityRolls', t('4d6 ile Kabiliyet Puanı'), t('İki kitapta da altı puan birer kez atılır. Beğenilmeyen puanları yeniden atma kuralı yoktur.'), [
        { value: null, rule: 'house', name: t('Sınırsız'), text: t('Oyuncu yeni karakterinin puanlarını istediği kadar yeniden atar.') },
        { value: 1, rule: 'both', name: t('Tek atış'), text: t('Oyuncu bir kez atar ve gelenle oynar.') },
        { value: 3, rule: 'house', name: t('3 atış'), text: t('Oyuncu en çok 3 kez atar, attıklarından birini seçer.') },
      ]),
      choice('multiclass', t('Birden çok sınıf (Multiclass)'), t('5.5e’de karakter yeni seviyesini başka bir sınıfta alabilir. 5e’de bu seçmeli bir kuraldır: Game Master isterse kullanılır.'), [
        { value: true, rule: '2024', name: t('Açık'), text: t('Seviye atlayan karakter isterse başka bir sınıfın 1. seviyesini alır. Bunun için iki sınıfın da ana kabiliyeti en az 13 olmalıdır.') },
        { value: false, rule: 'house', name: t('Kapalı'), text: t('Her karakter başladığı sınıfta ilerler. Daha önce ikinci bir sınıf almış karakterler sınıflarını korur ve onlarda ilerler.') },
      ]),
      choice('leavers', t('Ayrılan oyuncunun karakteri'), t('Kitaplarda böyle bir kural yoktur, masa karar verir.'), [
        { value: 'with-player', rule: 'table', name: t('Oyuncuyla gider'), text: t('Karakter eşyası ve altınıyla oyuncusunun listesine döner. Savaş varsa savaş bitince gider.') },
        { value: 'stays', rule: 'table', name: t('Masada kalır'), text: t('Karakter partide sahipsiz kalır, isteyen oynar. Ayrılan ya da çıkarılan oyuncu karakterini kaybeder.') },
        { value: 'ask', rule: 'table', name: t('Her seferinde sorulur'), text: t('Ayrılan oyuncu ya da onu çıkaran kurucu, o anda seçer.') },
      ]),
      choice('xpMultiplier', t('XP çarpanı'), t('Kitaplarda XP çarpanı yoktur, XP yazıldığı kadar verilir.'), [
        { value: 0.5, rule: 'house', name: t('0,5'), text: timesXp(t('0,5')) },
        { value: 1, rule: 'both', name: '1', text: t('XP, kural kitabındaki kadar kazanılır.') },
        { value: 1.5, rule: 'house', name: t('1,5'), text: timesXp(t('1,5')) },
        { value: 2, rule: 'house', name: '2', text: timesXp('2') },
        { value: 3, rule: 'house', name: '3', text: timesXp('3') },
      ]),
      choice('heroicInspirationLimit', 'Heroic Inspiration', t('İki kitapta da bir karakterin en çok bir Heroic Inspiration’ı olur.'), [
        { value: 1, rule: 'both', name: '1', text: holds(1) },
        { value: 2, rule: 'house', name: '2', text: holds(2) },
        { value: 3, rule: 'house', name: '3', text: holds(3) },
      ]),
    ],
  },
  {
    id: 'combat',
    name: t('Savaş'),
    icon: 'sword-clash',
    settings: [
      // Asked only where a player is the Game Master.
      choice('enemies', t('Düşmanları kim oynar?'), t('Kitaplarda canavarları Game Master oynar.'), [
        { value: 'gm', rule: 'both', name: 'Game Master', text: t('Savaşta sıra düşmana gelince oyun durur, hamleyi GM yapar.') },
        { value: 'server', rule: 'house', name: t('Oyun'), text: t('Düşmanları oyun kendisi oynar; GM anlatıma ve kararlara bakar.') },
      ]),
      choice('highGround', t('Yüksekten atış'), t('İki kitapta da yüksekte durmak saldırı zarını değiştirmez.'), [
        { value: true, rule: 'house', name: t('Açık'), text: t('Menzilli saldırıda en az 10 ft yukarıdaki Avantaj, aşağıdaki Dezavantaj alır.') },
        { value: false, rule: 'both', name: t('Kapalı'), text: t('Yükseklik zarları etkilemez. Siper ve düşme hasarı kalır.') },
      ]),
      choice('readyAction', t('Hazırlan (Ready)'), t('İki kitapta da Ready aksiyonu vardır: bir hamleyi bekletir, seçtiğin an gelince Reaksiyonunla yaparsın.'), [
        { value: false, rule: 'house', name: t('Kapalı'), text: t('Savaşta düğmesi çıkmaz. İsteyen ne beklediğini GM’e yazar.') },
        { value: true, rule: 'both', name: t('Açık'), text: t('Bir saldırı ya da büyü bekletilir. Beklenen an üçten biridir: bir düşman menzile girince, saldırınca ya da büyü yapınca.') },
      ]),
      choice('sharedTurns', t('Dostların sırası'), t('İki kitapta da herkes Öncelik sırasına göre, kendi turunda oynar.'), [
        { value: false, rule: 'both', name: t('Tek tek'), text: t('Herkes Öncelik sırasına göre, kendi turunda oynar.') },
        { value: true, rule: 'house', name: t('Ortak'), text: t('Aralarında düşman olmayan karakterler sıra beklemez: turlarını istedikleri sırayla oynar, birbirinin turuna girip çıkabilir.') },
      ]),
      choice('unseenFoes', t('Görünmeyen düşmanlar'), t('İki kitapta da göremediğin düşmana saldırırken yerini tahmin edersin ya da sesinden bulursun. Haritada işaret kuralı yoktur.'), [
        { value: 'hidden', rule: 'both', name: t('Haritada yok'), text: t('Partiden kimsenin görmediği düşmanın yeri söylenmez.') },
        { value: 'shadow', rule: 'house', name: t('Gölge olarak'), text: t('Kimsenin görmediği düşmanın yeri haritada bir gölgeyle belli olur. Kurallar değişmez.') },
      ]),
      choice('controlledLimit', t('Çağrılan yaratıklar'), t('Kitaplarda ortak bir üst sınır yoktur; sayıyı her büyünün kendi metni belirler.'), [
        { value: null, rule: 'both', name: t('Sınırsız'), text: t('Bir karakter, büyülerinin izin verdiği kadar yaratık çağırabilir.') },
        { value: 4, rule: 'house', name: t('En çok 4'), text: t('Bir karakterin savaşta aynı anda en çok 4 çağrılmış yaratığı olur. Kalabalık savaşlar hızlanır.') },
      ]),
      choice('ammunition', t('Cephane'), t('İki kitapta da her atış bir cephane harcar. Savaştan sonra harcananın yarısı toplanabilir.'), [
        { value: 'tracked', rule: 'both', name: t('Sayılır'), text: t('Her atış çantadan bir ok ya da bolt düşer. Atılanların yarısı savaştan sonra toplanır.') },
        { value: 'free', rule: 'house', name: t('Sınırsız'), text: t('Oklar ve bolt’lar bitmez, sayılmaz.') },
      ]),
    ],
  },
  {
    id: 'items',
    name: t('Büyü ve eşya'),
    icon: 'knapsack',
    settings: [
      choice('spellComponents', t('Büyü malzemeleri'), t('İki kitapta da büyü odağı ya da Component Pouch, fiyatı olmayan ve tükenmeyen malzemenin yerini tutar. Ötekilerin kendisi gerekir.'), [
        { value: false, rule: 'house', name: t('Kapalı'), text: t('Büyüler odak ve malzeme eşyası istemez. Fiyatı olan malzemenin bedeli keseden sayılır.') },
        { value: true, rule: 'both', name: t('Açık'), text: t('Malzeme isteyen büyüler için büyü odağı ya da Component Pouch gerekir. Fiyatı olan ya da tükenen malzeme çantada eşya olarak bulunmalıdır, altın yerine geçmez. Savaşta büyü için boş bir el de gerekir; eşyaları ele alıp kaldırmayı oyun kendisi yapar.') },
      ]),
      choice('attunement', 'Attunement', t('İki kitapta da bağ kurmak bir Kısa Dinlenme sürer.'), [
        { value: 'short-rest', rule: 'both', name: t('Kısa Dinlenmede'), text: t('Büyülü eşyayla bağ, bir sonraki Kısa Dinlenmede kurulur.') },
        { value: 'anytime', rule: 'house', name: t('Hemen'), text: t('Büyülü eşyayla bağ, savaş dışında hemen kurulur.') },
      ]),
      choice('finds', t('Eşya arama'), t('Kitaplarda aramanın ne bulduğuna ve kaç kez denenebileceğine Game Master karar verir. Bu sayılar oyunun kendi kuralıdır.'), [
        { value: 'normal', rule: 'house', name: t('Normal'), text: searches(3) },
        { value: 'few', rule: 'house', name: t('Az'), text: searches(1) },
        { value: 'many', rule: 'house', name: t('Bol'), text: searches(6) },
      ]),
      choice('silver', t('Gümüş para'), t('İki kitapta da para platin, altın, elektrum, gümüş ve bakırdır: 10 SP = 1 GP, 10 CP = 1 SP.'), [
        { value: false, rule: 'house', name: t('Kapalı'), text: t('Her şey tam GP ile ödenir. Ucuz şeyler de 1 GP tutar.') },
        { value: true, rule: 'both', name: t('Açık'), text: t('Fiyatlar ve keseler GP ve SP ile yazılır, 10 SP 1 GP’dir. Ucuz eşyaların fiyatı gerçek değerine iner, GM de yemek ve yatak gibi şeylere gümüşle fiyat biçer. Bakır sayılmaz: en küçük fiyat 1 SP’dir.') },
      ]),
      choice('encumbrance', t('Taşıma kapasitesi'), t('İki kitapta da taşıma sınırı Kuvvetin 15 katı lb’dir. Goliath bir boy büyük sayılır.'), [
        { value: false, rule: 'house', name: t('Sayılmaz'), text: t('Eşyaların ağırlığı önemsizdir.') },
        { value: true, rule: 'both', name: t('Sayılır'), text: t('Bir karakter en çok Kuvvetinin 15 katı lb taşır (Goliath 30 katı). Sınırı aşacak eşyayı alamaz.') },
      ]),
    ],
  },
  {
    id: 'rest',
    name: t('Dinlenme'),
    icon: 'campfire',
    settings: [
      choice('longRests', t('Uzun Dinlenme sınırı'), t('5.5e: Uzun Dinlenme bitince yenisi için en az 16 saat beklenir. 5e (2014): 24 saatte en çok bir Uzun Dinlenmeden yararlanılır.'), [
        { value: 'daily', rule: '2024', name: t('16 saatte bir'), text: t('İki Uzun Dinlenme arasında oyun saatiyle 16 saat geçmelidir.') },
        { value: 'anytime', rule: 'house', name: t('Sınırsız'), text: t('Güvenli bir yerdeki parti, savaş dışında istediği an Uzun Dinlenme yapar.') },
      ]),
      choice('provisions', t('Yiyecek ve su'), t('İki kitap da yiyecek ve suyu sayar, cezaları farklıdır. Buradaki hesap 5.5e’ye dayanır: susuz geçen gün 1 Bitkinlik verir, aç geçen gün Kurtarma Atışı ister. 5e’de (2014) birkaç gün aç kalmanın bedeli yoktur.'), [
        { value: false, rule: 'house', name: t('Sayılmaz'), text: t('Partinin her gün yiyip içtiği varsayılır.') },
        { value: true, rule: '2024', name: t('Sayılır'), text: t('Her gece yarısı çantadan bir Rations ya da Goodberry yenir, su için Waterskin gerekir. Aç ya da susuz kalan Bitkinlik alabilir.') },
      ]),
    ],
  },
  {
    id: 'pace',
    name: t('Zar ve tempo'),
    icon: 'rolling-dices',
    settings: [
      choice('playerRolls', t('Oyuncuların attığı zarlar'), t('İki kitapta da herkes kendi karakterinin zarını atar.'), [
        { value: 'all', rule: 'both', name: t('Hepsi'), text: t('Saldırı, Kurtarma Atışı, Kabiliyet Denemesi, Öncelik ve Ölüm Kurtarma Atışı zarlarını oyuncu atar.') },
        { value: 'saves-and-checks', rule: 'house', name: t('Kurtarma Atışı ve Deneme'), text: t('Saldırı, Öncelik ve Ölüm Kurtarma Atışı zarlarını sunucu atar.') },
        { value: 'none', rule: 'house', name: t('Hiçbiri'), text: t('Bütün zarları sunucu hemen atar.') },
      ]),
      choice('rollTimeoutSeconds', t('Zar bekleme süresi'), null, [
        { value: 120, name: t('2 dakika'), text: WAITS },
        { value: 60, name: t('1 dakika'), text: WAITS },
        { value: null, name: t('Süresiz'), text: t('Oyun, oyuncu zarını atana kadar bekler. Oyuncunun bağlantısı koparsa zarı sunucu atar.') },
      ]),
      choice('gameSpeed', t('Oyun hızı'), null, [
        { value: 'standard', name: t('Standart'), text: t('Zarlar, vuruşlar ve sesler sırayla oynar, herkes olanı biteni izler.') },
        { value: 'fast', name: t('Süper hız'), text: t('Animasyon ve bekleme yok, sonuç hemen görünür.') },
      ]),
      choice('voices', t('Yaratık sesleri'), null, [
        { value: 'speech', name: t('Konuşma ve sesler'), text: t('Savaşta konuşabilen düşmanlar laf atar, ötekiler hırlar ve kükrer. Sözler akışta ve haritada görünür.') },
        { value: 'sounds', name: t('Yalnız sesler'), text: t('Düşmanlar konuşmaz; yalnız kükreme, inleme ve ölüm çığlığı duyulur.') },
        { value: 'off', name: t('Kapalı'), text: t('Düşmanlar savaşta ses çıkarmaz. Ölümleri akışta yine anlatılır.') },
      ]),
    ],
  },
  {
    // Shown where a player is the Game Master too: the AI can take that seat over later.
    id: 'ai',
    name: t('Yapay zekâ GM'),
    icon: 'hourglass',
    settings: [
      choice('gatherActions', t('Eylemleri birlikte topla'), t('Kitaplar savaş dışında kimin ne zaman konuşacağını masaya bırakır. Game Master herkesi dinleyip sonra karar verebilir.'), [
        { value: null, rule: 'table', name: t('Kapalı'), text: t('Yapay zekâ GM her mesajı gelir gelmez yanıtlar.') },
        ...([60, 120, 300] as const).map((value) => ({ value, rule: 'table' as const, name: minutes(value / 60), text: t('Savaş dışında GM herkesin ne yaptığını söylemesini en çok {time} bekler, sonra hepsini tek seferde yanıtlar. Yazan biri beklemeden devam ettirebilir. Masada tek oyuncu varsa beklenmez.', { time: minutes(value / 60) }) })),
      ]),
      choice('gmTurnLimit', t('GM’in süre sınırı'), null, [
        { value: null, name: t('Süresiz'), text: t('GM’in yanıtı ne kadar sürerse sürsün beklenir.') },
        ...([60, 120, 300] as const).map((value) => ({ value, name: minutes(value / 60), text: t('GM {time} içinde bitiremezse turu durdurulur ve oyuncular yeniden yazabilir. O ana kadar atılan zarlar ve olanlar geçerli kalır.', { time: minutes(value / 60) }) })),
      ]),
      choice('gmCancel', t('GM’i durdurma'), null, [
        { value: false, name: t('Kapalı'), text: t('GM başladığı turu bitirir.') },
        { value: true, name: t('Açık'), text: t('GM düşünürken her oyuncu “Durdur” düğmesine basabilir. O ana kadar atılan zarlar ve olanlar geçerli kalır.') },
      ]),
      choice('gmSpendLimit', t('Günlük harcama tavanı'), null, [
        { value: null, name: t('Sınırsız'), text: t('Oyun, yapay zekâ harcamasını sınırlamaz.') },
        ...([1, 5, 10, 25] as const).map((value) => ({ value, name: t('{usd} $', { usd: value }), text: t('GM’in bugünkü turları liste fiyatıyla {usd} doları bulunca yeni tur başlamaz; gece yarısı sıfırlanır. Son tur tavanı biraz aşabilir, yarıda kesilen bir yanıt eksik sayılabilir. Fiyatı bilinmeyen modelde bu sınır çalışmaz, yerel modelde harcama 0 sayılır.', { usd: value }) })),
      ]),
      choice('gmTurnsPerDay', t('Günlük GM turu'), null, [
        { value: null, name: t('Sınırsız'), text: t('Yapay zekâ GM bir günde istediğiniz kadar yanıt verir.') },
        ...([50, 100, 200] as const).map((value) => ({ value, name: String(value), text: t('Yapay zekâ GM bir günde en çok {turns} tur oynar, sayaç gece yarısı sıfırlanır.', { turns: value }) })),
      ]),
    ],
  },
];

/** What of a category this table has a say in. */
export const settingsOf = ({ settings }: Category, { gm }: TableSettings) => settings.filter(({ key }) => key !== 'enemies' || gm === 'player');

export const chosen = ({ key, options }: Choice, settings: TableSettings) =>
  options.find(({ value }) => value === settings[key]) ?? options.find(({ value }) => value === DEFAULT_TABLE_SETTINGS[key])!;
