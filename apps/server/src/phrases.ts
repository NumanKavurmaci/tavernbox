import { PRISMATIC_COLORS, coinsText, type ConditionSpan, type HelpKind, type ReadyTrigger } from '@dnd/rules-engine';
import { DEFAULT_LANGUAGE, LANGUAGES, ruleName, ruleWord, type Language } from '@dnd/srd-data';
import type { GmTroubleKind } from './gm/trouble.ts';

/** What a Game Master set right in a fight by hand, as the line about it names it. */
interface GmChange {
  hp?: number;
  tempHp?: number;
  addCondition?: string;
  endCondition?: string;
  remove?: true;
  name?: string;
  hpMax?: number;
  ac?: number;
  at?: unknown;
  side?: 'party' | 'enemy' | 'neutral';
  spend?: 'action' | 'bonus';
}
const SMALL_WORDS = new Set(['of', 'the', 'on', 'from', 'and', 'to', 'with']);
/** An index as the name it stands for is printed: "sleight-of-hand" reads "Sleight of Hand". */
export const title = (text: string): string =>
  text
    .split(/[- ]/)
    .map((word, position) => (position > 0 && SMALL_WORDS.has(word) ? word : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(' ');

/**
 * Every sentence the server writes for the players, in each language the game
 * can be played in. Names (spells, classes, monsters, items, features) are
 * English in all of them; the rules terms are the language's own, as its
 * glossary has them and as the screens say them. The Turkish table is the
 * model: another language holds exactly the same entries.
 */

export { DEFAULT_LANGUAGE, LANGUAGES, type Language };

/**
 * The language of this install: GAME_LANGUAGE in .env, Turkish when it is
 * empty. One install plays in one language; it is read when the server starts.
 */
export function installLanguage(env: NodeJS.ProcessEnv = process.env): Language {
  const wanted = env.GAME_LANGUAGE?.trim().toLowerCase();
  if (!wanted) return DEFAULT_LANGUAGE;
  if ((LANGUAGES as readonly string[]).includes(wanted)) return wanted as Language;
  throw new Error(`.env: GAME_LANGUAGE şunlardan biri olmalı: ${LANGUAGES.join(', ')}. Yazılan: "${env.GAME_LANGUAGE}"`);
}

/* ------------------------------ Turkish suffixes ------------------------------ */

const BACK_VOWELS = 'aıouAIOU';
const FRONT_VOWELS = 'eiöüEİÖÜ';
const ROUNDED_VOWELS = 'ouöüOUÖÜ';

/** How the last digit of a number is read, as far as suffixes care: its last vowel and whether it ends in one. */
const DIGIT_SOUND: Readonly<Record<string, string>> = {
  0: 'sıfır', 1: 'bir', 2: 'iki', 3: 'üç', 4: 'dört', 5: 'beş', 6: 'altı', 7: 'yedi', 8: 'sekiz', 9: 'dokuz',
};

type Case = 'dative' | 'accusative' | 'genitive';

/**
 * A name with a Turkish case suffix after an apostrophe: "Goblin 2'ye",
 * "Lira'nın". Vowel harmony follows the spelling, which is how Turkish players
 * write foreign names; a name ending in a number follows how the number is read.
 */
export function withSuffix(name: string, grammaticalCase: Case): string {
  const last = name.trim().slice(-1);
  const sound = DIGIT_SOUND[last] ?? name;
  const letters = [...sound].filter((letter) => /\p{L}/u.test(letter));
  const vowels = letters.filter((letter) => BACK_VOWELS.includes(letter) || FRONT_VOWELS.includes(letter));
  const lastVowel = vowels[vowels.length - 1] ?? 'e';
  const lastLetter = letters[letters.length - 1] ?? 'e';
  const back = BACK_VOWELS.includes(lastVowel);
  const rounded = ROUNDED_VOWELS.includes(lastVowel);
  const endsInVowel = BACK_VOWELS.includes(lastLetter) || FRONT_VOWELS.includes(lastLetter);
  // "-oğlu" is "his son": "Çarkçıoğlu'na", not "Çarkçıoğlu'ya".
  const joint = /oğlu$/.test(name.trim()) ? 'n' : 'y';
  const narrow = back ? (rounded ? 'u' : 'ı') : rounded ? 'ü' : 'i';
  const wide = back ? 'a' : 'e';
  const suffix =
    grammaticalCase === 'dative'
      ? `${endsInVowel ? joint : ''}${wide}`
      : grammaticalCase === 'accusative'
        ? `${endsInVowel ? joint : ''}${narrow}`
        : `${endsInVowel ? 'n' : ''}${narrow}n`;
  return `${name}'${suffix}`;
}

/* ------------------------------ the sentences ------------------------------ */

type DeathSaveResult = 'success' | 'failure' | 'stable' | 'dead' | 'revived';
type AttackResult = 'critical' | 'hit' | 'miss';

/** What an attack roll had to beat, as it follows the roll in the log: ", AC 17, Half Cover". */
const against = (armorClass: number | undefined, cover: string, called: string): string => `${armorClass === undefined ? '' : `, ${called} ${armorClass}`}${cover ? `, ${cover}` : ''}`;
type SpellChange = 'all' | 'one' | undefined;

/** What is added to a die, after the die: " + 1", " - 4", and nothing for nothing. */
const added = (modifier: number): string => (modifier === 0 ? '' : modifier > 0 ? ` + ${modifier}` : ` - ${-modifier}`);

const tr = {
  /** A rules term by its index: a condition, a damage type, an ability, a skill, an action. A name of anything else stays English. */
  term: (index: string): string => ruleName(index, 'tr') ?? title(index),
  /** The same by the word the rules engine says it with: "Half Cover", "Prone". */
  word: (english: string): string => ruleWord(english, 'tr') ?? english,
  /** An ability, by its index, as a saving throw names it. */
  ability: (index: string): string => ruleName(index, 'tr') ?? index.toUpperCase(),
  harm: 'hasar',
  someone: 'Biri',
  and: ' ve ',
  outcome: (success: boolean): string => (success ? 'başarılı' : 'başarısız'),
  automatic: (success: boolean): string => `otomatik ${success ? 'başarılı' : 'başarısız'}`,
  /** Why Exhaustion came: the breath ran out. */
  suffocating: 'nefesi tükendi',
  targets: (names: string): string => ` Hedef: ${names}.`,

  /* the fight log */
  move: (who: string, zone: string, teleport: boolean): string => `${who} "${zone}" bölgesine ${teleport ? 'ışınlanıyor' : 'geçiyor'}.`,
  step: (who: string): string => `${who} yer değiştiriyor.`,
  blink: (who: string): string => `${who} ışınlanıyor.`,
  /** `by`: the feature that did it, where nothing else in the log says so. */
  shift: (who: string, feet: number, pulled: boolean, by?: string): string => `${who} ${feet} ft ${pulled ? 'çekiliyor' : 'itiliyor'}${by ? ` (${by})` : ''}.`,
  fall: (who: string, feet: number): string => `${who} ${feet} ft düşüyor.`,
  engage: (who: string, target: string): string => `${who}, ${target} ile yakın dövüşe giriyor.`,
  withdraw: (who: string, forced: boolean): string => `${who} yakın dövüşten ${forced ? 'itiliyor' : 'çekiliyor'}.`,
  stand: (who: string): string => `${who} ayağa kalkıyor.`,
  escape: (who: string): string => `${who} kurtulmaya çalışıyor.`,
  action: (who: string, action: string, bonus: boolean): string => `${who} ${action} yapıyor${bonus ? ' (Bonus Aksiyon)' : ''}.`,
  order: (names: string): string => `Öncelik sırası: ${names}.`,
  round: (round: number): string => `Raunt ${round}.`,
  opportunity: 'Fırsat Saldırısı: ',
  /** After the die of an enemy: what it adds is not the table's to know, and a low die that hits needs the word. */
  hidden: ' + gizli bonus',
  check: (who: string, check: string, reason: string, roll: string, dc: number, result: string): string => `${who}, ${check} denemesi${reason ? ` (${reason})` : ''}: ${roll}, Zorluk Derecesi ${dc}, ${result}.`,
  /** What a check in a fight is for, by the words the rules engine uses. */
  checkReasons: {
    'Get out of a net': 'ağdan kurtulma',
    'Break free': 'büyünün bağından kurtulma',
    'Escape a grapple': 'tutuştan kurtulma',
    'Find the way out of the maze': 'labirentten çıkış yolu arama',
    Stabilize: 'ilk yardım',
    'Read a Spell Scroll': 'Spell Scroll okuma',
    Hide: 'saklanma',
    Search: 'arama',
  },
  /** `roll` and `dc` are left out where nothing was rolled. */
  save: (who: string, ability: string, source: string, result: string, roll?: string, dc?: number): string =>
    `${who}, ${ability} Kurtarma Atışı (${source}): ${roll === undefined ? '' : `${roll}, Zorluk Derecesi ${dc}, `}${result}.`,
  tempHp: (who: string, amount: number, source: string): string => `${who}: ${amount} Geçici Sağlık Puanı (${source}).`,
  /** `armorClass` is left out for a target whose Armor Class is not the table's to know. `cover` names the cover the target had, if any. */
  attack: (attacker: string, target: string, attack: string, roll: string, armorClass: number | undefined, result: AttackResult, cover = ''): string =>
    `${attacker}, ${withSuffix(target, 'dative')} ${attack} ile saldırıyor: ${roll}${against(armorClass, cover, 'Zırh Sınıfı')}, ${result === 'critical' ? 'Kritik Vuruş' : result === 'hit' ? 'isabet' : 'ıska'}.`,
  damage: (who: string, amount: number, types: string, details: string): string => `${who}, ${amount} ${types} hasarı alıyor (${details}).`,
  adjustments: { halved: 'yarıya indi', reduced: 'azaltıldı' },
  /** Why a roll had Advantage or Disadvantage, where no rule has a name for it: by the words the rules engine uses. */
  circumstances: {
    'enemy within 5 feet': '5 ft içinde düşman var',
    'long range': 'uzun menzil',
    underwater: 'su altı',
    'species trait': 'ırk özelliği',
    'high ground': 'yüksek yer',
    'low ground': 'alçak yer',
    'target Prone': 'hedef Düşmüş',
    'target Blinded': 'hedef Kör',
    'target Restrained': 'hedef Zapt Edilmiş',
    'target dancing': 'hedef dans ediyor',
    'target helpless': 'hedef kendini koruyamıyor',
    'target reckless': 'hedef Reckless Attack yaptı',
    'unseen attacker': 'hedef saldıranı görmüyor',
    'unseen target': 'hedef görünmüyor',
    hurt: 'hasar aldı',
    'in a fight': 'dövüş sırasında',
    'Heavy weapon': 'Ağır silah',
    'Large or larger': 'Büyük boy ya da daha iri',
  },
  heal: (who: string, amount: number, source: string): string => `${who}, ${amount} Sağlık Puanı kazanıyor (${source}).`,
  unhurt: (who: string, source: string): string => `${who} zaten tam Sağlık Puanında (${source}).`,
  unhealed: (who: string, source: string): string => `${who} şu an iyileşemiyor: ${source} Sağlık Puanı kazandırmadı.`,
  unreached: (who: string, spell: string): string => `${spell}, ${who} üzerinde etkisiz: bulunduğu yere ulaşamıyor.`,
  immune: (who: string, condition: string, from?: string): string => `${who} bağışık: ${condition} olmadı${from ? ` (${from})` : ''}.`,
  /** `from`: the spell, feature or attack that brought it. */
  condition: (who: string, condition: string, added: boolean, from?: string): string => `${who} artık ${condition}${added ? '' : ' değil'}${from ? ` (${from})` : ''}.`,
  effect: (who: string, effect: string, added: boolean): string => `${who}: ${effect} etkisi ${added ? 'başladı' : 'bitti'}.`,
  effectNames: {
    'mark-free': "Hunter's Mark (yeni hedefe taşınabilir)",
    'hex-free': 'Hex (yeni hedefe taşınabilir)',
    'no-regeneration': 'Regeneration (bu tur yok)',
    'displacement-down': 'Cloak of Displacement (hasar aldı, sıradaki turuna kadar etkisiz)',
    'no-reactions': 'Reaksiyon yok',
    'no-opportunity': 'Fırsat Saldırısı yok',
    halted: 'Hareket Hızı 0',
    heated: 'Heat Metal (Dezavantaj)',
    helped: 'Yardım',
    assisted: 'Yardım',
    dodging: 'Sakınma',
    disengaged: 'Geri Çekilme',
    ethereal: 'Blink (sıradaki turuna kadar Ethereal Plane’de)',
    'resilient-sphere': 'Resilient Sphere (içeri de dışarı da hiçbir şey geçmez)',
    'no-healing': 'Sağlık Puanı geri kazanamaz',
    inured: 'Yaratığın aurasına bağışık',
    'eyebite-seen': 'Eyebite (dayandı, bu büyü ona yeniden işlemez)',
  },
  deathSave: (who: string, natural: number, result: DeathSaveResult, successes: number, failures: number, modifier = 0): string => {
    const told = { success: 'başarılı', failure: 'başarısız', stable: 'stabil hale geldi', dead: 'öldü', revived: '1 Sağlık Puanı ile kendine geldi' }[result];
    return `${who}, Ölüm Kurtarma Atışı: d20 ${natural}${added(modifier)}, ${told} (${successes} başarı, ${failures} başarısızlık).`;
  },
  down: (who: string): string => `${who}, 0 Sağlık Puanı: yere düştü.`,
  stabilized: (who: string): string => `${who} stabil hale geldi: 0 Sağlık Puanı ile Bilinçsiz, artık Ölüm Kurtarma Atışı yapmıyor.`,
  knockedOut: (who: string): string => `${who} bayıltıldı: 1 Sağlık Puanı ile Bilinçsiz, öldürülmedi.`,
  spared: (names: string): string => `Bayıltılıp sağ bırakılanlar: ${names}.`,
  death: (who: string): string => `${who} öldü.`,
  summoned: (who: string, creature: string): string => `${who} yanına ${creature} çağırdı.`,
  vanished: (who: string): string => `${who} kayboldu.`,
  mounted: (who: string, mount: string): string => `${who}, ${mount} üzerine bindi.`,
  dismounted: (who: string, mount: string, fell: boolean): string => (fell ? `${who}, ${mount} üzerinden düştü.` : `${who}, ${mount} üzerinden indi.`),
  swallowed: (who: string, target: string): string => `${who}, ${target} adlı yaratığı yuttu.`,
  dominated: (who: string, target: string): string => `${target} artık ${who} için dövüşüyor.`,
  freed: (who: string): string => `${who} yeniden kendi iradesiyle hareket ediyor.`,
  stillCharmed: (names: string): string => `Dövüş biterken büyünün etkisinde ve sağ olanlar: ${names}.`,
  disgorged: (who: string, from: string): string => `${who}, ${from} içinden dışarı çıktı.`,
  spell: (caster: string, spell: string, slotLevel: number, ritual = false, item?: { name: string; level: number; charges: number }): string =>
    item
      ? `${caster}, ${item.name} ile ${spell} büyüsünü yapıyor (${item.level > 0 ? `${item.level}. seviye` : 'Bazbüyü'}${item.charges > 0 ? `, ${item.charges} Yük` : ''}).`
      : `${caster} ${spell} büyüsünü yapıyor${slotLevel > 0 ? ` (${slotLevel}. seviye Büyü Hanesi)` : ritual ? ' (Ritüel olarak, Büyü Hanesi harcamadan)' : ''}.`,
  spellStored: (caster: string, spell: string, slotLevel: number, item: string, holder?: string): string =>
    `${caster}, ${spell} büyüsünü ${holder ? `${holder} üzerindeki ` : ''}${item} içine yapıyor (${slotLevel}. seviye Büyü Hanesi): büyü orada bekliyor.`,
  /** What was chosen with a spell: the form of Polymorph. */
  chosen: (choice: string): string => ` Seçim: ${choice}.`,
  narrativeSpell: ' Kural motoru burada bir şey uygulamıyor: ne olduğunu GM anlatır.',
  wildMagic: (who: string, roll: number, text: string): string => `${who} için Wild Magic Surge (d100 ${roll}): ${text}`,
  tamedSurge: (who: string, text: string): string => `${who} Tamed Surge ile tablodan seçti: ${text}`,
  prismaticLayer: (who: string, layer: number, last: boolean): string =>
    `${who} Prismatic Wall'un ${['kırmızı', 'turuncu', 'sarı', 'yeşil', 'mavi', 'çivit', 'mor'][layer - 1] ?? ''} katmanını yıktı${last ? '; duvar söndü' : ''}`,
  prayerAway: (who: string, rests: number): string => `Divine Intervention ${who} için ${rests} Uzun Dinlenme boyunca yanıt vermeyecek.`,
  feature: (who: string, feature: string): string => `${who} ${feature} kullanıyor.`,
  obeys: (who: string, order: string): string => `${who}, Command emrine uyuyor: ${{ halt: 'olduğu yerde duruyor', grovel: 'yere kapanıyor', flee: 'kaçıyor', approach: 'emri verene yaklaşıyor', drop: 'elindekini bırakıyor' }[order] ?? order}. Turunda başka bir şey yapamıyor.`,
  keepsRage: (who: string): string => `${who} Bonus Aksiyonuyla Rage'i sürdürüyor.`,
  sanctuary: (warded: string, attacker: string): string => `Sanctuary ${warded} adlı hedefi koruyor: ${attacker} ona yönelttiği hamleyi boşa harcadı.`,
  noticed: (by: string, hider: string): string => `${by}, ${hider} adlı yaratığı fark etti: saklanamadı.`,
  lamp: (who: string, light: string, lit: boolean): string => (lit ? `${who} ${light} yakıyor.` : `${who} ${light} ışığını söndürüyor.`),
  countered: (by: string, caster: string): string => `${by} Counterspell ile ${caster} adlı yaratığın büyüsünü bozdu: büyü boşa gitti (Büyü Hanesi harcanmaz).`,
  help: (who: string, target: string, how: HelpKind, success: boolean): string =>
    how === 'distract'
      ? `${who} yardım ederek ${target} adlı düşmanın dikkatini dağıtıyor: bir müttefikin ona yapacağı ilk saldırı Avantajla atılır.`
      : how === 'assist'
        ? `${who}, ${target} adlı dostuna el veriyor: kurtulmak için atacağı ilk zar Avantajla atılır.`
        : `${who}, ${target} için ilk yardıma girişti: ${success ? 'artık stabil' : 'durduramadı'}.`,
  readied: (who: string, what: string, stage: 'set' | 'taken' | 'lost', when: ReadyTrigger, target: string): string =>
    stage === 'set'
      ? `${who} hazır bekliyor: ${when === 'near' ? 'bir düşman menziline girince' : when === 'attacks' ? 'bir düşman saldırınca' : 'bir düşman büyü yapınca'} ${what} kullanacak.`
      : stage === 'taken'
        ? `${who} beklediği anı buldu ve ${what} kullanıyor. Hedefi: ${target}.`
        : `${who} hazır beklettiği ${what} için fırsat bulamadı.`,
  foretold: (roll: number): string => ` Sıradaki d20: ${roll}.`,
  concentration: (who: string, spell: string, kept: boolean, dropped = false): string => `${who} ${spell} için Konsantrasyonunu ${kept ? 'koruyor' : dropped ? 'bırakıyor' : 'kaybediyor'}.`,
  spellBursts: (who: string, spell: string): string => `${who} adlı karakterin ${spell} büyüsü sona erdi ve patladı.`,
  combatEnd: (winner: 'party' | 'enemy' | 'none', xp: number): string =>
    winner === 'party' ? `Savaş bitti: parti kazandı${xp > 0 ? ` ve ${xp} XP kazanıyor` : ''}.` : winner === 'enemy' ? 'Savaş bitti: parti yenildi.' : 'Savaş bitti.',

  /* what happens to a character outside a fight */
  joined: (name: string, level: number, className: string): string => `${name} partiye katıldı: ${level}. seviye ${className}.`,
  left: (name: string): string => `${name} partiden ayrıldı.`,
  gaveWay: (name: string): string => `${name} öldü; partideki yerini yeni bir karaktere bırakıyor.`,
  revived: (name: string, reason: string): string => `${name} hayata döndü (${reason}). Sağlık Puanı: 1.`,
  leveledUp: (name: string, level: number, classes?: string): string => `${name} ${level}. seviyeye ulaştı${classes ? `: ${classes}` : ''}.`,
  prepared: (name: string, spells: string): string => `${name} hazırladığı büyüleri değiştirdi: ${spells}.`,
  choseAgain: (name: string, choices: string): string => `${name} seçimini değiştirdi: ${choices}.`,
  crafted: (name: string, item: string): string => `${name} Fast Crafting ile bir eşya yaptı: ${item}. Bir sonraki Uzun Dinlenmeye kadar dayanır.`,
  /** The reason of the check that decides whether a spell is copied off a scroll. */
  copyingScroll: (spell: string): string => `${spell} büyüsünü büyü kitabına kopyalama`,
  scrollCopied: (name: string, spell: string, gp: number, hours: number): string =>
    `${name}, ${spell} büyüsünü Spell Scroll’dan büyü kitabına kopyaladı (${hours} saat, ${gp} GP). Scroll toza dönüştü; büyü artık kitapta ve hazırlanabilir.`,
  scrollSpoiled: (name: string, item: string, gp: number, hours: number): string =>
    `${name} büyüyü kitabına geçiremedi (${hours} saat, ${gp} GP): ${item} toza dönüştü ve büyü kitaba yazılmadı.`,
  /** A Spell Scroll above what its reader casts did not hold. */
  scrollFizzled: (who: string, item: string): string => `${who} ${item} üstündeki sözleri tutamadı: büyü scroll’dan silindi ve hiçbir şey olmadı.`,
  equipped: (name: string, armorClass: number): string => `${name} ekipman değiştirdi: Zırh Sınıfı ${armorClass}.`,
  attuned: (name: string, item: string): string => `${name}, ${item} ile Attunement bağı kurdu.`,
  attuning: (name: string, item: string): string => `${name}, ${item} ile Attunement bağı kurmaya başladı: bir sonraki Kısa Dinlenmede tamamlanır.`,
  unattuned: (name: string, item: string): string => `${name}, ${item} ile Attunement bağını bitirdi.`,
  attunedTo: (items: string): string => `Attunement kuruldu: ${items}`,
  recharged: (items: string): string => `geri gelen Yükler: ${items}`,
  inspired: (name: string, reason: string | undefined): string => `${name} Heroic Inspiration kazandı${reason ? `: ${reason}` : ''}.`,
  hurt: (name: string, amount: number, reason: string, state: 'dead' | 'down' | undefined, hp: number): string =>
    `${name} ${amount} hasar aldı (${reason})${state === 'dead' ? ' ve öldü' : state === 'down' ? ' ve yere düştü: baygın ama stabil' : ''}. Sağlık Puanı: ${hp}.`,
  healed: (name: string, amount: number, reason: string, hp: number): string => `${name} ${amount} Sağlık Puanı kazandı (${reason}). Sağlık Puanı: ${hp}.`,
  afflicted: (name: string, condition: string, reason: string | undefined, ends: ConditionSpan): string =>
    `${name} artık ${condition}${reason ? ` (${reason})` : ''}. ${ends === 'short' ? 'Kısa ya da Uzun Dinlenme ile geçer' : ends === 'long' ? 'Uzun Dinlenme ile geçer' : 'Tedavi edilene kadar sürer'}.`,
  relieved: (name: string, condition: string, reason: string | undefined): string => `${name} artık ${condition} değil${reason ? ` (${reason})` : ''}.`,
  conditionsGone: (conditions: string): string => `geçenler: ${conditions}`,
  exhaustion: (name: string, level: number, reason?: string, dead?: boolean): string =>
    level > 0 ? `${name} artık ${level}. seviye Bitkinlik çekiyor${reason ? ` (${reason})` : ''}${dead ? ' ve bundan öldü' : ''}.` : `${name} üzerinde Bitkinlik kalmadı.`,
  exhaustionLeft: (level: number): string => (level > 0 ? `Bitkinlik ${level}. seviyeye indi` : 'Bitkinlik geçti'),
  /** A curse was laid on a creature, and what cursed one was lifted. */
  cursed: (name: string, curse: string, source: string): string => `${name} lanetlendi: ${curse} (${source}).`,
  uncursed: (name: string, lifted: string): string => `${name} üzerindeki lanet kalktı: ${lifted}.`,
  /** In a rest's summary: the curse that kept it from giving Hit Points, or anything. */
  restCursed: (curse: string): string => `${curse} laneti yüzünden dinlenme işe yaramadı`,
  /** Mummy Rot as a day turns. */
  wasted: (name: string, curse: string, lost: number, hpMax: number): string => `${curse}: ${name} için en yüksek Sağlık Puanı ${lost} düştü, artık ${hpMax}.`,
  /** `foodDays`: the days in a row without food, when this was one; `saved`: the save against the hunger, when one was rolled. */
  wentWithout: (name: string, foodDays: number | undefined, saved: boolean | undefined, water: boolean, exhaustion: number | undefined, dead: boolean): string =>
    `${name} günü ${[foodDays !== undefined ? 'yemeksiz' : '', water ? 'susuz' : ''].filter(Boolean).join(' ve ')} geçirdi${foodDays !== undefined && foodDays > 1 ? ` (yemeksiz ${foodDays}. gün)` : ''}${saved !== undefined ? `; açlığa karşı Dayanıklılık Kurtarma Atışı ${saved ? 'başarılı' : 'başarısız'}` : ''}${exhaustion !== undefined ? `. Bitkinlik ${exhaustion}` : ''}${dead ? ' ve öldü' : ''}.`,
  playedOut: (name: string, conditions: string, rounds: number, damage: number, reason: string | undefined, state: 'dead' | 'down' | undefined, hp: number): string =>
    `${name} ${rounds} tur boyunca ${[conditions && `${conditions} kaldı`, damage > 0 && `${damage} hasar daha aldı`].filter(Boolean).join(', ') || 'direndi'}${reason ? ` (${reason})` : ''}${state === 'dead' ? ' ve öldü' : state === 'down' ? ' ve yere düştü: baygın ama stabil' : conditions ? ', sonra etkisi geçti' : ''}. Sağlık Puanı: ${hp}.`,
  lingering: (name: string, source: string, success: boolean, damage: number | undefined, ended: boolean, state: 'dead' | 'down' | undefined, hp: number): string =>
    `${source}: ${name} gece yarısındaki Kurtarma Atışı ${success ? 'başarılı' : 'başarısız'}${damage !== undefined ? `, ${damage} hasar aldı` : ''}${state === 'dead' ? ' ve öldü' : state === 'down' ? ' ve yere düştü' : ''}${ended ? '; zehrin etkisi bitti' : ''}. Sağlık Puanı: ${hp}.`,
  gainedXp: (name: string, amount: number, reason: string): string => `${name} ${amount} XP kazandı (${reason}).`,
  fightReason: 'savaş',
  raised: (name: string, level: number): string => `${withSuffix(name, 'dative')} bu senaryo için ${level}. seviyeye yetecek XP verildi: seviye atlayabilir.`,
  caughtUp: (name: string, amount: number): string => `${name} partinin gerisinde kalmasın diye ${amount} XP aldı.`,
  received: (name: string, items: string): string => `${name} şunları aldı: ${items}.`,
  paid: (name: string, gp: number, items: string): string => (items ? `${name} ${coinsText(gp)} ödeyip şunları aldı: ${items}.` : `${name} ${coinsText(gp)} ödedi.`),
  handedOver: (from: string, to: string, items: string): string => `${from}, ${withSuffix(to, 'dative')} şunları verdi: ${items}.`,
  sharedOut: (name: string, gp: number, each: number): string => `${name} ${coinsText(gp)}’yi partiyle eşit paylaştı: herkese ${coinsText(each)} düştü.`,
  wareSet: (seller: string, ware: string, gp: number, left?: number): string => `${seller} tezgâhında: ${ware}, ${coinsText(gp)}${left !== undefined ? `, ${left} tane` : ''}.`,
  wareGone: (seller: string, ware: string): string => `${seller} artık şunu satmıyor: ${ware}.`,
  withoutFocus: (name: string): string => `Bu masada büyüler artık malzeme istiyor. ${withSuffix(name, 'genitive')} çantasında büyü odağı da Component Pouch da yok: biri bulunana kadar malzeme isteyen büyülerini yapamaz.`,
  takenBack: (name: string, items: string): string => `GM, ${withSuffix(name, 'genitive')} çantasından şunları geri aldı: ${items}.`,
  bought: (name: string, seller: string, items: string, gp: number): string => `${name}, ${seller} adlı satıcıdan ${coinsText(gp)} ödeyip şunu satın aldı: ${items}.`,
  sold: (name: string, seller: string, items: string, gp: number): string => `${name}, ${seller} adlı satıcıya ${coinsText(gp)} karşılığında şunu sattı: ${items}.`,
  findReason: (name: string, what: string): string => `${name} ne buluyor: ${what}`,
  shortRest: (name: string, parts: string[], hp: number): string => `${name} Kısa Dinlenme yaptı${parts.length > 0 ? `: ${parts.join('; ')}` : ''}. Sağlık Puanı: ${hp}.`,
  longRest: (name: string, parts: string[], hp: number): string =>
    `${name} Uzun Dinlenme yaptı: Sağlık Puanı ${hp}, bütün Büyü Haneleri ve özellikler yenilendi${parts.map((part) => `; ${part}`).join('')}.`,
  spentHitDice: (dice: number, hp: number): string => `${dice} Sağlık Zarı harcayıp ${hp} Sağlık Puanı kazandı`,
  noHitDice: 'harcayacak Sağlık Zarı kalmadı, bu yüzden Kısa Dinlenme eksik Sağlık Puanını yenilemiyor (Uzun Dinlenme hepsini geri getirir)',
  slotsBack: (levels: number[], feature?: string): string => `${feature ? `${feature} ile ` : ''}geri gelen Büyü Haneleri: ${levels.map((level) => `${level}. seviye`).join(', ')}`,
  resourcesBack: (names: string): string => `geri gelenler: ${names}`,
  memorizeSpell: 'Memorize Spell ile bir hazır büyüsünü değiştirebilir',
  mayPrepare: (change: SpellChange): string => (change === 'all' ? 'hazır büyülerini değiştirebilir' : change === 'one' ? 'bir hazır büyüsünü değiştirebilir' : ''),
  mayChooseAgain: (features: string): string => `${features} seçimini değiştirebilir`,
  mayCraft: 'Fast Crafting ile bir eşya yapabilir',

  /* what a player is told when a message is refused */
  unreadable: 'Mesaj okunamadı.',
  invalidMessage: 'Geçersiz mesaj.',
  alreadySeated: 'Bu bağlantı zaten bir masada.',
  gmBusy: 'GM şu an anlatıyor, bitince tekrar dene.',
  noGm: 'Deneme dövüşünde Game Master yok: yalnız dövüşülür.',
  gmStopped: (by: string) => `${by} GM’in turunu durdurdu. O ana kadar atılan zarlar ve olanlar geçerli. Devam etmek için yeniden yaz.`,
  gmTooSlow: (seconds: number) => `GM ${seconds} saniyede bitiremedi, turu durduruldu. O ana kadar atılan zarlar ve olanlar geçerli. Devam etmek için yeniden yaz.`,
  gmTurnsSpent: (most: number) => `Masanın bugünkü ${most} GM turu doldu. Gece yarısından sonra ya da masa ayarındaki sınır yükselince devam edilir.`,
  gmMoneySpent: (usd: number) => `Masanın bugünkü ${usd} dolarlık GM harcama tavanı doldu. Gece yarısından sonra ya da masa ayarındaki tavan yükselince devam edilir.`,
  alreadySpoken: 'Bu turda ne yaptığını söyledin. Değiştirmek için önce onu geri al.',
  gmNotCancelled: 'Bu masada GM’in turu durdurulamıyor. Partiyi kuran bunu masa ayarlarından açabilir.',
  actionTooLong: (most: number) => `Mesaj en çok ${most} karakter olabilir.`,
  ownerOnly: 'Bu karakteri yalnızca sahibi değiştirebilir.',
  founderChangesScenario: 'Oynanan senaryoyu yalnızca partiyi kuran değiştirebilir.',
  gmChangesScenario: 'Oynanan senaryoyu yalnızca GM değiştirebilir.',
  notGm: 'Bunu yalnızca GM yapabilir.',
  gmPlaysNoCharacter: 'GM karakter oynamaz. Karakter oynamak için önce GM koltuğunu devret.',
  gmNarrates: 'GM eylem yazmaz, anlatır: GM ekranındaki anlatım kutusunu kullan.',
  gmSeatNotYours: 'GM koltuğunu yalnızca GM devredebilir; GM masada yoksa partiyi kuran devralabilir.',
  gmSeatUnknown: 'Bu kişi masanın üyesi değil.',
  gmNoteAway: (name: string) => `${name} şu an masada değil; not gitmedi.`,
  gmSaysNothing: 'Anlatım ya da öneri yaz.',
  gmActionUnknown: (name: string) => `"${name}" diye bir GM işlemi şu an yok.`,
  gmActionFields: (what: string) => `İşlemin alanları eksik ya da hatalı: ${what}`,
  gmHandover: (text: string) => `Şimdiye kadar olanlar: ${text}`,
  /** The two halves of a map nobody named, at a table with a player as its GM; an AI GM reads them as Near and Far. */
  zones: ['Yakın', 'Uzak'] as readonly string[],
  gmUndid: 'GM son hamleyi geri aldı: yukarıdaki son hamle olmadı sayılır.',
  /* what the player in the GM's seat reads of an action that the table is not told of */
  gmWares: (seller: string, count: number) => `${seller} tezgâhını açtı: ${count} çeşit mal var. Oyuncular dükkânı ekranlarında görüyor.`,
  abilityRolls: (name: string, times: number): string => `${name} Kabiliyet Puanlarını 4d6 ile attı: ${times} kez atıldı.`,
  gmWaresAway: (seller: string) => `${seller} tezgâhını kapattı.`,
  gmFound: (who: string, what: string, id: string, d20: number, gp: number, offers: string[], gearGp: number) =>
    `${who}, "${what}" için d20 ${d20} attı: ${offers.length > 0 ? `büyülü bir eşya. Şunlardan biri olabilir: ${offers.join(', ')}` : gearGp > 0 ? `en çok ${gearGp} GP değerinde bir eşya ya da ${gp} GP değerinde sıradan bir şey` : `işe yarar bir şey, değeri ${gp} GP`}. Oyuncunun kararını bekliyor (${id}).`,
  gmFoundNothing: (who: string, place: string, d20: number) => `${who} için d20 ${d20}: ${place} içinde işe yarar bir şey yok.`,
  gmMoved: (place: string, minutes: number) => `Parti artık burada: ${place}.${minutes > 0 ? ` Yol ${minutes} dakika sürdü.` : ''}`,
  gmRecorded: (name: string, again: boolean) => `Dünya notu ${again ? 'güncellendi' : 'eklendi'}: ${name}.`,
  gmClue: (text: string) => `Oyuncuların günlüğüne ipucu yazıldı: ${text}`,
  gmFlag: (text: string, due: string[]) => `Kaydedildi: ${text}${due.length > 0 ? ` Verilmeyi bekleyen ödül: ${due.join(', ')}.` : ''}`,
  gmClock: (name: string, at: number, of: number, now: string | undefined) => (at === 0 || now === undefined ? `${name}: henüz adım atılmadı.` : `${name}: ${of} adımın ${at}. adımı${at === of ? ' (saat doldu)' : ''}. Şimdi: ${now}`),
  npcRolled: (name: string, d20: number, bonus: number, total: number, dc?: number) =>
    `${name}: d20 ${d20}${bonus === 0 ? '' : bonus > 0 ? ` + ${bonus}` : ` - ${-bonus}`} = ${total}.${dc !== undefined ? ` Zorluk Derecesi ${dc}: ${total >= dc ? 'başarılı' : 'başarısız'}.` : ''}`,
  npcAgainst: (name: string) => `${name} karşısında`,
  npcBeaten: (name: string, theirs: number, who: string, own: number) => (own >= theirs ? `${who} ${own} attı ve ${name} adlı kişiyi yendi (${theirs}).` : `${name} kazandı: ${theirs}, ${who} ${own} attı.`),
  restGoesOn: 'Kısa Dinlenme beklemeden tamamlandı; seçmeyenlerin yerine oyun seçti.',
  rollWithdrawn: (name: string) => `GM, ${name} için istediği zarı geri çekti.`,
  xpTakenBack: (name: string, xp: number) => `GM, ${name} adlı karakterden ${xp} XP geri aldı.`,
  gmRefused: (code: string): string =>
    code === 'unknown-character'
      ? 'Bu adda bir karakter bulunamadı.'
      : code === 'in-combat'
        ? 'Savaş sürerken bu yapılamaz.'
        : code === 'not-in-combat'
          ? 'Bunun için bir savaşın sürüyor olması gerekir.'
          : code === 'no-roll'
            ? 'Bekleyen bir zar yok.'
            : code === 'waivable'
              ? 'Oyunun kuralı buna karşı. GM olarak yine de yapabilirsin.'
              : 'Oyun bunu kabul etmedi. Sebebi ayrıntıda.',
  reinforced: (names: string, side: 'party' | 'enemy' = 'enemy') => (side === 'party' ? `Partinin yanında savaşa katıldı: ${names}.` : `Savaşa yeni düşmanlar katıldı: ${names}.`),
  gmAdjusted: (name: string, what: string) => `GM düzeltti: ${name}${what ? ` (${what})` : ''}.`,
  gmChanges: (change: GmChange, secret = false): string =>
    [
      change.remove ? 'savaştan ayrıldı' : '',
      change.name ? `adı artık ${change.name}` : '',
      change.hp !== undefined && !change.remove ? (secret ? 'Sağlık Puanı değişti' : `Sağlık Puanı ${change.hp}`) : '',
      change.hpMax !== undefined ? (secret ? 'en yüksek Sağlık Puanı değişti' : `en yüksek Sağlık Puanı ${change.hpMax}`) : '',
      change.tempHp !== undefined ? (secret ? 'geçici Sağlık Puanı değişti' : `Geçici Sağlık Puanı ${change.tempHp}`) : '',
      change.ac !== undefined ? (secret ? 'Zırh Sınıfı değişti' : `Zırh Sınıfı ${change.ac}`) : '',
      change.addCondition ? `${tr.term(change.addCondition)} eklendi` : '',
      change.endCondition ? `${tr.term(change.endCondition)} kalktı` : '',
      change.at && !change.remove ? 'yeri değişti' : '',
      change.side && !change.remove ? { party: 'artık partinin yanında', enemy: 'artık partinin düşmanı', neutral: 'artık kimsenin yanında değil' }[change.side] : '',
      change.spend ? `${change.spend === 'action' ? 'Aksiyonunu' : 'Bonus Aksiyonunu'} harcadı` : '',
    ]
      .filter(Boolean)
      .join(', '),
  gmTurnOf: (name: string) => `Sıra ${name} üzerinde.`,
  rolled: (name: string, what: string, save: boolean, total: number, dc: number, success: boolean) => `${name}, ${tr.term(what)} ${save ? 'Kurtarma Atışı' : 'denemesi'}: ${total}, Zorluk Derecesi ${dc}. ${success ? 'Başarılı.' : 'Başarısız.'}`,
  groupRoll: (take: 'lowest' | 'highest', name: string, total: number, dc: number, success: boolean) =>
    `Parti için ${take === 'lowest' ? 'en düşük' : 'en yüksek'} zar sayılır: ${name}, ${total} (Zorluk Derecesi ${dc}). ${success ? 'Başarılı.' : 'Başarısız.'}`,
  gmGaveSlots: (name: string) => `GM ${name} için bütün Büyü Hanelerini geri verdi.`,
  gmGavePoints: (name: string) => `GM ${name} için sınıf özelliklerinin bütün kullanımlarını geri verdi.`,
  gmGaveLevel: (name: string, level: number) => `GM ${name} için ${level}. seviyeyi açtı.`,
  gmJoined: (names: string) => `Savaşa katıldı: ${names}. Raunt sonunda oynarlar.`,
  gmStands: (name: string, now: { hp: number; hpMax: number; tempHp: number; conditions: string[]; gone: boolean } | undefined, over: boolean) =>
    now?.gone ? `${name} savaştan ayrıldı.${over ? ' Savaş bitti.' : ''}` : `${name}: ${now ? `${now.hp}/${now.hpMax} Sağlık Puanı${now.tempHp ? `, ${now.tempHp} geçici` : ''}${now.conditions.length > 0 ? `, ${now.conditions.map(tr.term).join(', ')}` : ''}` : 'savaş bitti'}.${over && now ? ' Savaş bitti.' : ''}`,
  nothingToResume: 'Bu senaryoda saklanan bir yeriniz yok. Baştan başlatabilirsiniz.',
  playedByOther: 'Bu karakteri başka bir oyuncu oynuyor.',
  pickCharacter: 'Büyü yapmak için önce bir karakter seç.',
  diceSyntax: 'Zar ifadesi anlaşılamadı.',
  invalidBuild: 'Karakter kurallara uymuyor.',
  invalidDraft: 'Geçersiz karakter taslağı.',
  gmFailed: (why: GmTroubleKind) => `GM yanıt veremedi. ${tr.gmTrouble[why]}`,
  /** One sentence to the whole table on each; the host reads more in the setup panel. */
  gmTrouble: {
    'sign-in': 'Ev sahibinin Claude hesabına yeniden giriş yapması gerekiyor.',
    key: 'Yapay zekâ API anahtarını kabul etmedi; ev sahibinin anahtarı yenilemesi gerekiyor.',
    credit: 'Yapay zekâ hesabının bakiyesi ya da kotası bitmiş; ev sahibinin hesabına bakması gerekiyor.',
    limit: 'Yapay zekânın kullanım sınırı dolmuş. Biraz bekleyip yeniden yazın.',
    busy: 'Yapay zekânın sunucusu şu anda çok yoğun ya da arızalı. Birazdan yeniden yazın.',
    model: 'Seçilen yapay zekâ modeli bulunamadı; ev sahibinin başka bir model seçmesi gerekiyor.',
    refused: 'Yapay zekâ bu sahneyi anlatmayı kabul etmedi. Ne yaptığınızı başka sözlerle yazın.',
    network: 'Yapay zekâya ulaşılamadı. Ev sahibinin internet bağlantısına bakın ve yeniden yazın.',
    local: 'Ev sahibinin bilgisayarındaki yapay zekâ hazır değil. Ayrıntısı kurulum panelinde yazar.',
    unknown: 'Yeniden yazın. Sürerse ayrıntısı ev sahibinin kurulum panelinde yazar.',
  } satisfies Record<GmTroubleKind, string>,
  unexpected: 'Sunucuda beklenmeyen bir hata oldu.',
};

export type Phrases = typeof tr;

const en: Phrases = {
  term: title,
  word: (english) => english,
  ability: (index) => index.toUpperCase(),
  harm: 'damage',
  someone: 'Someone',
  and: ' and ',
  outcome: (success) => (success ? 'success' : 'failure'),
  automatic: (success) => `automatic ${success ? 'success' : 'failure'}`,
  suffocating: 'out of breath',
  targets: (names) => ` Target: ${names}.`,

  move: (who, zone, teleport) => `${who} ${teleport ? 'teleports' : 'moves'} to "${zone}".`,
  step: (who) => `${who} moves.`,
  blink: (who) => `${who} teleports.`,
  shift: (who, feet, pulled, by) => `${who} is ${pulled ? 'pulled' : 'pushed'} ${feet} feet${by ? ` (${by})` : ''}.`,
  fall: (who, feet) => `${who} falls ${feet} feet.`,
  engage: (who, target) => `${who} closes to melee with ${target}.`,
  withdraw: (who, forced) => (forced ? `${who} is pushed out of melee.` : `${who} withdraws from melee.`),
  stand: (who) => `${who} stands up.`,
  escape: (who) => `${who} tries to break free.`,
  action: (who, action, bonus) => `${who} takes the ${action} action${bonus ? ' (Bonus Action)' : ''}.`,
  order: (names) => `Initiative: ${names}.`,
  round: (round) => `Round ${round}.`,
  opportunity: 'Opportunity Attack: ',
  hidden: ' + hidden bonus',
  check: (who, check, reason, roll, dc, result) => `${who} ${check} check${reason ? ` (${reason})` : ''}: ${roll}, DC ${dc}, ${result}.`,
  checkReasons: {
    'Get out of a net': 'Get out of a net',
    'Break free': 'Break free',
    'Escape a grapple': 'Escape a grapple',
    'Find the way out of the maze': 'Find the way out of the maze',
    Stabilize: 'Stabilize',
    'Read a Spell Scroll': 'Read a Spell Scroll',
    Hide: 'Hide',
    Search: 'Search',
  },
  save: (who, ability, source, result, roll, dc) => `${who} ${ability} saving throw (${source}): ${roll === undefined ? '' : `${roll}, DC ${dc}, `}${result}.`,
  tempHp: (who, amount, source) => `${who}: ${amount} Temporary Hit Points (${source}).`,
  attack: (attacker, target, attack, roll, armorClass, result, cover = '') =>
    `${attacker} attacks ${target} with ${attack}: ${roll}${against(armorClass, cover, 'AC')}, ${result === 'critical' ? 'Critical Hit' : result}.`,
  damage: (who, amount, types, details) => `${who} takes ${amount} ${types} damage (${details}).`,
  adjustments: { halved: 'halved', reduced: 'reduced' },
  circumstances: {
    'enemy within 5 feet': 'enemy within 5 feet',
    'long range': 'long range',
    underwater: 'underwater',
    'species trait': 'species trait',
    'high ground': 'high ground',
    'low ground': 'low ground',
    'target Prone': 'target Prone',
    'target Blinded': 'target Blinded',
    'target Restrained': 'target Restrained',
    'target dancing': 'target dancing',
    'target helpless': 'target helpless',
    'target reckless': 'target used Reckless Attack',
    'unseen attacker': 'unseen attacker',
    'unseen target': 'unseen target',
    hurt: 'hurt',
    'in a fight': 'in a fight',
    'Heavy weapon': 'Heavy weapon',
    'Large or larger': 'Large or larger',
  },
  heal: (who, amount, source) => `${who} regains ${amount} Hit Points (${source}).`,
  unhurt: (who, source) => `${who} already has all its Hit Points (${source}).`,
  unhealed: (who, source) => `${who} cannot be healed now: ${source} restores no Hit Points.`,
  unreached: (who, spell) => `${spell} does nothing to ${who}: it cannot reach where they stand.`,
  immune: (who, condition, from) => `${who} is immune: not ${condition}${from ? ` (${from})` : ''}.`,
  condition: (who, condition, added, from) => `${who} is ${added ? 'now' : 'no longer'} ${condition}${from ? ` (${from})` : ''}.`,
  effect: (who, effect, added) => `${who}: ${effect} ${added ? 'begins' : 'ends'}.`,
  effectNames: {
    'mark-free': "Hunter's Mark (can move to a new target)",
    'hex-free': 'Hex (can move to a new target)',
    'no-regeneration': 'Regeneration (none this turn)',
    'displacement-down': 'Cloak of Displacement (found out by the damage until its next turn)',
    'no-reactions': 'No Reactions',
    'no-opportunity': 'No Opportunity Attacks',
    halted: 'Speed 0',
    heated: 'Heat Metal (Disadvantage)',
    helped: 'Help',
    assisted: 'Help',
    dodging: 'Dodging',
    disengaged: 'Disengaged',
    ethereal: 'Blink (on the Ethereal Plane until its next turn)',
    'resilient-sphere': 'Resilient Sphere (nothing passes in or out)',
    'no-healing': 'Cannot regain Hit Points',
    inured: "Immune to the creature's aura",
    'eyebite-seen': 'Eyebite (withstood: this casting works on it no more)',
  },
  deathSave: (who, natural, result, successes, failures, modifier = 0) => {
    const told = { success: 'success', failure: 'failure', stable: 'is now stable', dead: 'died', revived: 'is back up with 1 Hit Point' }[result];
    return `${who}, Death Saving Throw: d20 ${natural}${added(modifier)}, ${told} (${successes} successes, ${failures} failures).`;
  },
  down: (who) => `${who}, 0 Hit Points: is down.`,
  stabilized: (who) => `${who} is now Stable: Unconscious at 0 Hit Points, with no more Death Saving Throws to make.`,
  knockedOut: (who) => `${who} is knocked out: Unconscious at 1 Hit Point, not killed.`,
  spared: (names) => `Knocked out and left alive: ${names}.`,
  death: (who) => `${who} died.`,
  summoned: (who, creature) => `${who} calls ${creature} into the fight.`,
  vanished: (who) => `${who} vanishes.`,
  mounted: (who, mount) => `${who} gets on ${mount}.`,
  dismounted: (who, mount, fell) => (fell ? `${who} falls off ${mount}.` : `${who} gets off ${mount}.`),
  swallowed: (who, target) => `${who} swallows ${target}.`,
  dominated: (who, target) => `${target} now fights for ${who}.`,
  freed: (who) => `${who} is its own master again.`,
  stillCharmed: (names) => `Still under the charm and alive as the fight ends: ${names}.`,
  disgorged: (who, from) => `${who} comes out of ${from}.`,
  spell: (caster, spell, slotLevel, ritual = false, item) =>
    item
      ? `${caster} casts ${spell} from ${item.name} (${item.level > 0 ? `level ${item.level}` : 'cantrip'}${item.charges > 0 ? `, ${item.charges} charge${item.charges === 1 ? '' : 's'}` : ''}).`
      : `${caster} casts ${spell}${slotLevel > 0 ? ` (level ${slotLevel} spell slot)` : ritual ? ' (as a Ritual, no slot)' : ''}.`,
  spellStored: (caster, spell, slotLevel, item, holder) => `${caster} casts ${spell} into ${holder ? `the ${item} ${holder} carries` : `the ${item}`} (level ${slotLevel} spell slot): it waits there.`,
  chosen: (choice) => ` Choice: ${choice}.`,
  narrativeSpell: ' The rules engine applies nothing here: the GM tells what comes of it.',
  wildMagic: (who, roll, text) => `Wild Magic Surge for ${who} (d100 ${roll}): ${text}`,
  tamedSurge: (who, text) => `${who} picks from the table with Tamed Surge: ${text}`,
  prismaticLayer: (who, layer, last) => `${who} brings down the ${PRISMATIC_COLORS[layer - 1] ?? ''} layer of the Prismatic Wall${last ? ', and the wall is gone' : ''}`,
  prayerAway: (who, rests) => `Divine Intervention will not answer ${who} again for ${rests} Long Rests.`,
  feature: (who, feature) => `${who} uses ${feature}.`,
  obeys: (who, order) => `${who} obeys the Command: it ${{ halt: 'stands where it is', grovel: 'throws itself down', flee: 'runs', approach: 'comes to whoever gave it', drop: 'drops what it holds' }[order] ?? order}, and does nothing else on its turn.`,
  keepsRage: (who) => `${who} keeps the Rage going with a Bonus Action.`,
  sanctuary: (warded, attacker) => `Sanctuary wards ${warded}: what ${attacker} aimed at it is lost.`,
  noticed: (by, hider) => `${by} notices ${hider}, who fails to hide.`,
  lamp: (who, light, lit) => (lit ? `${who} lights a ${light}.` : `${who} puts out the ${light}.`),
  countered: (by, caster) => `${by}'s Counterspell undoes the spell of ${caster}: it comes to nothing (no spell slot is spent).`,
  help: (who, target, how, success) =>
    how === 'distract'
      ? `${who} distracts ${target} with Help: the next attack roll of an ally against it has Advantage.`
      : how === 'assist'
        ? `${who} lends ${target} a hand with Help: their next check to get free has Advantage.`
        : `${who} tends to ${target} with Help: ${success ? 'stable now' : 'to no avail'}.`,
  readied: (who, what, stage, when, target) =>
    stage === 'set'
      ? `${who} is ready: ${what} when an enemy ${when === 'near' ? 'comes within reach' : when === 'attacks' ? 'attacks' : 'casts a spell'}.`
      : stage === 'taken'
        ? `${who} lets go of the readied ${what} at ${target}.`
        : `${who}'s readied ${what} comes to nothing.`,
  foretold: (roll) => ` Next d20: ${roll}.`,
  concentration: (who, spell, kept, dropped = false) => `${who} ${kept ? 'keeps' : dropped ? 'lets go of' : 'loses'} Concentration on ${spell}.`,
  spellBursts: (who, spell) => `${who}'s ${spell} ends and bursts.`,
  combatEnd: (winner, xp) =>
    winner === 'party' ? `The fight is over: the party won${xp > 0 ? ` and gains ${xp} XP` : ''}.` : winner === 'enemy' ? 'The fight is over: the party was defeated.' : 'The fight is over.',

  joined: (name, level, className) => `${name} joined the party: level ${level} ${className}.`,
  left: (name) => `${name} left the party.`,
  gaveWay: (name) => `${name} is dead and gives up its place in the party to a new character.`,
  revived: (name, reason) => `${name} is back among the living (${reason}). Hit Points: 1.`,
  leveledUp: (name, level, classes) => `${name} reached level ${level}${classes ? `: ${classes}` : ''}.`,
  prepared: (name, spells) => `${name} changed prepared spells: ${spells}.`,
  choseAgain: (name, choices) => `${name} changed a choice: ${choices}.`,
  crafted: (name, item) => `${name} made an item with Fast Crafting: ${item}. It lasts until the next Long Rest.`,
  copyingScroll: (spell) => `Copying ${spell} into the spellbook`,
  scrollCopied: (name, spell, gp, hours) => `${name} copied ${spell} from the scroll into the spellbook (${hours} ${hours === 1 ? 'hour' : 'hours'}, ${gp} GP). The scroll crumbled to dust; the spell is in the book now and can be prepared.`,
  scrollSpoiled: (name, item, gp, hours) => `${name} could not get the spell into the spellbook (${hours} ${hours === 1 ? 'hour' : 'hours'}, ${gp} GP): the ${item} crumbled to dust and nothing was written.`,
  scrollFizzled: (who, item) => `${who} could not hold the words of the ${item}: the spell is gone from the scroll and nothing happens.`,
  equipped: (name, armorClass) => `${name} changed equipment: AC ${armorClass}.`,
  attuned: (name, item) => `${name} is now attuned to ${item}.`,
  attuning: (name, item) => `${name} began to attune to ${item}: the next Short Rest completes it.`,
  unattuned: (name, item) => `${name} ended the Attunement to ${item}.`,
  attunedTo: (items) => `attuned to: ${items}`,
  recharged: (items) => `charges back: ${items}`,
  inspired: (name, reason) => `${name} gained Heroic Inspiration${reason ? `: ${reason}` : ''}.`,
  hurt: (name, amount, reason, state, hp) =>
    `${name} took ${amount} damage (${reason})${state === 'dead' ? ' and died' : state === 'down' ? ' and went down: unconscious but stable' : ''}. Hit Points: ${hp}.`,
  healed: (name, amount, reason, hp) => `${name} regained ${amount} Hit Points (${reason}). Hit Points: ${hp}.`,
  afflicted: (name, condition, reason, ends) =>
    `${name} is now ${condition}${reason ? ` (${reason})` : ''}. ${ends === 'short' ? 'It ends with a Short Rest or a Long Rest' : ends === 'long' ? 'It ends with a Long Rest' : 'It lasts until it is cured'}.`,
  relieved: (name, condition, reason) => `${name} is no longer ${condition}${reason ? ` (${reason})` : ''}.`,
  conditionsGone: (conditions) => `ended: ${conditions}`,
  exhaustion: (name, level, reason, dead) => (level > 0 ? `${name} now has Exhaustion ${level}${reason ? ` (${reason})` : ''}${dead ? ' and died of it' : ''}.` : `${name} has no Exhaustion left.`),
  exhaustionLeft: (level) => (level > 0 ? `Exhaustion down to ${level}` : 'Exhaustion gone'),
  cursed: (name, curse, source) => `${name} is cursed: ${curse} (${source}).`,
  uncursed: (name, lifted) => `The curse on ${name} is lifted: ${lifted}.`,
  restCursed: (curse) => `the rest did nothing against the curse of ${curse}`,
  wasted: (name, curse, lost, hpMax) => `${curse}: the Hit Point maximum of ${name} dropped by ${lost}, to ${hpMax}.`,
  wentWithout: (name, foodDays, saved, water, exhaustion, dead) =>
    `${name} went the day without ${[foodDays !== undefined ? 'food' : '', water ? 'water' : ''].filter(Boolean).join(' and ')}${foodDays !== undefined && foodDays > 1 ? ` (day ${foodDays} without food)` : ''}${saved !== undefined ? `; ${saved ? 'made' : 'failed'} the Constitution saving throw against the hunger` : ''}${exhaustion !== undefined ? `. Exhaustion ${exhaustion}` : ''}${dead ? ' and died' : ''}.`,
  playedOut: (name, conditions, rounds, damage, reason, state, hp) =>
    `${name} ${[conditions && `was ${conditions}`, damage > 0 && `took ${damage} more damage`].filter(Boolean).join(' and ') || 'fought it off'} over ${rounds} ${rounds === 1 ? 'round' : 'rounds'}${reason ? ` (${reason})` : ''}${state === 'dead' ? ' and died' : state === 'down' ? ' and went down: unconscious but stable' : conditions ? ', then shook it off' : ''}. Hit Points: ${hp}.`,
  lingering: (name, source, success, damage, ended, state, hp) =>
    `${source}: ${name} ${success ? 'made' : 'failed'} the saving throw at midnight${damage !== undefined ? ` and took ${damage} damage` : ''}${state === 'dead' ? ' and died' : state === 'down' ? ' and went down' : ''}${ended ? '; the poison is over' : ''}. Hit Points: ${hp}.`,
  gainedXp: (name, amount, reason) => `${name} gained ${amount} XP (${reason}).`,
  fightReason: 'the fight',
  raised: (name, level) => `${name} was given enough XP for level ${level} for this scenario and can level up.`,
  caughtUp: (name, amount) => `${name} gained ${amount} XP to keep up with the party.`,
  received: (name, items) => `${name} received: ${items}.`,
  paid: (name, gp, items) => (items ? `${name} paid ${coinsText(gp)} and received: ${items}.` : `${name} paid ${coinsText(gp)}.`),
  handedOver: (from, to, items) => `${from} handed ${to}: ${items}.`,
  sharedOut: (name, gp, each) => `${name} split ${coinsText(gp)} evenly with the party: ${coinsText(each)} each.`,
  wareSet: (seller, ware, gp, left) => `On ${seller}'s counter: ${ware}, ${coinsText(gp)}${left !== undefined ? `, ${left} of them` : ''}.`,
  wareGone: (seller, ware) => `${seller} no longer sells ${ware}.`,
  withoutFocus: (name) => `Spells ask for their components at this table now. ${name} carries neither a Spellcasting Focus nor a Component Pouch, and cannot cast the spells that need one until it has either.`,
  takenBack: (name, items) => `The GM took back from ${name}: ${items}.`,
  bought: (name, seller, items, gp) => `${name} bought from ${seller} for ${coinsText(gp)}: ${items}.`,
  sold: (name, seller, items, gp) => `${name} sold to ${seller} for ${coinsText(gp)}: ${items}.`,
  findReason: (name, what) => `What ${name} finds: ${what}`,
  shortRest: (name, parts, hp) => `${name} took a Short Rest${parts.length > 0 ? `: ${parts.join('; ')}` : ''}. Hit Points: ${hp}.`,
  longRest: (name, parts, hp) => `${name} took a Long Rest: Hit Points ${hp}, every spell slot and feature is back${parts.map((part) => `; ${part}`).join('')}.`,
  spentHitDice: (dice, hp) => `spent ${dice} Hit Point Dice and regained ${hp} Hit Points`,
  noHitDice: 'no Hit Point Dice left to spend, so a Short Rest restores no more Hit Points (a Long Rest brings all of them back)',
  slotsBack: (levels, feature) => `spell slots back${feature ? ` with ${feature}` : ''}: ${levels.map((level) => `level ${level}`).join(', ')}`,
  resourcesBack: (names) => `back: ${names}`,
  memorizeSpell: 'can change one prepared spell with Memorize Spell',
  mayPrepare: (change) => (change === 'all' ? 'can change prepared spells' : change === 'one' ? 'can change one prepared spell' : ''),
  mayChooseAgain: (features) => `can choose ${features} again`,
  mayCraft: 'can make an item with Fast Crafting',

  unreadable: 'The message could not be read.',
  invalidMessage: 'Invalid message.',
  alreadySeated: 'This connection already sits at a table.',
  gmBusy: 'The GM is narrating right now; try again when it is done.',
  noGm: 'A practice fight has no Game Master: there is only the fight.',
  gmStopped: (by: string) => `${by} stopped the GM’s turn. What was rolled and done until then stands. Write again to go on.`,
  gmTooSlow: (seconds: number) => `The GM did not finish within ${seconds} seconds and was stopped. What was rolled and done until then stands. Write again to go on.`,
  gmTurnsSpent: (most: number) => `The table’s ${most} GM turns for today are used up. It goes on after midnight, or once the limit in the table settings is raised.`,
  gmMoneySpent: (usd: number) => `The table’s GM spending limit of ${usd} dollars for today is reached. It goes on after midnight, or once the limit in the table settings is raised.`,
  alreadySpoken: 'You have said what you do this time. To change it, take it back first.',
  gmNotCancelled: 'The GM’s turn cannot be stopped at this table. The founder of the party can allow it in the table settings.',
  actionTooLong: (most: number) => `A message can be ${most} characters at most.`,
  ownerOnly: 'Only its owner can change this character.',
  founderChangesScenario: 'Only the founder of the party can change the scenario in play.',
  gmChangesScenario: 'Only the Game Master can change the scenario in play.',
  notGm: 'Only the Game Master can do that.',
  gmPlaysNoCharacter: 'The Game Master plays no character. Hand the GM seat over first to play one.',
  gmNarrates: 'The Game Master does not write actions but tells the story: use the narration box of the GM screen.',
  gmSeatNotYours: 'Only the Game Master can hand the GM seat over; with the GM away from the table, the founder of the party can take it.',
  gmSeatUnknown: 'That person is not a member of this table.',
  gmNoteAway: (name: string) => `${name} is not at the table right now; the note was not sent.`,
  gmSaysNothing: 'Write what you tell, or an option to offer.',
  gmActionUnknown: (name: string) => `There is no GM action "${name}" right now.`,
  gmActionFields: (what: string) => `The fields of the action are missing or wrong: ${what}`,
  gmHandover: (text: string) => `The story so far: ${text}`,
  zones: ['Near', 'Far'] as readonly string[],
  gmUndid: 'The GM took the last move back: the move above did not happen.',
  gmWares: (seller, count) => `${seller} lays out ${count} kinds of wares. The players see the shop on their screens.`,
  abilityRolls: (name, times) => `${name}'s ability scores were rolled with 4d6: ${times} ${times === 1 ? 'roll' : 'rolls'}.`,
  gmWaresAway: (seller) => `${seller} puts the wares away.`,
  gmFound: (who, what, id, d20, gp, offers, gearGp) => `${who} rolled d20 ${d20} for "${what}": ${offers.length > 0 ? `a magic item, one of: ${offers.join(', ')}` : gearGp > 0 ? `equipment worth ${gearGp} GP or less, or an ordinary thing worth ${gp} GP` : `something of use, worth ${gp} GP`}. It waits for the player's answer (${id}).`,
  gmFoundNothing: (who, place, d20) => `d20 ${d20} for ${who}: nothing of use in ${place}.`,
  gmMoved: (place, minutes) => `The party is now at ${place}.${minutes > 0 ? ` The way took ${minutes} minutes.` : ''}`,
  gmRecorded: (name, again) => `World note ${again ? 'updated' : 'added'}: ${name}.`,
  gmClue: (text) => `A clue is in the players' journal: ${text}`,
  gmFlag: (text, due) => `Recorded: ${text}${due.length > 0 ? ` A reward waits to be given: ${due.join(', ')}.` : ''}`,
  gmClock: (name, at, of, now) => (at === 0 || now === undefined ? `${name}: no step taken yet.` : `${name}: step ${at} of ${of}${at === of ? ' (the clock has run out)' : ''}. Now: ${now}`),
  npcRolled: (name, d20, bonus, total, dc) => `${name}: d20 ${d20}${bonus === 0 ? '' : bonus > 0 ? ` + ${bonus}` : ` - ${-bonus}`} = ${total}.${dc !== undefined ? ` DC ${dc}: ${total >= dc ? 'success' : 'failure'}.` : ''}`,
  npcAgainst: (name) => `against ${name}`,
  npcBeaten: (name, theirs, who, own) => (own >= theirs ? `${who} rolled ${own} and beat ${name} (${theirs}).` : `${name} won with ${theirs}; ${who} rolled ${own}.`),
  restGoesOn: 'The Short Rest went on without waiting; the game chose for those who had not.',
  rollWithdrawn: (name: string) => `The GM took back the roll asked of ${name}.`,
  xpTakenBack: (name: string, xp: number) => `The GM took ${xp} XP back from ${name}.`,
  gmRefused: (code: string): string =>
    code === 'unknown-character'
      ? 'No character by that name was found.'
      : code === 'in-combat'
        ? 'This cannot be done while a fight is going on.'
        : code === 'not-in-combat'
          ? 'A fight has to be going on for this.'
          : code === 'no-roll'
            ? 'No roll is waiting.'
            : code === 'waivable'
              ? 'A rule of the game is against this. As the GM you can do it all the same.'
              : 'The game did not accept this. The detail says why.',
  reinforced: (names: string, side: 'party' | 'enemy' = 'enemy') => (side === 'party' ? `Joined the fight on the party's side: ${names}.` : `More enemies join the fight: ${names}.`),
  gmAdjusted: (name: string, what: string) => `The GM set it right: ${name}${what ? ` (${what})` : ''}.`,
  gmChanges: (change: GmChange, secret = false): string =>
    [
      change.remove ? 'out of the fight' : '',
      change.name ? `now called ${change.name}` : '',
      change.hp !== undefined && !change.remove ? (secret ? 'Hit Points changed' : `${change.hp} HP`) : '',
      change.hpMax !== undefined ? (secret ? 'Hit Point maximum changed' : `Hit Point maximum ${change.hpMax}`) : '',
      change.tempHp !== undefined ? (secret ? 'temporary HP changed' : `${change.tempHp} temporary HP`) : '',
      change.ac !== undefined ? (secret ? 'AC' : `AC ${change.ac}`) : '',
      change.addCondition ? `${title(change.addCondition)} added` : '',
      change.endCondition ? `${title(change.endCondition)} ended` : '',
      change.at && !change.remove ? 'moved' : '',
      change.side && !change.remove ? { party: 'now on the party\'s side', enemy: 'now the party\'s enemy', neutral: 'now on nobody\'s side' }[change.side] : '',
      change.spend ? `spent its ${change.spend === 'action' ? 'Action' : 'Bonus Action'}` : '',
    ]
      .filter(Boolean)
      .join(', '),
  gmTurnOf: (name: string) => `It is ${name}'s turn.`,
  rolled: (name: string, what: string, save: boolean, total: number, dc: number, success: boolean) => `${name}, ${title(what)} ${save ? 'saving throw' : 'check'}: ${total}, DC ${dc}. ${success ? 'Success.' : 'Failure.'}`,
  groupRoll: (take: 'lowest' | 'highest', name: string, total: number, dc: number, success: boolean) =>
    `The ${take} roll counts for the party: ${name}, ${total} (DC ${dc}). ${success ? 'Success.' : 'Failure.'}`,
  gmGaveSlots: (name: string) => `The Game Master gave ${name} every spell slot back.`,
  gmGavePoints: (name: string) => `The Game Master gave ${name} every use of its class features back.`,
  gmGaveLevel: (name: string, level: number) => `The Game Master opened level ${level} for ${name}.`,
  gmJoined: (names: string) => `Joined the fight: ${names}. They act at the end of the round.`,
  gmStands: (name: string, now: { hp: number; hpMax: number; tempHp: number; conditions: string[]; gone: boolean } | undefined, over: boolean) =>
    now?.gone ? `${name} is out of the fight.${over ? ' The fight is over.' : ''}` : `${name}: ${now ? `${now.hp}/${now.hpMax} HP${now.tempHp ? `, ${now.tempHp} temporary` : ''}${now.conditions.length > 0 ? `, ${now.conditions.join(', ')}` : ''}` : 'the fight is over'}.${over && now ? ' The fight is over.' : ''}`,
  nothingToResume: 'You have no saved place in this scenario. You can start it from the beginning.',
  playedByOther: 'Another player is playing this character.',
  pickCharacter: 'Pick a character before you cast a spell.',
  diceSyntax: 'The dice expression could not be understood.',
  invalidBuild: 'The character does not follow the rules.',
  invalidDraft: 'Invalid character draft.',
  gmFailed: (why) => `The GM could not answer. ${en.gmTrouble[why]}`,
  gmTrouble: {
    'sign-in': 'The host has to sign in to their Claude account again.',
    key: 'The AI did not accept the API key; the host has to enter a new one.',
    credit: 'The AI account has run out of credit or quota; the host has to look at it.',
    limit: 'The AI’s usage limit has been reached. Wait a little and write again.',
    busy: 'The AI’s servers are overloaded or down right now. Write again in a moment.',
    model: 'The chosen AI model was not found; the host has to choose another one.',
    refused: 'The AI refused to tell this scene. Say what you do in other words.',
    network: 'The AI could not be reached. Check the host’s internet connection and write again.',
    local: 'The AI on the host’s computer is not ready. The setup panel says more.',
    unknown: 'Write again. If it goes on, the host’s setup panel says more.',
  },
  unexpected: 'Something unexpected went wrong on the server.',
};

export const PHRASES: Readonly<Record<Language, Phrases>> = { tr, en };
