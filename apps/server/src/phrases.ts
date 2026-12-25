import { PRISMATIC_COLORS, type ConditionSpan, type HelpKind } from '@dnd/rules-engine';
import { DEFAULT_LANGUAGE, LANGUAGES, type Language } from '@dnd/srd-data';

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
}
/** A D&D term as it is printed: "blinded" reads "Blinded". */
const titled = (term: string): string => term.replace(/\b\w/g, (letter) => letter.toUpperCase());

/**
 * Every sentence the server writes for the players, in each language the game
 * can be played in. The rules terms stay in English in all of them, as in the
 * rulebooks; only the words around them change. The Turkish table is the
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
  const narrow = back ? (rounded ? 'u' : 'ı') : rounded ? 'ü' : 'i';
  const wide = back ? 'a' : 'e';
  const suffix =
    grammaticalCase === 'dative'
      ? `${endsInVowel ? 'y' : ''}${wide}`
      : grammaticalCase === 'accusative'
        ? `${endsInVowel ? 'y' : ''}${narrow}`
        : `${endsInVowel ? 'n' : ''}${narrow}n`;
  return `${name}'${suffix}`;
}

/* ------------------------------ the sentences ------------------------------ */

type DeathSaveResult = 'success' | 'failure' | 'stable' | 'dead' | 'revived';
type AttackResult = 'critical' | 'hit' | 'miss';

/** What an attack roll had to beat, as it follows the roll in the log: ", AC 17, Half Cover". The terms stay English in every language. */
const against = (armorClass: number | undefined, cover: string): string => `${armorClass === undefined ? '' : `, AC ${armorClass}`}${cover ? `, ${cover}` : ''}`;
type SpellChange = 'all' | 'one' | undefined;

/** What is added to a die, after the die: " + 1", " - 4", and nothing for nothing. */
const added = (modifier: number): string => (modifier === 0 ? '' : modifier > 0 ? ` + ${modifier}` : ` - ${-modifier}`);

const tr = {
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
  escape: (who: string): string => `${who} tutuştan kurtulmaya çalışıyor.`,
  action: (who: string, action: string, bonus: boolean): string => `${who} ${action} yapıyor${bonus ? ' (Bonus Action)' : ''}.`,
  /** `armorClass` is left out for a target whose Armor Class is not the table's to know. `cover` names the cover the target had, if any. */
  attack: (attacker: string, target: string, attack: string, roll: string, armorClass: number | undefined, result: AttackResult, cover = ''): string =>
    `${attacker}, ${withSuffix(target, 'dative')} ${attack} ile saldırıyor: ${roll}${against(armorClass, cover)}, ${result === 'critical' ? 'Critical Hit' : result === 'hit' ? 'isabet' : 'ıska'}.`,
  damage: (who: string, amount: number, types: string, details: string): string => `${who}, ${amount} ${types} damage alıyor (${details}).`,
  adjustments: { halved: 'yarıya indi', reduced: 'azaltıldı' },
  /** Why a roll had Advantage or Disadvantage, where no rule has a name for it: by the words the rules engine uses. */
  circumstances: {
    'enemy within 5 feet': '5 ft içinde düşman var',
    'long range': 'uzun menzil',
    underwater: 'su altı',
    'species trait': 'species özelliği',
    'high ground': 'yüksek yer',
    'low ground': 'alçak yer',
    'target Prone': 'hedef Prone',
    'target Blinded': 'hedef Blinded',
    'target Restrained': 'hedef Restrained',
    'target dancing': 'hedef dans ediyor',
    'target helpless': 'hedef kendini koruyamıyor',
    'target reckless': 'hedef Reckless Attack yaptı',
    'unseen attacker': 'hedef saldıranı görmüyor',
    'unseen target': 'hedef görünmüyor',
    hurt: 'hasar aldı',
    'in a fight': 'dövüş sırasında',
    'Heavy weapon': 'Heavy silah',
  },
  heal: (who: string, amount: number, source: string): string => `${who}, ${amount} Hit Points kazanıyor (${source}).`,
  /** `from`: the spell, feature or attack that brought it. */
  condition: (who: string, condition: string, added: boolean, from?: string): string => `${who} artık ${condition}${added ? '' : ' değil'}${from ? ` (${from})` : ''}.`,
  effect: (who: string, effect: string, added: boolean): string => `${who}: ${effect} etkisi ${added ? 'başladı' : 'bitti'}.`,
  effectNames: {
    'mark-free': "Hunter's Mark (yeni hedefe taşınabilir)",
    'hex-free': 'Hex (yeni hedefe taşınabilir)',
    'no-regeneration': 'Regeneration (bu tur yok)',
    'displacement-down': 'Cloak of Displacement (hasar aldı, sıradaki turuna kadar etkisiz)',
    'no-reactions': 'Reaction yok',
    ethereal: 'Blink (sıradaki turuna kadar Ethereal Plane’de)',
    'resilient-sphere': 'Resilient Sphere (içeri de dışarı da hiçbir şey geçmez)',
    'no-healing': 'Hit Points geri kazanamaz',
    inured: 'Yaratığın aurasına bağışık',
  },
  deathSave: (who: string, natural: number, result: DeathSaveResult, successes: number, failures: number, modifier = 0): string => {
    const told = { success: 'başarılı', failure: 'başarısız', stable: 'stabil hale geldi', dead: 'öldü', revived: '1 Hit Point ile kendine geldi' }[result];
    return `${who}, Death Saving Throw: d20 ${natural}${added(modifier)}, ${told} (${successes} başarı, ${failures} başarısızlık).`;
  },
  down: (who: string): string => `${who}, 0 Hit Points: yere düştü.`,
  stabilized: (who: string): string => `${who} stabil hale geldi: 0 Hit Points ile Unconscious, artık Death Saving Throw atmıyor.`,
  knockedOut: (who: string): string => `${who} bayıltıldı: 1 Hit Point ile Unconscious, öldürülmedi.`,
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
      ? `${caster}, ${item.name} ile ${spell} büyüsünü yapıyor (${item.level > 0 ? `${item.level}. seviye` : 'cantrip'}${item.charges > 0 ? `, ${item.charges} charge` : ''}).`
      : `${caster} ${spell} büyüsünü yapıyor${slotLevel > 0 ? ` (${slotLevel}. seviye spell slot)` : ritual ? ' (Ritual olarak, slot harcamadan)' : ''}.`,
  spellStored: (caster: string, spell: string, slotLevel: number, item: string, holder?: string): string =>
    `${caster}, ${spell} büyüsünü ${holder ? `${holder} üzerindeki ` : ''}${item} içine yapıyor (${slotLevel}. seviye spell slot): büyü orada bekliyor.`,
  narrativeSpell: ' Kural motoru burada bir şey uygulamıyor: ne olduğunu GM anlatır.',
  wildMagic: (who: string, roll: number, text: string): string => `${who} için Wild Magic Surge (d100 ${roll}): ${text}`,
  tamedSurge: (who: string, text: string): string => `${who} Tamed Surge ile tablodan seçti: ${text}`,
  prismaticLayer: (who: string, layer: number, last: boolean): string =>
    `${who} Prismatic Wall'un ${['kırmızı', 'turuncu', 'sarı', 'yeşil', 'mavi', 'çivit', 'mor'][layer - 1] ?? ''} katmanını yıktı${last ? '; duvar söndü' : ''}`,
  prayerAway: (who: string, rests: number): string => `Divine Intervention ${who} için ${rests} Long Rest boyunca yanıt vermeyecek.`,
  feature: (who: string, feature: string): string => `${who} ${feature} kullanıyor.`,
  sanctuary: (warded: string, attacker: string): string => `Sanctuary ${warded} adlı hedefi koruyor: ${attacker} ona yönelttiği hamleyi boşa harcadı.`,
  noticed: (by: string, hider: string): string => `${by}, ${hider} adlı yaratığı fark etti: saklanamadı.`,
  lamp: (who: string, light: string, lit: boolean): string => (lit ? `${who} ${light} yakıyor.` : `${who} ${light} ışığını söndürüyor.`),
  countered: (by: string, caster: string): string => `${by} Counterspell ile ${caster} adlı yaratığın büyüsünü bozdu: büyü boşa gitti (spell slot harcanmaz).`,
  help: (who: string, target: string, how: HelpKind, success: boolean): string =>
    how === 'distract'
      ? `${who} Help ile ${target} adlı düşmanın dikkatini dağıtıyor: bir müttefikin ona yapacağı ilk saldırı Advantage ile atılır.`
      : how === 'assist'
        ? `${who} Help ile ${target} adlı dostuna el veriyor: kurtulmak için atacağı ilk zar Advantage ile atılır.`
        : `${who} Help ile ${target} için ilk yardıma girişti: ${success ? 'artık stabil' : 'durduramadı'}.`,
  foretold: (roll: number): string => ` Sıradaki d20: ${roll}.`,
  concentration: (who: string, spell: string, kept: boolean, dropped = false): string => `${who} ${spell} için Concentration'ı ${kept ? 'koruyor' : dropped ? 'bırakıyor' : 'kaybediyor'}.`,
  spellBursts: (who: string, spell: string): string => `${who} adlı karakterin ${spell} büyüsü sona erdi ve patladı.`,
  combatEnd: (winner: 'party' | 'enemy' | 'none', xp: number): string =>
    winner === 'party' ? `Savaş bitti: parti kazandı${xp > 0 ? ` ve ${xp} XP kazanıyor` : ''}.` : winner === 'enemy' ? 'Savaş bitti: parti yenildi.' : 'Savaş bitti.',

  /* what happens to a character outside a fight */
  joined: (name: string, level: number, className: string): string => `${name} partiye katıldı: ${level}. seviye ${className}.`,
  left: (name: string): string => `${name} partiden ayrıldı.`,
  gaveWay: (name: string): string => `${name} öldü; partideki yerini yeni bir karaktere bırakıyor.`,
  revived: (name: string, reason: string): string => `${name} hayata döndü (${reason}). Hit Points: 1.`,
  leveledUp: (name: string, level: number): string => `${name} ${level}. seviyeye ulaştı.`,
  prepared: (name: string, spells: string): string => `${name} hazırladığı büyüleri değiştirdi: ${spells}.`,
  choseAgain: (name: string, choices: string): string => `${name} seçimini değiştirdi: ${choices}.`,
  crafted: (name: string, item: string): string => `${name} Fast Crafting ile bir eşya yaptı: ${item}. Bir sonraki Long Rest'e kadar dayanır.`,
  equipped: (name: string, armorClass: number): string => `${name} ekipman değiştirdi: AC ${armorClass}.`,
  attuned: (name: string, item: string): string => `${name} artık ${item} ile Attunement kurdu.`,
  attuning: (name: string, item: string): string => `${name} ${item} ile Attunement kurmaya başladı: bir sonraki Short Rest'te tamamlanır.`,
  unattuned: (name: string, item: string): string => `${name} ${item} ile Attunement'ı bitirdi.`,
  attunedTo: (items: string): string => `Attunement kuruldu: ${items}`,
  recharged: (items: string): string => `geri gelen charge: ${items}`,
  inspired: (name: string, reason: string | undefined): string => `${name} Heroic Inspiration kazandı${reason ? `: ${reason}` : ''}.`,
  hurt: (name: string, amount: number, reason: string, state: 'dead' | 'down' | undefined, hp: number): string =>
    `${name} ${amount} damage aldı (${reason})${state === 'dead' ? ' ve öldü' : state === 'down' ? ' ve yere düştü: baygın ama stabil' : ''}. Hit Points: ${hp}.`,
  healed: (name: string, amount: number, reason: string, hp: number): string => `${name} ${amount} Hit Points kazandı (${reason}). Hit Points: ${hp}.`,
  afflicted: (name: string, condition: string, reason: string | undefined, ends: ConditionSpan): string =>
    `${name} artık ${condition}${reason ? ` (${reason})` : ''}. ${ends === 'short' ? 'Short Rest ya da Long Rest ile geçer' : ends === 'long' ? 'Long Rest ile geçer' : 'Tedavi edilene kadar sürer'}.`,
  relieved: (name: string, condition: string, reason: string | undefined): string => `${name} artık ${condition} değil${reason ? ` (${reason})` : ''}.`,
  conditionsGone: (conditions: string): string => `geçenler: ${conditions}`,
  exhaustion: (name: string, level: number, reason?: string, dead?: boolean): string =>
    level > 0 ? `${name} artık Exhaustion ${level} seviyesinde${reason ? ` (${reason})` : ''}${dead ? ' ve bundan öldü' : ''}.` : `${name} üzerinde Exhaustion kalmadı.`,
  exhaustionLeft: (level: number): string => (level > 0 ? `Exhaustion ${level} seviyesine indi` : 'Exhaustion geçti'),
  /** A curse was laid on a creature, and what cursed one was lifted. */
  cursed: (name: string, curse: string, source: string): string => `${name} lanetlendi: ${curse} (${source}).`,
  uncursed: (name: string, lifted: string): string => `${name} üzerindeki lanet kalktı: ${lifted}.`,
  /** In a rest's summary: the curse that kept it from giving Hit Points, or anything. */
  restCursed: (curse: string): string => `${curse} laneti yüzünden dinlenme işe yaramadı`,
  /** Mummy Rot as a day turns. */
  wasted: (name: string, curse: string, lost: number, hpMax: number): string => `${curse}: ${name} için Hit Point maximum ${lost} düştü, artık ${hpMax}.`,
  /** `foodDays`: the days in a row without food, when this was one; `saved`: the save against the hunger, when one was rolled. */
  wentWithout: (name: string, foodDays: number | undefined, saved: boolean | undefined, water: boolean, exhaustion: number | undefined, dead: boolean): string =>
    `${name} günü ${[foodDays !== undefined ? 'yemeksiz' : '', water ? 'susuz' : ''].filter(Boolean).join(' ve ')} geçirdi${foodDays !== undefined && foodDays > 1 ? ` (yemeksiz ${foodDays}. gün)` : ''}${saved !== undefined ? `; açlığa karşı Constitution saving throw ${saved ? 'başardı' : 'başaramadı'}` : ''}${exhaustion !== undefined ? `. Exhaustion ${exhaustion}` : ''}${dead ? ' ve öldü' : ''}.`,
  playedOut: (name: string, conditions: string, rounds: number, damage: number, reason: string | undefined, state: 'dead' | 'down' | undefined, hp: number): string =>
    `${name} ${rounds} tur boyunca ${[conditions && `${conditions} kaldı`, damage > 0 && `${damage} damage daha aldı`].filter(Boolean).join(', ') || 'direndi'}${reason ? ` (${reason})` : ''}${state === 'dead' ? ' ve öldü' : state === 'down' ? ' ve yere düştü: baygın ama stabil' : conditions ? ', sonra etkisi geçti' : ''}. Hit Points: ${hp}.`,
  lingering: (name: string, source: string, success: boolean, damage: number | undefined, ended: boolean, state: 'dead' | 'down' | undefined, hp: number): string =>
    `${source}: ${name} gece yarısında saving throw ${success ? 'başardı' : 'başaramadı'}${damage !== undefined ? `, ${damage} damage aldı` : ''}${state === 'dead' ? ' ve öldü' : state === 'down' ? ' ve yere düştü' : ''}${ended ? '; zehrin etkisi bitti' : ''}. Hit Points: ${hp}.`,
  gainedXp: (name: string, amount: number, reason: string): string => `${name} ${amount} XP kazandı (${reason}).`,
  fightReason: 'savaş',
  raised: (name: string, level: number): string => `${withSuffix(name, 'dative')} bu senaryo için ${level}. seviyeye yetecek XP verildi: seviye atlayabilir.`,
  caughtUp: (name: string, amount: number): string => `${name} partinin gerisinde kalmasın diye ${amount} XP aldı.`,
  received: (name: string, items: string): string => `${name} şunları aldı: ${items}.`,
  handedOver: (from: string, to: string, items: string): string => `${from}, ${withSuffix(to, 'dative')} şunları verdi: ${items}.`,
  takenBack: (name: string, items: string): string => `GM, ${withSuffix(name, 'genitive')} çantasından şunları geri aldı: ${items}.`,
  bought: (name: string, seller: string, items: string, gp: number): string => `${name}, ${seller} adlı satıcıdan ${gp} GP ödeyip şunu satın aldı: ${items}.`,
  sold: (name: string, seller: string, items: string, gp: number): string => `${name}, ${seller} adlı satıcıya ${gp} GP karşılığında şunu sattı: ${items}.`,
  findReason: (name: string, what: string): string => `${name} ne buluyor: ${what}`,
  shortRest: (name: string, parts: string[], hp: number): string => `${name} Short Rest yaptı${parts.length > 0 ? `: ${parts.join('; ')}` : ''}. Hit Points: ${hp}.`,
  longRest: (name: string, parts: string[], hp: number): string =>
    `${name} Long Rest yaptı: Hit Points ${hp}, bütün spell slot ve özellikler yenilendi${parts.map((part) => `; ${part}`).join('')}.`,
  spentHitDice: (dice: number, hp: number): string => `${dice} Hit Point Dice harcayıp ${hp} Hit Points kazandı`,
  noHitDice: 'harcayacak Hit Point Dice kalmadı, bu yüzden Short Rest eksik Hit Points değerini yenilemiyor (Long Rest hepsini geri getirir)',
  slotsBack: (levels: number[]): string => `geri gelen spell slot: ${levels.map((level) => `${level}. seviye`).join(', ')}`,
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
  reinforced: (names: string) => `Savaşa yeni düşmanlar katıldı: ${names}.`,
  gmAdjusted: (name: string, what: string) => `GM düzeltti: ${name}${what ? ` (${what})` : ''}.`,
  gmChanges: (change: GmChange, secret = false): string =>
    [
      change.remove ? 'savaştan çıktı' : '',
      change.name ? `adı artık ${change.name}` : '',
      change.hp !== undefined && !change.remove ? (secret ? 'HP değişti' : `HP ${change.hp}`) : '',
      change.hpMax !== undefined ? (secret ? 'en yüksek HP değişti' : `en yüksek HP ${change.hpMax}`) : '',
      change.tempHp !== undefined ? (secret ? 'geçici HP değişti' : `geçici HP ${change.tempHp}`) : '',
      change.ac !== undefined ? (secret ? 'AC' : `AC ${change.ac}`) : '',
      change.addCondition ? `${titled(change.addCondition)} eklendi` : '',
      change.endCondition ? `${titled(change.endCondition)} kalktı` : '',
      change.at && !change.remove ? 'yeri değişti' : '',
    ]
      .filter(Boolean)
      .join(', '),
  gmTurnOf: (name: string) => `Sıra ${name} üzerinde.`,
  rolled: (name: string, what: string, save: boolean, total: number, dc: number, success: boolean) => `${name}, ${titled(what)} ${save ? 'saving throw' : 'check'}: ${total}, DC ${dc}. ${success ? 'Başarılı.' : 'Başarısız.'}`,
  groupRoll: (take: 'lowest' | 'highest', name: string, total: number, dc: number, success: boolean) =>
    `Parti için ${take === 'lowest' ? 'en düşük' : 'en yüksek'} zar sayılır: ${name}, ${total} (DC ${dc}). ${success ? 'Başarılı.' : 'Başarısız.'}`,
  gmGaveSlots: (name: string) => `GM ${name} için bütün spell slot'ları geri verdi.`,
  gmGavePoints: (name: string) => `GM ${name} için sınıf özelliklerinin bütün kullanımlarını geri verdi.`,
  gmGaveLevel: (name: string, level: number) => `GM ${name} için ${level}. seviyeyi açtı.`,
  gmJoined: (names: string) => `Savaşa katıldı: ${names}. Round sonunda oynarlar.`,
  gmStands: (name: string, now: { hp: number; hpMax: number; tempHp: number; conditions: string[]; gone: boolean } | undefined, over: boolean) =>
    `${name}: ${now ? `${now.hp}/${now.hpMax} HP${now.tempHp ? `, ${now.tempHp} geçici` : ''}${now.conditions.length > 0 ? `, ${now.conditions.join(', ')}` : ''}${now.gone ? ', savaştan çıktı' : ''}` : 'savaş bitti'}.${over && now ? ' Savaş bitti.' : ''}`,
  nothingToResume: 'Bu senaryoda saklanan bir yeriniz yok. Baştan başlatabilirsiniz.',
  playedByOther: 'Bu karakteri başka bir oyuncu oynuyor.',
  pickCharacter: 'Büyü yapmak için önce bir karakter seç.',
  diceSyntax: 'Zar ifadesi anlaşılamadı.',
  invalidBuild: 'Karakter kurallara uymuyor.',
  invalidDraft: 'Geçersiz karakter taslağı.',
  gmFailed: 'GM yanıt veremedi. Sunucu günlüğüne bak; giriş, API anahtarı ya da kullanım limiti sorun olabilir.',
  unexpected: 'Sunucuda beklenmeyen bir hata oldu.',
};

export type Phrases = typeof tr;

const en: Phrases = {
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
  escape: (who) => `${who} tries to break free of the grapple.`,
  action: (who, action, bonus) => `${who} takes the ${action} action${bonus ? ' (Bonus Action)' : ''}.`,
  attack: (attacker, target, attack, roll, armorClass, result, cover = '') =>
    `${attacker} attacks ${target} with ${attack}: ${roll}${against(armorClass, cover)}, ${result === 'critical' ? 'Critical Hit' : result}.`,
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
  },
  heal: (who, amount, source) => `${who} regains ${amount} Hit Points (${source}).`,
  condition: (who, condition, added, from) => `${who} is ${added ? 'now' : 'no longer'} ${condition}${from ? ` (${from})` : ''}.`,
  effect: (who, effect, added) => `${who}: ${effect} ${added ? 'begins' : 'ends'}.`,
  effectNames: {
    'mark-free': "Hunter's Mark (can move to a new target)",
    'hex-free': 'Hex (can move to a new target)',
    'no-regeneration': 'Regeneration (none this turn)',
    'displacement-down': 'Cloak of Displacement (found out by the damage until its next turn)',
    'no-reactions': 'No Reactions',
    ethereal: 'Blink (on the Ethereal Plane until its next turn)',
    'resilient-sphere': 'Resilient Sphere (nothing passes in or out)',
    'no-healing': 'Cannot regain Hit Points',
    inured: "Immune to the creature's aura",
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
  narrativeSpell: ' The rules engine applies nothing here: the GM tells what comes of it.',
  wildMagic: (who, roll, text) => `Wild Magic Surge for ${who} (d100 ${roll}): ${text}`,
  tamedSurge: (who, text) => `${who} picks from the table with Tamed Surge: ${text}`,
  prismaticLayer: (who, layer, last) => `${who} brings down the ${PRISMATIC_COLORS[layer - 1] ?? ''} layer of the Prismatic Wall${last ? ', and the wall is gone' : ''}`,
  prayerAway: (who, rests) => `Divine Intervention will not answer ${who} again for ${rests} Long Rests.`,
  feature: (who, feature) => `${who} uses ${feature}.`,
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
  foretold: (roll) => ` Next d20: ${roll}.`,
  concentration: (who, spell, kept, dropped = false) => `${who} ${kept ? 'keeps' : dropped ? 'lets go of' : 'loses'} Concentration on ${spell}.`,
  spellBursts: (who, spell) => `${who}'s ${spell} ends and bursts.`,
  combatEnd: (winner, xp) =>
    winner === 'party' ? `The fight is over: the party won${xp > 0 ? ` and gains ${xp} XP` : ''}.` : winner === 'enemy' ? 'The fight is over: the party was defeated.' : 'The fight is over.',

  joined: (name, level, className) => `${name} joined the party: level ${level} ${className}.`,
  left: (name) => `${name} left the party.`,
  gaveWay: (name) => `${name} is dead and gives up its place in the party to a new character.`,
  revived: (name, reason) => `${name} is back among the living (${reason}). Hit Points: 1.`,
  leveledUp: (name, level) => `${name} reached level ${level}.`,
  prepared: (name, spells) => `${name} changed prepared spells: ${spells}.`,
  choseAgain: (name, choices) => `${name} changed a choice: ${choices}.`,
  crafted: (name, item) => `${name} made an item with Fast Crafting: ${item}. It lasts until the next Long Rest.`,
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
  handedOver: (from, to, items) => `${from} handed ${to}: ${items}.`,
  takenBack: (name, items) => `The GM took back from ${name}: ${items}.`,
  bought: (name, seller, items, gp) => `${name} bought from ${seller} for ${gp} GP: ${items}.`,
  sold: (name, seller, items, gp) => `${name} sold to ${seller} for ${gp} GP: ${items}.`,
  findReason: (name, what) => `What ${name} finds: ${what}`,
  shortRest: (name, parts, hp) => `${name} took a Short Rest${parts.length > 0 ? `: ${parts.join('; ')}` : ''}. Hit Points: ${hp}.`,
  longRest: (name, parts, hp) => `${name} took a Long Rest: Hit Points ${hp}, every spell slot and feature is back${parts.map((part) => `; ${part}`).join('')}.`,
  spentHitDice: (dice, hp) => `spent ${dice} Hit Point Dice and regained ${hp} Hit Points`,
  noHitDice: 'no Hit Point Dice left to spend, so a Short Rest restores no more Hit Points (a Long Rest brings all of them back)',
  slotsBack: (levels) => `spell slots back: ${levels.map((level) => `level ${level}`).join(', ')}`,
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
  reinforced: (names: string) => `More enemies join the fight: ${names}.`,
  gmAdjusted: (name: string, what: string) => `The GM set it right: ${name}${what ? ` (${what})` : ''}.`,
  gmChanges: (change: GmChange, secret = false): string =>
    [
      change.remove ? 'out of the fight' : '',
      change.name ? `now called ${change.name}` : '',
      change.hp !== undefined && !change.remove ? (secret ? 'Hit Points changed' : `${change.hp} HP`) : '',
      change.hpMax !== undefined ? (secret ? 'Hit Point maximum changed' : `Hit Point maximum ${change.hpMax}`) : '',
      change.tempHp !== undefined ? (secret ? 'temporary HP changed' : `${change.tempHp} temporary HP`) : '',
      change.ac !== undefined ? (secret ? 'AC' : `AC ${change.ac}`) : '',
      change.addCondition ? `${titled(change.addCondition)} added` : '',
      change.endCondition ? `${titled(change.endCondition)} ended` : '',
      change.at && !change.remove ? 'moved' : '',
    ]
      .filter(Boolean)
      .join(', '),
  gmTurnOf: (name: string) => `It is ${name}'s turn.`,
  rolled: (name: string, what: string, save: boolean, total: number, dc: number, success: boolean) => `${name}, ${titled(what)} ${save ? 'saving throw' : 'check'}: ${total}, DC ${dc}. ${success ? 'Success.' : 'Failure.'}`,
  groupRoll: (take: 'lowest' | 'highest', name: string, total: number, dc: number, success: boolean) =>
    `The ${take} roll counts for the party: ${name}, ${total} (DC ${dc}). ${success ? 'Success.' : 'Failure.'}`,
  gmGaveSlots: (name: string) => `The Game Master gave ${name} every spell slot back.`,
  gmGavePoints: (name: string) => `The Game Master gave ${name} every use of its class features back.`,
  gmGaveLevel: (name: string, level: number) => `The Game Master opened level ${level} for ${name}.`,
  gmJoined: (names: string) => `Joined the fight: ${names}. They act at the end of the round.`,
  gmStands: (name: string, now: { hp: number; hpMax: number; tempHp: number; conditions: string[]; gone: boolean } | undefined, over: boolean) =>
    `${name}: ${now ? `${now.hp}/${now.hpMax} HP${now.tempHp ? `, ${now.tempHp} temporary` : ''}${now.conditions.length > 0 ? `, ${now.conditions.join(', ')}` : ''}${now.gone ? ', out of the fight' : ''}` : 'the fight is over'}.${over && now ? ' The fight is over.' : ''}`,
  nothingToResume: 'You have no saved place in this scenario. You can start it from the beginning.',
  playedByOther: 'Another player is playing this character.',
  pickCharacter: 'Pick a character before you cast a spell.',
  diceSyntax: 'The dice expression could not be understood.',
  invalidBuild: 'The character does not follow the rules.',
  invalidDraft: 'Invalid character draft.',
  gmFailed: 'The GM could not answer. Look at the server log; the sign-in, the API key or a usage limit may be the problem.',
  unexpected: 'Something unexpected went wrong on the server.',
};

export const PHRASES: Readonly<Record<Language, Phrases>> = { tr, en };
