import { currentLanguage, t } from '../i18n.ts';
import { termName } from '../labels.ts';
import { stateTexts } from './looks/states.ts';

/** Which text to look up for a move; `item` is a weapon or something from the pack, `term` a name as the fight log writes it. */
export type MoveText = { table: 'spell' | 'item' | 'feature' | 'action' | 'term'; key: string; /** Features that change it: their words follow. */ also?: readonly string[] };

/** What the rule data has no text of its own for: the actions, some uses of a feature, the potions. */
const OWN: Readonly<Record<string, string>> = {
  dash: t('Bu tur hızın kadar daha yürüyebilirsin.'),
  disengage: t('Bu tur düşmanların yanından ayrılman Fırsat Saldırısına yol açmaz.'),
  dodge: t('Sıradaki turuna kadar sana yapılan saldırılar Dezavantajla atılır, sen de Çeviklik Kurtarma Atışlarını Avantajla atarsın.'),
  hide: t('Düşmanlara karşı Dörtte Üç ya da Tam Siper arkasında ya da karanlıkta olmalısın. Zorluk Derecesi 15 Çeviklik (Gizlilik) Denemesi yaparsın. Başarırsan Görünmez sayılırsın: saldırın Avantajla atılır, sana yapılanlar Dezavantajla. Saldırınca, bulununca ya da açıkta kalınca biter.'),
  search: t('Saklanan düşmanları ararsın: İrfan (Tespit) Denemesi yaparsın. Toplamın bir düşmanın saklanırken attığı Gizlilik toplamına ulaşırsa onu bulursun ve artık gizli sayılmaz.'),
  help: t('Bir düşmanın dikkatini dağıtır, düşen bir dostunu ayakta tutmaya çalışır ya da tutulan birine yardım edersin.'),
  ready: t('Bir şey olunca yapacağın hamleyi şimdiden söylersin (“kapı açılırsa ok atarım”). Aksiyonunu harcar, hamleyi o an Reaksiyonunla yaparsın.'),
  'hold-back': t('Bir saldırıyı ya da büyüyü bekletirsin; Aksiyonunu şimdi harcar. Seçtiğin an gelince sana sorulur: kullanırsan Reaksiyonun gider. Sıradaki turun başlayana kadar o an gelmezse boşa gider. Extra Attack burada işlemez, tek saldırı yaparsın.'),
  influence: t('Bir yaratığı ikna etmeye, korkutmaya ya da kandırmaya çalışırsın. GM uygun görürse Karizma Denemesi ister.'),
  'keep-rage': t('Rage’in sürüyor. Bir düşmana saldırı atışı yapman onu kendiliğinden uzatır, ıskalasan da; o zaman buna gerek kalmaz. Saldırmayacağın bir turda Bonus Aksiyonunla uzatırsın. Rage hakkı harcamaz.'),
  mount: t('Yanındaki bineğine binersin; Hareket Hızının yarısını harcar. Binekteyken onun hareketiyle gidersin.'),
  dismount: t('Bineğinin yanındaki boş bir yere inersin; Hareket Hızının yarısını harcar.'),
  'drop-concentration': t('Tuttuğun büyü hemen biter. Aksiyon harcamaz.'),
  'drop-blast': t('Bekleyen ateş boncuğu hemen patlar: 20 ft içindekiler, dostların da, Çeviklik Kurtarma Atışı yapar. Aksiyon harcamaz.'),
  'mount-dash': t('Bineğin kendi Aksiyonunu harcar ve bu tur hızı kadar daha gider.'),
  'mount-disengage': t('Bineğin kendi Aksiyonunu harcar; bu tur düşmanların yanından ayrılması Fırsat Saldırısına yol açmaz.'),
  'mount-dodge': t('Bineğin kendi Aksiyonunu harcar; sıradaki turuna kadar ona yapılan saldırılar Dezavantajla atılır.'),
  grapple: t('Seni tutan yaratıktan kurtulmayı denersin.'),
  net: t('Üstündeki ağdan kurtulmayı denersin.'),
  bonds: t('Seni tutan büyüden kurtulmak için büyünün Zorluk Derecesine karşı Atletizm zarı atarsın.'),
  burning: t('Yere yatıp üstündeki ateşi söndürürsün.'),
  unarmed: t('Yumruk, tekme ya da kafa darbesi. Hasar yerine hedefi tutmayı (Grapple) ya da itmeyi (Shove) de seçebilirsin.'),
  'divine-spark': t('30 ft içindeki bir yaratığı iyileştirirsin ya da ona Dayanıklılık Kurtarma Atışı yaptırıp Çürüme ya da Işıltı hasarı verirsin. 1 Channel Divinity harcar.'),
  'turn-undead': t('30 ft içindeki hortlak (Undead) yaratıklar İrfan Kurtarma Atışı yapar. Başarısız olan 1 dakika boyunca Korkmuş ve Etkisiz olur, senden kaçar. 1 Channel Divinity harcar.'),
  'divine-sense': t('60 ft içindeki semavi varlık (Celestial), iblis (Fiend) ve hortlak (Undead) yaratıkların yerini ve türünü bilirsin. 1 Channel Divinity harcar.'),
  'patient-defense': t('Geri Çekilme yaparsın. 1 Focus Point harcarsan aynı anda Sakınma da yaparsın.'),
  'step-of-the-wind': t('Depar yaparsın. 1 Focus Point harcarsan aynı anda Geri Çekilme de yaparsın.'),
  'breath-weapon': t('Atalarının nefesini üflersin: Koni ya da Hat içindeki herkes Çeviklik Kurtarma Atışı yapar, başaran yarım hasar alır.'),
  'clouds-jaunt': t('30 ft içinde gördüğün boş bir yere ışınlanırsın.'),
  'beasts-strike': t('Yoldaşına Beast’s Strike yaptırırsın.'),
  'beast-walk': t('Yoldaşın kendi Hareket Hızıyla yürür; sen Aksiyon harcamazsın. Düşmanların yanından ayrılması Fırsat Saldırısına yol açabilir.'),
  'psychic-teleportation': t('Bir Psionic Energy Die atarsın ve zardaki her sayı için 10 ft uzağa kadar gördüğün boş bir yere ışınlanırsın.'),
  'battle-medic': t('Healer’s Kit’in bir kullanımını harcar; hedef bir Sağlık Zarı atıp iyileşir.'),
  'telekinetic-shove': t('30 ft içinde gördüğün bir yaratık Kuvvet Kurtarma Atışı yapar. Başarısız olursa onu 5 ft çeker ya da itersin.'),
  'potion-of-heroism': t('İçen 10 Geçici Sağlık Puanı alır ve Bless etkisine girer.'),
  'potion-of-speed': t('İçen 1 dakika boyunca Haste etkisine girer.'),
  'potion-of-invulnerability': t('İçen 1 dakika boyunca bütün hasara karşı Direnç kazanır.'),
  'potion-of-resistance': t('İçen, zarla belirlenen bir hasar türüne karşı Direnç kazanır.'),
  'potion-of-invisibility': t('İçen Görünmez olur. Saldırınca ya da büyü yapınca biter.'),
  'potion-of-flying': t('İçen, yürüme hızı kadar uçabilir.'),
  'potion-of-poison': t('Zehirdir: içen hasar alır, Kurtarma Atışında başarısız olursa Zehirlenmiş olur.'),
  'potion-of-vitality': t('Zehirlenmiş durumunu kaldırır.'),
  'elixir-of-health': t('Kör, Sağır, Felç ve Zehirlenmiş durumlarını kaldırır.'),
  goodberry: t('Yiyen 1 Sağlık Puanı kazanır. Kalan meyveler gece yarısı bozulur.'),
  antitoxin: t('Zehirlenmeye karşı Kurtarma Atışlarını Avantajla atarsın.'),
  'poison-basic': t('Silahına sürersin: 1 dakika içinde Delme ya da Kesme hasarı veren ilk isabetin 1d4 Zehir hasarı ekler.'),
  'light-source': t('Yakarsın ya da söndürürsün. Işığı seninle gelir; karanlıkta kalan düşmanları partine gösterir.'),
  acid: t('Bir yaratığa fırlatırsın. Çeviklik Kurtarma Atışında başarısız olursa Asit hasarı alır.'),
  'alchemists-fire': t('Bir yaratığa fırlatırsın. Çeviklik Kurtarma Atışında başarısız olursa Ateş hasarı alır ve ateşi söndürene kadar her turunun başında yanar.'),
};
/** The dice stand in the text: outside a fight nothing else says them. */
const HEALING: Readonly<Record<string, string>> = { 'potion-of-healing': '2d4+2', 'potion-of-healing-greater': '4d4+4', 'potion-of-healing-superior': '8d4+8', 'potion-of-healing-supreme': '10d4+20' };

/** Features that are a spell under another name. */
const AS_SPELLS: ReadonlySet<string> = new Set(['spiritual-weapon', 'dragons-breath']);

type Table = Readonly<Record<string, string>>;
/** The rule texts are large, so they come with the first move somebody asks about. */
const load = async () => {
  const [{ default: spells }, { default: equipment }, { default: magicItems }, { default: features }, { default: core }] = await (currentLanguage() === 'en'
    ? Promise.all([import('@dnd/srd-data/en/spells.json'), import('@dnd/srd-data/en/equipment.json'), import('@dnd/srd-data/en/magic-items.json'), import('@dnd/srd-data/en/features.json'), import('@dnd/srd-data/en/core.json')])
    : Promise.all([import('@dnd/srd-data/tr/spells.json'), import('@dnd/srd-data/tr/equipment.json'), import('@dnd/srd-data/tr/magic-items.json'), import('@dnd/srd-data/tr/features.json'), import('@dnd/srd-data/tr/core.json')]));
  return { spell: spells as Table, item: { ...equipment, ...magicItems } as Table, feature: { ...core.feats, ...features.features, ...features.traits, ...features.options } as Table, surge: features['wild-magic-surge'] as Table, core };
};
let texts: ReturnType<typeof load> | undefined;

/** Features are filed under their class: "rage" is "barbarian-rage", and not "barbarian-relentless-rage". */
const featureText = (table: Table, key: string): string | undefined =>
  table[key] ?? table[Object.keys(table).filter((id) => id.endsWith(`-${key}`)).sort((a, b) => a.length - b.length)[0] ?? ''];

/** "Hunter’s Mark" is filed under "hunters-mark", "Exhaustion 2" under "exhaustion". */
const indexOf = (name: string): string => name.toLowerCase().replace(/ \d+$/, '').replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Names in the fight log that are a part of something: what that is filed under says what they do. */
const PART_OF: Readonly<Record<string, string>> = {
  'agile-strikes': 'dance-dazzling-footwork',
  chalice: 'starry-form',
  'divine-strike': 'blessed-strikes',
  'dreadful-step': 'steps-of-the-fey',
  'dreadful-strike': 'dread-ambusher',
  'energy-redirection': 'boon-of-energy-resistance',
  enlarge: 'enlarge-reduce',
  'escape-the-horde': 'defensive-tactics',
  'flurry-of-blows': 'monks-focus',
  'forceful-blow': 'brutal-strike',
  'hamstring-blow': 'brutal-strike',
  'homing-strikes': 'soul-blades',
  'improve-fate': 'boon-of-fate',
  'inner-radiance': 'celestial-revelation',
  'interpose-shield': 'shield-master',
  'knock-out': 'devious-strikes',
  'luminous-arrow': 'starry-form',
  'lunar-radiance': 'lunar-form',
  'multiattack-defense': 'defensive-tactics',
  'necrotic-shroud': 'celestial-revelation',
  obscure: 'devious-strikes',
  oil: 'oiled',
  'overwhelming-strike': 'boon-of-irresistible-offense',
  'potent-spellcasting': 'blessed-strikes',
  'primal-strike': 'elemental-fury',
  'protective-field': 'psi-warrior-psionic-power',
  'psi-powered-leap': 'psi-warrior-telekinetic-adept',
  'psionic-strike': 'psi-warrior-psionic-power',
  reduce: 'enlarge-reduce',
  'shield-bash': 'shield-master',
  'staggering-blow': 'improved-brutal-strike-1',
  'sundering-blow': 'improved-brutal-strike-1',
  'telekinetic-movement': 'psi-warrior-psionic-power',
  'telekinetic-thrust': 'psi-warrior-telekinetic-adept',
  'unerring-strike': 'glory-living-legend',
};

/** Words of the fight log that the rule data has no text for: rules without a feature, and the traits of monsters. */
const TERMS: Readonly<Record<string, string>> = {
  fall: t('Her 10 ft’lik düşüş 1d6 Ezme hasarı verir, en çok 20d6. Hasar alan Düşmüş olur.'),
  'pack-tactics': t('Bir dostu hedefin 5 ft yakınındaysa yaratık ona Avantajla saldırır.'),
  'magic-resistance': t('Yaratık büyülere karşı Kurtarma Atışlarını Avantajla atar.'),
  'legendary-resistance': t('Yaratık başaramadığı bir Kurtarma Atışını başarmış sayabilir. Günde birkaç kez kullanır.'),
  'undead-fortitude': t('0 Sağlık Puanına düşecekken Dayanıklılık Kurtarma Atışı yapar; başarırsa 1 Sağlık Puanında kalır.'),
  regeneration: t('Yaratık her turunun başında Sağlık Puanı kazanır.'),
};

/** What a name in the fight log stands for: a weapon mastery, a condition, a word of the rules, a spell, what lasts on a creature, or a feature. */
async function termText(name: string): Promise<string | null> {
  const [{ core, spell, feature }, states] = await Promise.all([(texts ??= load()), stateTexts()]);
  const own = indexOf(name);
  const key = PART_OF[own] ?? own;
  const masteries: Table = core['weapon-masteries'];
  const conditions: Table = core.conditions;
  const terms: Table = core.terms;
  const lineages: Table = core.lineages;
  // "Slow" is the spell; what the mastery of that name does is told as "Slowed".
  return (key === 'slow' ? undefined : masteries[key]) ?? conditions[key] ?? TERMS[key] ?? terms[name] ?? spell[key] ?? states[key] ?? featureText(feature, key) ?? featureText(lineages, key) ?? (AS_MOVES.has(key) ? OWN[key] : undefined) ?? null;
}

/** Moves whose own text also says what the log means by their name. */
const AS_MOVES: ReadonlySet<string> = new Set(['battle-medic', 'beast-walk', 'beasts-strike', 'breath-weapon', 'divine-sense', 'divine-spark', 'help', 'patient-defense', 'psychic-teleportation', 'step-of-the-wind', 'telekinetic-shove', 'turn-undead']);

/** What a row of the Wild Magic Surge table does. */
export const surgeText = async (surge: string): Promise<string | null> => (await (texts ??= load())).surge[surge] ?? null;

/** What a move does, in the table's language; null when nothing is written about it. */
export async function moveText({ also = [], ...of }: MoveText): Promise<string | null> {
  const [text, ...more] = await Promise.all([ownText(of), ...also.map((key) => ownText({ table: 'feature', key }))]);
  if (!text) return text ?? null;
  return [text, ...also.flatMap((key, index) => (more[index] ? [`${termName(key)}: ${more[index]}`] : []))].join('\n');
}

async function ownText({ table, key }: MoveText): Promise<string | null> {
  if (table === 'term') return termText(key);
  const healing = HEALING[key];
  if (healing) return t('İçen {dice} Sağlık Puanı kazanır. Kendin içebilir ya da 5 ft içindeki bir dostuna verebilirsin.', { dice: healing });
  // Goodberry is also the spell that makes the berries, which has its own text.
  // A Net in the pack is thrown; the action by that name gets out of one.
  const own = table === 'spell' || (table === 'item' && key === 'net') ? undefined : OWN[key.startsWith('unarmed') ? 'unarmed' : key];
  if (own || table === 'action') return own ?? null;
  const all = await (texts ??= load());
  if (table === 'feature' && !AS_SPELLS.has(key)) return featureText(all.feature, key) ?? null;
  return all[table === 'item' ? 'item' : 'spell'][key] ?? null;
}
