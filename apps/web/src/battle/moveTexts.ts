import { currentLanguage, t } from '../i18n.ts';

/** Which text to look up for a move; `item` is a weapon or something from the pack. */
export type MoveText = { table: 'spell' | 'item' | 'feature' | 'action'; key: string };

/** What the rule data has no text of its own for: the actions, some uses of a feature, the potions. */
const OWN: Readonly<Record<string, string>> = {
  dash: t('Bu tur hızın kadar daha yürüyebilirsin.'),
  disengage: t('Bu tur düşmanların yanından ayrılman Opportunity Attack’a yol açmaz.'),
  dodge: t('Sıradaki turuna kadar sana yapılan saldırılar Disadvantage ile atılır, sen de Dexterity save’lerini Advantage ile atarsın.'),
  hide: t('Düşmanlara karşı Three-Quarters ya da Total Cover arkasında ya da karanlıkta olmalısın. DC 15 Dexterity (Stealth) check atarsın. Başarırsan Invisible sayılırsın: saldırın Advantage ile atılır, sana yapılanlar Disadvantage ile. Saldırınca, bulununca ya da açıkta kalınca biter.'),
  search: t('Saklanan düşmanları ararsın: Wisdom (Perception) check atarsın. Toplamın bir düşmanın saklanırken attığı Stealth toplamına ulaşırsa onu bulursun ve artık gizli sayılmaz.'),
  help: t('Bir düşmanın dikkatini dağıtır, düşen bir dostunu ayakta tutmaya çalışır ya da tutulan birine yardım edersin.'),
  mount: t('Yanındaki bineğine binersin; Speed’inin yarısını harcar. Binekteyken onun hareketiyle gidersin.'),
  dismount: t('Bineğinin yanındaki boş bir yere inersin; Speed’inin yarısını harcar.'),
  'drop-concentration': t('Tuttuğun büyü hemen biter. Action harcamaz.'),
  'drop-blast': t('Bekleyen ateş boncuğu hemen patlar: 20 ft içindekiler, dostların da, Dexterity save atar. Action harcamaz.'),
  'mount-dash': t('Bineğin kendi Action’ını harcar ve bu tur hızı kadar daha gider.'),
  'mount-disengage': t('Bineğin kendi Action’ını harcar; bu tur düşmanların yanından ayrılması Opportunity Attack’a yol açmaz.'),
  'mount-dodge': t('Bineğin kendi Action’ını harcar; sıradaki turuna kadar ona yapılan saldırılar Disadvantage ile atılır.'),
  grapple: t('Seni tutan yaratıktan kurtulmayı denersin.'),
  net: t('Üstündeki ağdan kurtulmayı denersin.'),
  burning: t('Yere yatıp üstündeki ateşi söndürürsün.'),
  unarmed: t('Yumruk, tekme ya da kafa darbesi. Hasar yerine hedefi tutmayı (Grapple) ya da itmeyi (Shove) de seçebilirsin.'),
  'divine-spark': t('30 ft içindeki bir yaratığı iyileştirirsin ya da ona Constitution save attırıp Necrotic ya da Radiant hasar verirsin. 1 Channel Divinity harcar.'),
  'turn-undead': t('30 ft içindeki Undead yaratıklar Wisdom save atar. Başarısız olan 1 dakika boyunca Frightened ve Incapacitated olur, senden kaçar. 1 Channel Divinity harcar.'),
  'divine-sense': t('60 ft içindeki Celestial, Fiend ve Undead yaratıkların yerini ve türünü bilirsin. 1 Channel Divinity harcar.'),
  'patient-defense': t('Disengage yaparsın. 1 Focus Point harcarsan aynı anda Dodge da yaparsın.'),
  'step-of-the-wind': t('Dash yaparsın. 1 Focus Point harcarsan aynı anda Disengage de yaparsın.'),
  'breath-weapon': t('Atalarının nefesini üflersin: Cone ya da Line içindeki herkes Dexterity save atar, başaran yarım hasar alır.'),
  'clouds-jaunt': t('30 ft içinde gördüğün boş bir yere ışınlanırsın.'),
  'beasts-strike': t('Yoldaşına Beast’s Strike yaptırırsın.'),
  'psychic-teleportation': t('Bir Psionic Energy Die atarsın ve zardaki her sayı için 10 ft uzağa kadar gördüğün boş bir yere ışınlanırsın.'),
  'battle-medic': t('Healer’s Kit’in bir kullanımını harcar; hedef bir Hit Point Die atıp iyileşir.'),
  'telekinetic-shove': t('30 ft içinde gördüğün bir yaratık Strength save atar. Başarısız olursa onu 5 ft çeker ya da itersin.'),
  'potion-of-heroism': t('İçen 10 Temporary Hit Points alır ve Bless etkisine girer.'),
  'potion-of-speed': t('İçen 1 dakika boyunca Haste etkisine girer.'),
  'potion-of-invulnerability': t('İçen 1 dakika boyunca bütün hasara karşı Resistance kazanır.'),
  'potion-of-resistance': t('İçen, zarla belirlenen bir hasar türüne karşı Resistance kazanır.'),
  'potion-of-invisibility': t('İçen Invisible olur. Saldırınca ya da büyü yapınca biter.'),
  'potion-of-flying': t('İçen, yürüme hızı kadar uçabilir.'),
  'potion-of-poison': t('Zehirdir: içen hasar alır, save’de başarısız olursa Poisoned olur.'),
  'potion-of-vitality': t('Poisoned durumunu kaldırır.'),
  'elixir-of-health': t('Blinded, Deafened, Paralyzed ve Poisoned durumlarını kaldırır.'),
  goodberry: t('Yiyen 1 Hit Point kazanır. Kalan meyveler gece yarısı bozulur.'),
  antitoxin: t('Zehirlenmeye karşı save’lerini Advantage ile atarsın.'),
  'poison-basic': t('Silahına sürersin: 1 dakika içinde Piercing ya da Slashing hasar veren ilk isabetin 1d4 Poison hasar ekler.'),
  'light-source': t('Yakarsın ya da söndürürsün. Işığı seninle gelir; karanlıkta kalan düşmanları partine gösterir.'),
  acid: t('Bir yaratığa fırlatırsın. Dexterity save’de başarısız olursa Acid hasar alır.'),
  'alchemists-fire': t('Bir yaratığa fırlatırsın. Dexterity save’de başarısız olursa Fire hasar alır ve ateşi söndürene kadar her turunun başında yanar.'),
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
  return { spell: spells as Table, item: { ...equipment, ...magicItems } as Table, feature: { ...core.feats, ...features.features, ...features.traits, ...features.options } as Table, surge: features['wild-magic-surge'] as Table };
};
let texts: ReturnType<typeof load> | undefined;

/** Features are filed under their class: "rage" is "barbarian-rage", and not "barbarian-relentless-rage". */
const featureText = (table: Table, key: string): string | undefined =>
  table[key] ?? table[Object.keys(table).filter((id) => id.endsWith(`-${key}`)).sort((a, b) => a.length - b.length)[0] ?? ''];

/** What a row of the Wild Magic Surge table does. */
export const surgeText = async (surge: string): Promise<string | null> => (await (texts ??= load())).surge[surge] ?? null;

/** What a move does, in the table's language; null when nothing is written about it. */
export async function moveText({ table, key }: MoveText): Promise<string | null> {
  const healing = HEALING[key];
  if (healing) return t('İçen {dice} Hit Points kazanır. Kendin içebilir ya da 5 ft içindeki bir dostuna verebilirsin.', { dice: healing });
  // Goodberry is also the spell that makes the berries, which has its own text.
  const own = table === 'spell' ? undefined : OWN[key.startsWith('unarmed') ? 'unarmed' : key];
  if (own || table === 'action') return own ?? null;
  const all = await (texts ??= load());
  if (table === 'feature' && !AS_SPELLS.has(key)) return featureText(all.feature, key) ?? null;
  return all[table === 'item' ? 'item' : 'spell'][key] ?? null;
}
