import type { BuildIssue } from '@dnd/shared';
import { currentLanguage, t } from '../i18n.ts';

/** The rule texts in the table's language; each is a large file, so only that language is loaded. */
const [{ default: core }, { default: equipment }, { default: features }, { default: monsters }, { default: spells }] = await (currentLanguage() === 'en'
  ? Promise.all([
      import('@dnd/srd-data/en/core.json'),
      import('@dnd/srd-data/en/equipment.json'),
      import('@dnd/srd-data/en/features.json'),
      import('@dnd/srd-data/en/monsters.json'),
      import('@dnd/srd-data/en/spells.json'),
    ])
  : Promise.all([
      import('@dnd/srd-data/tr/core.json'),
      import('@dnd/srd-data/tr/equipment.json'),
      import('@dnd/srd-data/tr/features.json'),
      import('@dnd/srd-data/tr/monsters.json'),
      import('@dnd/srd-data/tr/spells.json'),
    ]));

type Texts = Readonly<Record<string, string>>;

function lookup(table: unknown, key: string | undefined): string | null {
  return (key && (table as Texts)[key]) || null;
}

/** Descriptions from the SRD data package. The names themselves stay English. */
export const describe = {
  ability: (id: string) => lookup(core.abilities, id),
  skill: (id: string) => lookup(core.skills, id),
  cls: (id: string) => lookup(core.classes, id),
  subclass: (id: string) => lookup(core.subclasses, id),
  species: (id: string) => lookup(core.species, id),
  lineage: (id: string) => lookup(core.lineages, id),
  background: (id: string) => lookup(core.backgrounds, id),
  feat: (id: string) => lookup(core.feats, id),
  mastery: (id: string | null | undefined) => lookup(core['weapon-masteries'], id ?? undefined),
  trait: (id: string) => lookup(features.traits, id),
  spell: (index: string) => lookup(spells, index),
  item: (index: string) => lookup(equipment, index),
  /** A class or subclass feature, by the SRD index the server files it under. */
  feature: (srdIndex: string | undefined) => lookup(features.features, srdIndex),
  /** One option of a feature, such as a Metamagic or an Eldritch Invocation. */
  option: (id: string) => lookup(features.options, id),
  monster: (index: string) => lookup(monsters, index),
};

const count = (issue: BuildIssue) => issue.message.match(/\d+/)?.[0] ?? '';

const savant = (school: string) => (issue: BuildIssue) => t('{school} Savant için spellbook’ta en az {issue} {school} büyüsü olmalı.', { school, issue: count(issue) });

/** What a build still lacks, in the table's language. Codes this table does not know keep the server's wording. */
const ISSUES: Readonly<Record<string, (issue: BuildIssue) => string>> = {
  'pick-class': () => t('Bir class seç.'),
  'pick-species': () => t('Bir species seç.'),
  'pick-background': () => t('Bir background seç.'),
  'name-length': () => t('Karakterine bir ad ver.'),
  'level-range': () => t('Bu seviye seçilemiyor.'),
  size: () => t('Bir boy (size) seç.'),
  'lineage-missing': () => t('Bir soy seç.'),
  'species-skill': () => t('Species için bir skill seç.'),
  'species-ability': () => t('Species büyüleri için Intelligence, Wisdom ya da Charisma seç.'),
  'abilities-missing': () => t('Altı ability’nin de puanını belirle.'),
  'not-standard-array': () => t('Standard Array’deki her sayıyı bir kez kullan.'),
  'point-buy-range': () => t('Point Buy puanları 8 ile 15 arasında olmalı.'),
  'point-buy-budget': () => t('Puanların toplam maliyeti bütçeyi aşıyor.'),
  'rolled-range': () => t('Zarla gelen puanlar 3 ile 18 arasında olmalı.'),
  'increase-ability': () => t('Yalnızca background’un verdiği üç ability artırılabilir.'),
  'increase-pattern': () => t('Bir ability’yi 2, birini 1 artır; ya da üçünü birer artır.'),
  'increase-cap': () => t('Bir ability puanı 20’yi geçemez.'),
  'class-skills': (issue) => t('{issue} farklı class skill seç.', { issue: count(issue) }),
  'skill-duplicate': () => t('Bu skill zaten başka bir kaynaktan geliyor; başka bir skill seç.'),
  expertise: (issue) => t('Proficient olduğun {issue} skill için Expertise seç.', { issue: count(issue) || t('iki') }),
  scholar: () => t('Scholar için proficient olduğun bir bilgi skill’i seç.'),
  'fighting-style': () => t('Bir Fighting Style seç.'),
  'divine-order': () => t('Bir Divine Order seç.'),
  'mastery-count': (issue) => t('Weapon Mastery için {issue} farklı silah seç.', { issue: count(issue) }),
  'mastery-proficiency': () => t('Weapon Mastery yalnızca kullanmayı bildiğin silahlarla seçilir.'),
  languages: (issue) => t('Common dışında {issue} farklı dil seç.', { issue: count(issue) }),
  cantrips: (issue) => t('{issue} farklı cantrip seç.', { issue: count(issue) }),
  spellbook: (issue) => t('Spellbook’a {issue} farklı büyü yaz.', { issue: count(issue) }),
  'spellbook-level': () => t('Spellbook’ta en çok dört tane 2. seviye büyü olabilir.'),
  'evocation-savant': savant('Evocation'),
  'abjuration-savant': savant('Abjuration'),
  'divination-savant': savant('Divination'),
  'illusion-savant': savant('Illusion'),
  'primal-companion': () => t('Bir Primal Companion seç.'),
  'prepared-spellbook': () => t('Hazırladığın büyüler spellbook’unda olmalı.'),
  prepared: (issue) => t('{issue} farklı büyü hazırla.', { issue: count(issue) }),
  'prepared-always': () => t('Zaten her zaman hazır olan büyülerin yerine başkalarını seç.'),
  'feat-missing': () => t('Feat’in seçeneklerini tamamla.'),
  'feat-count': (issue) => t('{issue} feat seç ve seçeneklerini tamamla.', { issue: count(issue) }),
  'asi-pattern': () => t('Ability Score Improvement: bir ability’yi 2 ya da iki ability’yi birer artır.'),
  'asi-cap': () => t('Bir feat ability puanını 20’nin, Epic Boon 30’un üstüne çıkaramaz.'),
  'feat-ability': () => t('Feat’in hangi ability’yi artıracağını seç.'),
  'feat-damage-type': () => t('Feat’in hasar türünü tamamla; daha önce seçtiğin ya da aynı tür iki kez olmaz.'),
  'feat-skill': () => t('Skill Expert için henüz proficient olmadığın bir skill seç.'),
  'feat-expertise': () => t('Feat için, proficient olduğun ama Expertise’in olmayan bir skill seç.'),
  'feat-spell': () => t('Feat için, henüz bilmediğin bir 1. seviye büyü seç.'),
  'musician-instruments': () => t('Musician için üç farklı enstrüman seç.'),
  'crafter-tools': () => t('Crafter için üç farklı Artisan’s Tools seç.'),
  'background-tool': () => t('Background’unun aletini seç.'),
  'feat-prerequisite': () => t('Bu feat’in ön koşulunu karşılamıyorsun.'),
  'subclass-missing': () => t('Bir subclass seç.'),
  'blessed-strikes': () => t('Blessed Strikes için bir seçenek seç.'),
  'initiate-duplicate': () => t('Magic Initiate’ın verdiği bir büyüyü ayrıca seçmişsin; listelerden birinde başka bir büyü seç.'),
  'mastery-weapon': () => t('Weapon Mastery için mastery özelliği olan silahlar seç.'),
  'primal-knowledge': () => t('Primal Knowledge için Barbarian listesinden, henüz proficient olmadığın bir skill seç.'),
  'hunters-prey': () => t('Hunter’s Prey için bir seçenek seç.'),
  'defensive-tactics': () => t('Defensive Tactics için bir seçenek seç.'),
  'spellbook-kept': () => t('Spellbook’taki büyüler çıkarılamaz; yalnızca yenileri eklenir.'),
  'feat-repeat': () => t('Bu feat zaten sende var; başka bir feat seç.'),
  'skilled-count': () => t('Skilled için üç farklı skill seç.'),
  'skilled-duplicate': () => t('Skilled, henüz proficient olmadığın skill’leri vermeli.'),
  'initiate-repeat': () => t('İkinci Magic Initiate başka bir büyü listesi kullanmalı.'),
  'initiate-ability': () => t('Magic Initiate için Intelligence, Wisdom ya da Charisma seç.'),
  'initiate-cantrips': () => t('Magic Initiate için iki farklı cantrip seç.'),
  'initiate-spell': () => t('Magic Initiate için bir 1. seviye büyü seç.'),
  'class-tools': (issue) => t('{issue} farklı alet seç; background’un verdiği alet sayılmaz.', { issue: count(issue) }),
  'bonus-proficiencies': () => t('Bonus Proficiencies için henüz proficient olmadığın üç skill seç.'),
  'primal-order': () => t('Bir Primal Order seç.'),
  'elemental-fury': () => t('Elemental Fury için bir seçenek seç.'),
  'land-type': () => t('Circle of the Land için bir arazi seç.'),
  'elemental-affinity': () => t('Elemental Affinity için bir hasar türü seç.'),
  'fiendish-resilience': () => t('Fiendish Resilience için bir hasar türü seç.'),
  'wild-shape-count': (issue) => t('Wild Shape için {issue} farklı Beast biçimi seç.', { issue: count(issue) }),
  'wild-shape-form': () => t('Seçtiğin Beast biçimlerinden biri bu seviyede kullanılamaz.'),
  'student-of-war': (issue) => t('Student of War için henüz bilmediğin bir {field} seç.', { field: issue.field === 'bonusTools' ? t('alet') : 'skill' }),
  maneuvers: (issue) => t('{issue} farklı maneuver seç.', { issue: count(issue) }),
  metamagic: (issue) => t('{issue} farklı Metamagic seçeneği seç.', { issue: count(issue) }),
  'magical-discoveries': () => t('Magical Discoveries için Cleric, Druid ya da Wizard listesinden iki büyü seç.'),
  'magical-discoveries-duplicate': () => t('Magical Discoveries, henüz bilmediğin büyüleri vermeli.'),
  'mystic-arcanum': () => t('Mystic Arcanum için bir 6. seviye Warlock büyüsü seç.'),
  'mystic-arcana': () => t('Mystic Arcanum için listedeki her seviyeden bir Warlock büyüsü seç.'),
  'spell-mastery': () => t('Spell Mastery için spellbook’undan bir 1. ve bir 2. seviye büyü seç.'),
  'signature-spells': () => t('Signature Spells için spellbook’undan iki farklı 3. seviye büyü seç.'),
  'invocation-count': (issue) => t('{issue} Eldritch Invocation seç.', { issue: count(issue) }),
  'invocation-level': () => t('Seçtiğin bir Eldritch Invocation daha yüksek bir seviye istiyor.'),
  'invocation-requires': () => t('Seçtiğin bir Eldritch Invocation, başka bir Invocation’ı gerektiriyor.'),
  'invocation-repeat': () => t('Aynı Eldritch Invocation iki kez aynı seçimle alınamaz.'),
  'invocation-cantrip': () => t('Seçtiğin Eldritch Invocation için bildiğin, hasar veren bir cantrip seç.'),
  'invocation-weapon': () => t('Pact of the Blade için bir yakın dövüş silahı seç.'),
  'invocation-tome': () => t('Pact of the Tome için henüz bilmediğin üç cantrip ve iki 1. seviye Ritual büyüsü seç.'),
};

export function issueText(issue: BuildIssue): string {
  return ISSUES[issue.code]?.(issue) ?? issue.message;
}
