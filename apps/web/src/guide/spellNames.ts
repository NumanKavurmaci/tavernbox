import { currentLanguage } from '../i18n.ts';

/**
 * The Turkish names people type when they look for a spell. The screens keep the English name, as the books do;
 * this only lets "alev topu" find Fireball. Several names of one spell stand with a slash between.
 */
const TURKISH: Readonly<Record<string, string>> = {
  'acid-splash': 'asit sıçratma', aid: 'yardım/destek', alarm: 'alarm', 'alter-self': 'kendini değiştir/biçim değiştirme', 'animal-friendship': 'hayvan dostluğu',
  'animate-dead': 'ölüleri canlandır', 'animate-objects': 'nesneleri canlandır', augury: 'kehanet', bane: 'felaket/lanet', banishment: 'sürgün', barkskin: 'ağaç kabuğu deri',
  'beacon-of-hope': 'umut ışığı', bless: 'kutsama/kutsa', blight: 'soldurma', 'blindness-deafness': 'körlük sağırlık', blink: 'göz kırpma', blur: 'bulanıklık', 'burning-hands': 'yanan eller',
  'call-lightning': 'yıldırım çağır', 'calm-emotions': 'duyguları yatıştır', 'chain-lightning': 'zincirleme yıldırım/zincir şimşek', 'charm-person': 'kişi büyüleme/insan büyüleme', 'chill-touch': 'dondurucu dokunuş',
  'chromatic-orb': 'renkli küre', 'circle-of-death': 'ölüm çemberi', 'circle-of-power': 'güç çemberi', clairvoyance: 'uzgörü', cloudkill: 'ölüm bulutu', command: 'emir/komut', 'comprehend-languages': 'dilleri anla',
  'cone-of-cold': 'soğuk konisi', confusion: 'kafa karışıklığı/şaşkınlık', 'conjure-animals': 'hayvan çağır', 'control-water': 'suya hükmet', counterspell: 'karşı büyü', 'create-food-and-water': 'yiyecek ve su yarat',
  'cure-wounds': 'yaraları iyileştir/yara iyileştirme', 'dancing-lights': 'dans eden ışıklar', darkness: 'karanlık', darkvision: 'karanlık görüş', daylight: 'gün ışığı', 'death-ward': 'ölüm koruması',
  'delayed-blast-fireball': 'gecikmeli alev topu/gecikmeli ateş topu', 'detect-evil-and-good': 'iyilik ve kötülük sez', 'detect-magic': 'büyü sez/büyü algıla', 'detect-thoughts': 'düşünceleri oku/düşünce sez', 'dimension-door': 'boyut kapısı',
  'disguise-self': 'kılık değiştir', disintegrate: 'parçala/çözündür', 'dispel-magic': 'büyü boz/büyü dağıt', 'divine-favor': 'ilahi lütuf', 'dominate-beast': 'canavara hükmet/hayvana hükmet', 'dominate-monster': 'canavara hükmet',
  'dominate-person': 'kişiye hükmet', earthquake: 'deprem', 'eldritch-blast': 'tekinsiz patlama/kadim patlama', 'enhance-ability': 'yetenek güçlendir', 'enlarge-reduce': 'büyüt küçült', entangle: 'dolaştır/sarmaşık',
  'expeditious-retreat': 'hızlı kaçış', 'faerie-fire': 'peri ateşi', 'false-life': 'sahte yaşam', fear: 'korku', 'feather-fall': 'tüy düşüşü', 'find-familiar': 'yoldaş bul/dost ruh bul', 'find-steed': 'binek bul',
  'finger-of-death': 'ölüm parmağı', 'fire-bolt': 'ateş oku/alev oku', 'fire-shield': 'ateş kalkanı', 'fire-storm': 'ateş fırtınası', fireball: 'alev topu/ateş topu', 'flame-blade': 'alev kılıcı', 'flame-strike': 'alev darbesi',
  'flaming-sphere': 'alevli küre', 'flesh-to-stone': 'eti taşa çevir', fly: 'uçma/uçuş', 'fog-cloud': 'sis bulutu', forcecage: 'kuvvet kafesi', foresight: 'öngörü', 'freedom-of-movement': 'hareket özgürlüğü', 'gaseous-form': 'gaz biçimi',
  goodberry: 'şifalı böğürtlen/iyi meyve', grease: 'yağ', 'greater-invisibility': 'üstün görünmezlik', 'greater-restoration': 'üstün yenilenme', guidance: 'rehberlik/yol gösterme', 'guiding-bolt': 'yol gösteren ışın/kılavuz ok', 'gust-of-wind': 'rüzgar esintisi',
  harm: 'zarar', haste: 'hız/hızlandırma', heal: 'şifa', 'healing-word': 'şifa sözü/iyileştirme sözü', 'heat-metal': 'metali ısıt', 'hellish-rebuke': 'cehennem azarı', heroism: 'kahramanlık', hex: 'uğursuzluk/nazar',
  'hideous-laughter': 'korkunç kahkaha', 'hold-monster': 'canavar tut/canavarı durdur', 'hold-person': 'kişi tut/kişiyi durdur', 'holy-aura': 'kutsal hale', 'hunters-mark': 'avcının işareti', 'hypnotic-pattern': 'hipnotik desen', 'ice-storm': 'buz fırtınası',
  identify: 'tanımla/eşya tanıma', 'incendiary-cloud': 'yakıcı bulut', 'inflict-wounds': 'yara aç', 'insect-plague': 'böcek istilası', invisibility: 'görünmezlik', jump: 'zıplama', knock: 'kilit aç/açıl', 'lesser-restoration': 'küçük yenilenme',
  levitate: 'havada süzül/havalan', light: 'ışık', 'lightning-bolt': 'yıldırım/şimşek', 'locate-object': 'nesne bul', longstrider: 'uzun adım', 'mage-armor': 'büyücü zırhı', 'mage-hand': 'büyücü eli', 'magic-circle': 'büyü çemberi',
  'magic-missile': 'sihirli füze/büyülü mermi/büyülü ok', 'magic-weapon': 'büyülü silah', 'mass-cure-wounds': 'toplu yara iyileştirme', 'mass-healing-word': 'toplu şifa sözü', maze: 'labirent', mending: 'onarma', message: 'mesaj/fısıltı',
  'meteor-swarm': 'meteor yağmuru', 'mind-blank': 'boş zihin', 'minor-illusion': 'küçük yanılsama/küçük illüzyon', 'mirror-image': 'ayna görüntüsü', 'misty-step': 'sisli adım', moonbeam: 'ay ışını', 'pass-without-trace': 'iz bırakmadan geç', 'phantasmal-killer': 'hayali katil',
  'plane-shift': 'düzlem değiştir', 'poison-spray': 'zehir püskürtme', polymorph: 'biçim değiştirme/şekil değiştir', 'power-word-heal': 'güç sözü şifa', 'power-word-kill': 'güç sözü öldür', 'power-word-stun': 'güç sözü sersemlet', 'prayer-of-healing': 'şifa duası',
  prestidigitation: 'hokkabazlık/el çabukluğu', 'prismatic-spray': 'prizmatik püskürtme', 'prismatic-wall': 'prizmatik duvar', 'produce-flame': 'alev yarat', 'protection-from-energy': 'enerjiden korunma', 'protection-from-evil-and-good': 'iyilik ve kötülükten korunma',
  'protection-from-poison': 'zehirden korunma', 'raise-dead': 'ölüyü dirilt', 'ray-of-enfeeblement': 'zayıflatma ışını', 'ray-of-frost': 'ayaz ışını/buz ışını', 'ray-of-sickness': 'hastalık ışını', regenerate: 'yenilenme', 'remove-curse': 'lanet kaldır', resistance: 'direnç',
  resurrection: 'diriliş', 'reverse-gravity': 'yer çekimini tersine çevir', revivify: 'hayata döndür/canlandır', 'sacred-flame': 'kutsal alev', sanctuary: 'sığınak', 'scorching-ray': 'kavurucu ışın', scrying: 'uzaktan izleme', 'see-invisibility': 'görünmezi gör', sending: 'haber gönder',
  shapechange: 'biçim değiştirme/şekil değiştir', shatter: 'parçalama/tuzla buz', shield: 'kalkan', 'shield-of-faith': 'inanç kalkanı', shillelagh: 'sihirli sopa', 'shocking-grasp': 'çarpan dokunuş/elektrikli kavrayış', silence: 'sessizlik', 'silent-image': 'sessiz görüntü',
  'sleet-storm': 'karla karışık yağmur fırtınası', sleep: 'uyku', slow: 'yavaşlat', 'spare-the-dying': 'ölmekte olanı kurtar', 'speak-with-animals': 'hayvanlarla konuş', 'speak-with-dead': 'ölülerle konuş', 'spider-climb': 'örümcek tırmanışı', 'spike-growth': 'diken tarlası',
  'spirit-guardians': 'ruh muhafızlar/koruyucu ruhlar', 'spiritual-weapon': 'ruhani silah', 'stinking-cloud': 'kokuşmuş bulut/pis kokulu bulut', stoneskin: 'taş deri', suggestion: 'telkin', sunbeam: 'güneş ışını', sunburst: 'güneş patlaması', telekinesis: 'telekinezi', teleport: 'ışınlanma',
  thunderwave: 'gök gürültüsü dalgası/gürleme dalgası', 'time-stop': 'zamanı durdur', tongues: 'diller', 'true-resurrection': 'gerçek diriliş', 'true-seeing': 'gerçek görüş', 'true-strike': 'gerçek vuruş/isabetli vuruş', 'vampiric-touch': 'vampir dokunuşu', 'vicious-mockery': 'acımasız alay',
  'wall-of-fire': 'ateş duvarı/alev duvarı', 'wall-of-force': 'kuvvet duvarı', 'wall-of-ice': 'buz duvarı', 'wall-of-stone': 'taş duvar', 'wall-of-thorns': 'diken duvarı', 'warding-bond': 'koruyucu bağ', 'water-breathing': 'su altında nefes', 'water-walk': 'su üstünde yürüme',
  web: 'ağ/örümcek ağı', 'wind-wall': 'rüzgar duvarı', wish: 'dilek', 'word-of-recall': 'geri çağırma sözü',
};

const FOLDED: Readonly<Record<string, string>> = { ı: 'i', ş: 's', ğ: 'g', ç: 'c', ö: 'o', ü: 'u' };

/** For comparing what was typed: no case, no punctuation, no marks on the letters; "hunter's" finds "Hunter’s Mark". */
export const plain = (text: string): string =>
  text
    .toLocaleLowerCase('tr')
    .replace(/[ışğçöü]/g, (letter) => FOLDED[letter]!)
    .normalize('NFD')
    .replace(/[^a-z0-9]+/g, '');

export const nameHas = (name: string, typed: string): boolean => plain(name).includes(plain(typed));

/** Whether what was typed means this spell, by its name or by what a Turkish player would call it. */
export function spellHas({ index, name }: { index: string; name: string }, typed: string): boolean {
  return nameHas(name, typed) || (currentLanguage() === 'tr' && (TURKISH[index]?.split('/').some((other) => nameHas(other, typed)) ?? false));
}
