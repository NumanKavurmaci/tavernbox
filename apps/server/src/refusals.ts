import type { Language } from './phrases.ts';

/**
 * Why something was refused, for the players of a Turkish table. The rules engine and the game say it in English,
 * which is also what an AI GM reads; the refusals a player meets are said again here. Rules terms are Turkish, and the
 * names of creatures, spells, items and features stay as they are.
 */

type Said = (...found: string[]) => string;

/** The Material components of the spell components rule, as the engine names them (`MaterialKind`). */
const MATERIALS: Readonly<Record<string, string>> = {
  gem: 'mücevher', diamond: 'elmas', agate: 'akik', 'black-onyx': 'siyah oniks', jacinth: 'yakut zirkon', pearl: 'inci', sapphire: 'safir',
  'gem-dust': 'mücevher tozu', 'diamond-dust': 'elmas tozu', 'ruby-dust': 'yakut tozu', 'jade-dust': 'yeşim tozu', 'black-pearl-powder': 'siyah inci tozu',
  'gold-dust': 'altın tozu', 'silver-powder': 'tuz ve gümüş tozu', 'mushroom-powder': 'mantar tozu', incense: 'tütsü', ink: 'mürekkep', 'rare-ink': 'nadir mürekkep', 'rare-oil': 'nadir yağ',
  'holy-symbol': 'kutsal sembol', 'holy-water': 'Holy Water', reliquary: 'değerli Reliquary', quiver: 'Quiver',
  'miniature-sword': 'minyatür kılıç', 'divination-tokens': 'kehanet takımı', 'clairvoyance-focus': 'cam göz ya da mücevherli boru', 'sealable-vessel': 'mühürlenebilir kap',
  'self-statuette': 'kendi heykelciğin', 'target-statuette': 'hedefin heykelciği', 'ivory-strip': 'fildişi şerit', 'silver-bar': 'gümüş külçe', 'silver-rod': 'gümüş çubuk', 'gem-bowl': 'mücevherli kâse',
  'miniature-door': 'minyatür kapı', 'planar-rod': 'çatallı metal çubuk', 'scrying-focus': 'kristal küre ya da gümüş ayna', 'rare-chest': 'değerli sandık', 'chest-replica': 'sandığın minyatürü',
  'jade-circlet': 'yeşim taç', 'platinum-ring': 'platin yüzük', 'gilded-acorn': 'yaldızlı meşe palamudu', 'gilded-flower': 'yaldızlı çiçek', 'gilded-skull': 'yaldızlı kafatası',
  'tentacle-vial': 'dokunaçlı şişe', 'platinum-lockbox': 'değerli kilitli kutu', 'elemental-vial': 'dört element şişesi', 'bloody-vial': 'kanlı şişe', 'dragon-figure': 'ejderha figürü', 'gilded-ladle': 'yaldızlı kepçe',
  coins: '2 CP', weapon: 'silah', 'melee-weapon': 'yakın dövüş silahı',
};
/** "2 x platinum-ring (50 GP)": the kind in Turkish, the numbers as they are. */
const materials = (list: string): string => list.replace(/(^|, |\d x )([a-z-]+)(?= \()/g, (_all, before: string, kind: string) => `${before}${MATERIALS[kind] ?? kind}`).replaceAll(' x ', ' × ').replaceAll(' GP in all)', ' GP toplam)');

/** By the sentence, where the names or numbers in it matter. */
const BY_SENTENCE: ReadonlyArray<readonly [RegExp, Said]> = [
  // The turn, and what is left of it.
  [/^The game waits for (.+) to roll$/, (who) => `Önce ${who} zarını atmalı.`],
  [/^It is (.+)'s turn, not (.+)'s$/, (now, who) => `Sıra ${now} üzerinde, ${who} beklemeli.`],
  [/^(.+) has no action left this turn$/, (who) => `${who} bu tur Aksiyonunu kullandı.`],
  [/^(.+) has already used a Bonus Action this turn$/, (who) => `${who} bu tur Bonus Aksiyonunu kullandı.`],
  [/^(.+) cannot act right now$/, (who) => `${who} şu an hamle yapamaz.`],
  [/^(.+) cannot rage in Heavy armor$/, (who) => `${who} ağır zırhla Rage kullanamaz.`],
  [/^At this table a character stays with the class it has$/, () => 'Bu masada karakterler tek sınıfta kalır.'],
  // Spell Scrolls.
  [/^(.+) has no (.+) left to read$/, (who, item) => `${who} için okunacak ${item} kalmadı.`],
  [/^(.+) carries no Spell Scroll by the key ".+"$/, (who) => `${who} öyle bir Spell Scroll taşımıyor.`],
  [/^Only a Wizard copies spells into a spellbook$/, () => 'Büyü kitabına yalnızca Wizard büyü kopyalar.'],
  [/^A spellbook holds spells of level 1 or higher: a cantrip is not copied into it$/, () => 'Büyü kitabına 1. seviye ve üstü büyüler yazılır: Bazbüyü kopyalanmaz.'],
  [/^(.+) is not a Wizard spell$/, (spell) => `${spell} bir Wizard büyüsü değil.`],
  [/^(.+) is in the spellbook already$/, (spell) => `${spell} zaten büyü kitabında.`],
  [/^(.+) has no spell slots of level (\d+) yet: (.+) cannot be copied$/, (who, level, spell) => `${who} için henüz ${level}. seviye Büyü Hanesi yok: ${spell} kopyalanamaz.`],
  [/^Copying (.+) costs (\d+) GP: (.+) has (\d+ [GS]P(?: \d SP)?)$/, (spell, gp, who, has) => `${spell} büyüsünü kopyalamak ${gp} GP tutar; ${who} üzerinde ${has} var.`],
  [/^(.+) cannot move right now$/, (who) => `${who} şu an yerinden kıpırdayamaz.`],
  [/^(.+) cannot get to that square this turn$/, (who) => `${who} bu tur o kareye ulaşamaz.`],
  [/^(.+) has no movement left to reach (.+)$/, (who, target) => `${who} için ${target} yanına varacak hareket kalmadı.`],
  [/^(.+) needs (\d+) feet of movement to .+ and has (\d+)$/, (who, needs, has) => `Bunun için ${needs} ft hareket gerekir, ${who} için ${has} ft kaldı.`],
  [/^Standing up costs (\d+) feet of movement$/, (feet) => `Ayağa kalkmak ${feet} ft hareket ister.`],
  // Whom it can reach.
  [/^(.+) is out of range of (.+)$/, (target, what) => `${target}, ${what} menzilinin dışında.`],
  [/^(.+) is more than (\d+) feet (?:away|from .+)$/, (target, feet) => `${target} ${feet} ft'ten uzakta.`],
  [/^(.+) is (?:out of reach|too far).*$/, (target) => `${target} erişemeyeceğin kadar uzakta.`],
  [/^(.+) is behind Total Cover from (.+)$/, (target) => `${target} Tam Siperin arkasında.`],
  [/^(.+) cannot see ([^,]+?)(?:, and .+)?$/, (who, target) => `${who} ${target} adlı hedefi göremiyor.`],
  [/^That point is out of range of ([^,]+), or out of sight$/, (what) => `O nokta ${what} menzilinin ya da görüşün dışında.`],
  [/^(.+) can (?:target|catch|work on) (?:at most|on at most) (\d+) .+$/, (what, most) => `${what} en çok ${most} hedef alır.`],
  [/^(.+) needs a(?:n enemy|n ally| willing)? target$/, (what) => `${what} için uygun bir hedef seç.`],
  [/^(.+) is too big for (.+) to (?:grapple|shove)$/, (target, who) => `${target}, ${who} için fazla iri.`],
  [/^(.+) is too weak for that form: .+$/, (target) => `${target} o biçimi taşıyamaz: biçimin Zorluk Seviyesi, hedefin kendi seviyesini ya da Zorluk Seviyesini geçemez.`],
  [/^(.+) is at full Hit Points$/, (target) => `${target} için Sağlık Puanı zaten dolu.`],
  [/^(.+) is dead(?: and cannot take anything)?$/, (target) => `${target} ölü.`],
  // What it costs.
  [/^Only one spell slot can be spent per turn$/, () => 'Bir turda yalnızca bir Büyü Hanesi harcanır.'],
  [/^(.+) has no spell slot of level (\d+).* for (.+)$/, (who, level, spell) => `${who} için ${spell} yapacak ${level}. seviye Büyü Hanesi kalmadı.`],
  [/^(.+) needs Material components worth (\d+) GP, and (.+) has (\d+ [GS]P(?: \d SP)?)$/, (spell, cost, who, has) => `${spell} için ${cost} GP değerinde malzeme gerekir, ${who} üzerinde ${has} var.`],
  [/^(.+) needs Material components (.+) does not carry: (.+)$/, (spell, who, what) => `${spell} için gereken malzeme ${who} üzerinde yok: ${materials(what)}.`],
  [/^(.+) needs a Spellcasting Focus or a Component Pouch, and (.+) has neither$/, (spell, who) => `${spell} için büyü odağı ya da Component Pouch gerekir, ${who} üzerinde ikisi de yok.`],
  [/^(.+) needs a Spellcasting Focus in hand, and (.+) has no time left this turn to take it out$/, (spell, who) => `${spell} için odağın elde olması gerekir, ${who} bu tur onu çıkaramaz: tur başına bir eşya alınır ya da bırakılır.`],
  [/^(.+) needs a free hand, and both hands of (.+) are taken$/, (spell, who) => `${spell} için boş bir el gerekir, ${who} iki elini de kullanıyor.`],
  [/^(.+) has no (.+) left(?:,.*)?$/, (who, what) => `${who} için ${what} kalmadı.`],
  [/^(.+) is once (?:per|on each).*$/, (what) => `${what} bir turda bir kez kullanılır.`],
  [/^(.+) can be used once per turn$/, (what) => `${what} bir turda bir kez kullanılır.`],
  [/^(.+) cannot cast spells while raging$/, (who) => `${who} Rage sürerken büyü yapamaz.`],
  [/^(.+) cannot cast spells in .+$/, (who) => `${who} bu biçimdeyken büyü yapamaz.`],
  [/^(.+) stands in Silence.*$/, (who) => `${who} Silence içinde: sözlü bileşeni olan büyü yapılamaz.`],
  [/^(.+) stands in an Antimagic Field.*$/, (who) => `${who} Antimagic Field içinde: büyü yapılamaz.`],
  [/^(.+) takes too long to cast in combat$/, (spell) => `${spell} savaşta yapılamayacak kadar uzun sürer.`],
  [/^(.+) can be cast only as a Ritual$/, (spell) => `${spell} yalnızca Ritüel olarak yapılabilir.`],
  [/^(.+) is a Reaction and cannot be cast on your turn$/, (spell) => `${spell} bir Reaksiyon: kendi turunda yapılamaz.`],
  [/^Nobody here needs (.+) right now$/, (spell) => `Şu an kimsenin ${spell} büyüsüne ihtiyacı yok.`],
  [/^Choose who (.+) is for$/, (spell) => `${spell} kimin için, seç.`],
  // Hiding.
  [/^(.+) cannot hide while an enemy is next to them$/, (who) => `${who} dibinde düşman varken saklanamaz.`],
  [/^(.+) is in plain sight of an enemy.*$/, (who) => `${who} bir düşmanın gözü önünde: saklanmak için Dörtte Üç Siper, Tam Siper ya da zifiri karanlık gerekir.`],
  // Making a character.
  [/^This table allows (\d+) rolls for ability scores$/, (most) => `Bu masada Kabiliyet Puanı için ${most} atış hakkın vardı, hepsini kullandın.`],
  [/^These ability scores are none of the ones rolled at this table$/, () => 'Bu puanlar bu masada attıklarından değil. Attıklarından birini seç.'],
  // Between fights.
  [/^(.+) is not possible in the middle of a fight$/, () => 'Bu savaş sürerken yapılamaz.'],
  [/^(?:Items and coins change hands between fights|Nothing is found in the middle of a fight).*$/, () => 'Bu savaş sürerken yapılamaz.'],
  [/^There is no fight.*$/, () => 'Şu an süren bir savaş yok.'],
  [/^No seller has wares laid out.*$/, () => 'Şu an tezgâhını açmış bir satıcı yok.'],
  [/^(.+) has only (\d+ [GS]P(?: \d SP)?): (\d+) x (.+) costs (\d+ [GS]P(?: \d SP)?)$/, (who, has, count, item, cost) => `${who} üzerinde ${has} var; ${count} × ${item} ${cost} tutuyor.`],
  [/^(\d+ [GS]P(?: \d SP)?) cannot be split among (\d+)$/, (sum, count) => `${sum}, ${count} kişiye eşit bölünemez.`],
  [/^This table counts whole GP only$/, () => 'Bu masada gümüş sayılmaz: miktar tam GP olmalı.'],
  [/^The smallest coin is a Silver Piece: 0\.1 GP$/, () => 'En küçük para 1 SP, yani 0,1 GP.'],
  [/^(.+) does not sell "(.+)".*$/, (seller, item) => `${seller} şunu satmıyor: ${item}.`],
  [/^(.+) has several of "(.+)": say which, (.+)$/, (_seller, item, which) => `${item} birden çok çeşit: şunlardan birini yaz: ${which}.`],
  [/^"(.+)" has no price in the rules: say what it costs$/, (item) => `${item} için kurallarda bir fiyat yok: fiyatını sen yaz.`],
  [/^(.+) has only (\d+ [GS]P(?: \d SP)?)$/, (who, has) => `${who} üzerinde yalnızca ${has} var.`],
  [/^(.+) has only (\d+) x (.+)$/, (who, has, item) => `${who} elinde yalnızca ${has} × ${item} var.`],
  [/^(.+) pays nothing for (.+): .+$/, (seller, item) => `${seller}, ${item} için para vermez: değeri çok düşük.`],
  [/^(.+) cannot carry that: the load would be ([\d.]+) lb, and .+ carries ([\d.]+) lb at most.*$/s, (who, load, most) => `${who} bunu taşıyamaz: yük ${load} lb olur, en çok ${most} lb taşıyabilir.`],
  [/^No roll is waiting.*$/, () => 'Bekleyen bir zar yok.'],
  [/^No Short Rest (?:is waiting|waits for this character)$/, () => 'Bekleyen bir Kısa Dinlenme yok.'],
  [/^A Short Rest already waits for its players$/, () => 'Kısa Dinlenme zaten sürüyor: oyuncuların seçimi bekleniyor.'],
  [/^A fight broke out before the Short Rest was over$/, () => 'Kısa Dinlenme bitmeden savaş başladı.'],
  [/^(.+) can recover (\d+) combined slot level\(s\)$/, (what, most) => `${what} toplam ${most} seviyelik Büyü Hanesi geri getirir.`],
  [/^The party is full: (\d+) .*$/, (most) => `Parti dolu: en çok ${most} karakter olabilir.`],
  [/^(.+) is attuned to (\d+) magic items already.*$/, (who, most) => `${who} zaten ${most} büyülü eşyaya bağlı: önce birinin Attunement bağını bitir.`],
  [/^(.+) is cursed: (.+) cannot take it off.*$/, (item, who) => `${item} lanetli: Remove Curse gibi bir büyü laneti kaldırmadan ${who} onu çıkaramaz.`],
  [/^(.+) already wears (.+): take .+ off first$/, (who, item) => `${who} zaten ${item} takıyor: önce onu çıkar.`],
  [/^(.+) has no training with (.+)$/, (who) => `${who} bununla eğitimli değil.`],
  [/^Prepared spells can be changed after a Long Rest.*$/, () => 'Hazır büyüler Uzun Dinlenmeden sonra, Büyü Hanesi harcamadan önce değiştirilir.'],
  // What a GM meets.
  [/^Nobody in the fight is called "(.+?)".*$/, (who) => `Savaşta "${who}" adında biri yok.`],
  [/^"(.+)" is not in the fight$/, (who) => `"${who}" bu savaşta değil.`],
  [/^No SRD monster "(.+?)"\..*$/, (what) => `"${what}" adında bir yaratık yok. Adını İngilizce yaz ya da listeden seç.`],
  [/^"(.+)" is neither SRD equipment nor an SRD magic item$/, (what) => `"${what}" adında bir eşya yok. Adını İngilizce yaz ya da listeden seç.`],
  [/^"(.+)" is not a location of this scenario.*$/, (what) => `"${what}" adında bir yer yok. Senaryonun ya da kaydettiğin yerlerden birini seç.`],
  [/^"(.+)" has already been searched.*$/, (place) => `"${place}" zaten arandı: bir sonraki Uzun Dinlenmeye kadar orada başka bir şey bulunmaz.`],
  [/^The party has found enough for now.*$/, () => 'Parti şimdilik yeterince şey buldu: bir sonraki dinlenmeye kadar başka bir şey çıkmaz.'],
  [/^These monsters are worth ([\d.]+) XP, above.*$/, (xp) => `Bu düşmanlar ${xp} XP ediyor, bu parti için fazla. İstersen yine de başlatabilirsin.`],
  [/^The party already won "(.+)".*$/, () => 'Parti bu karşılaşmayı zaten kazandı. İstersen yine de başlatabilirsin.'],
  [/^No (?:Short|Long) Rest can finish in ([^:]+):.*$/s, (place) => `${place} dinlenmek için güvenli değil.`],
  [/^(.+) already holds Heroic Inspiration.*$/, (who) => `${who} zaten Heroic Inspiration taşıyor: önce onu harcamalı.`],
];

/** By the code of the rules engine, where the kind of refusal says enough. */
const BY_CODE: Readonly<Record<string, string>> = {
  'invalid-target': 'Bu hedefe yapılamaz.',
  'no-target': 'Önce bir hedef seç.',
  'no-aim': 'Önce haritada bir nokta seç.',
  'out-of-range': 'Menzilin dışında.',
  'out-of-reach': 'Erişemeyeceğin kadar uzakta.',
  'too-many-targets': 'Çok fazla hedef seçildi.',
  'invalid-choice': 'Bu seçim burada geçerli değil.',
  'invalid-option': 'Bu seçenek burada kullanılamaz.',
  'invalid-metamagic': 'Bu Metamagic seçeneği bu büyüde kullanılamaz.',
  'invalid-amounts': 'Dağıtılan miktar uygun değil.',
  'no-uses': 'Bunun kullanımı kalmadı.',
  'no-points': 'Bunun için yeterli puan yok.',
  'no-charges': 'Eşyada bunun için yeterli Yük yok.',
  'no-slot': 'Uygun Büyü Hanesi kalmadı.',
  'no-feature': 'Karakterinde bu özellik yok ya da şu an kullanılamaz.',
  'no-mastery': 'Bu silahın ustalık özelliğini kullanamazsın.',
  'once-per-turn': 'Bu, bir turda bir kez yapılır.',
  'one-slot-per-turn': 'Bir turda yalnızca bir Büyü Hanesi harcanır.',
  quickened: 'Quickened Spell ile seviye 1 ya da üstü başka bir büyü aynı turda yapılmaz.',
  'surge-magic': 'Action Surge’ün ek Aksiyonu Büyü Aksiyonu olamaz.',
  running: 'Bu etki zaten sürüyor.',
  'already-active': 'Bu etki zaten sürüyor.',
  raging: 'Rage zaten sürüyor.',
  'no-effect': 'Bunun şu an bir etkisi olmaz.',
  'not-in-combat': 'Bu yalnızca savaşta kullanılır.',
  'no-board': 'Bu yalnızca savaşta kullanılır.',
  'no-action': 'Bu tur bunun için Aksiyonun kalmadı.',
  'no-bonus-action': 'Bu tur bunun için Bonus Aksiyonun kalmadı.',
  'no-reaction': 'Bunun için Reaksiyon kalmadı.',
  'no-movement': 'Bunun için yeterli hareket kalmadı.',
  'not-your-turn': 'Sıra sende değil.',
  'not-your-character': 'Yalnızca kendi karakterini oynatabilirsin.',
  'combat-over': 'Savaş bitti.',
  'no-shadow': 'Bunun için Loş Işık ya da Karanlık gerekir.',
  'no-shadows': 'Bunun için Loş Işık ya da Karanlık gerekir.',
  'not-melee': 'Bu yalnızca yakın dövüş saldırısıyla olur.',
  'not-unarmed': 'Bu yalnızca Silahsız Saldırıyla olur.',
  hands: 'Bunun için elin boş değil: kalkan tutuyorsun.',
  loading: 'Bu silah bir seferde yalnızca bir kez atılır.',
  full: 'Zaten dolu.',
  'no-item': 'Bu eşya çantanda yok.',
  'no-weapon': 'Bu silahı taşımıyorsun.',
  'no-ammunition': 'Bu silah için mühimmat kalmadı.',
  'unknown-item': 'Bu eşya şu an kullanılamaz.',
  'unknown-spell': 'Karakterin bu büyüyü yapamıyor.',
  'no-ready': 'Bu masada Hazırlan aksiyonu kapalı.',
  'no-concentration': 'Karakterin bir büyüye konsantre değil.',
  slowed: 'Slow altındayken aynı turda hem Aksiyon hem Bonus Aksiyon yapılamaz.',
  'too-soon': 'Bunu ancak sonraki turunda yeniden yapabilirsin.',
  'walk-first': 'Bunu ancak bu turda yürüdükten sonra yapabilirsin.',
  'not-owned': 'Bu eşya çantada yok.',
  dead: 'Ölü bir karakter dinlenemez.',
  helpless: 'Karakterin şu an hiçbir şey yapamaz.',
  'no-hit-dice': 'Bu kadar Sağlık Zarı kalmadı.',
};

/** The refusal in the table's language, or undefined where there is only the English of it. */
export function refusal(language: Language, message: string, code?: string): string | undefined {
  if (language !== 'tr') return undefined;
  for (const [sentence, said] of BY_SENTENCE) {
    const found = sentence.exec(message);
    if (found) return said(...found.slice(1).map((part) => part ?? ''));
  }
  return code === undefined ? undefined : BY_CODE[code];
}
