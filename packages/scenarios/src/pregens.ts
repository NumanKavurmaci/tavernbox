import type { CharacterBuild } from '@dnd/rules-engine';
import { DEFAULT_LANGUAGE, type Language } from '@dnd/srd-data';
import { z } from 'zod';
import { text, translate } from './translate.ts';

/**
 * Ready-made level 1 characters, so a player can sit down and play. Each one
 * is a complete CharacterBuild; a test keeps them valid against the rules
 * engine. Names and stories belong to the setting in data/tr/world.json.
 */
export interface Pregen {
  id: string;
  /** One line for the selection screen. */
  tagline: string;
  /** How the character plays, for someone choosing between them. */
  playstyle: string;
  build: CharacterBuild;
}

export const PREGENS: readonly Pregen[] = [
  {
    id: 'bora-demirkol',
    tagline: 'Sözünün eri eski sınır muhafızı; önde durur, ağır vurur.',
    playstyle:
      'En dayanıklı karakter. Chain Mail ve Greatsword ile ön safta dövüşür, Second Wind ile kendi yarasını kapatır. Kuralları en sade olan seçenek; ilk kez oynayanlar için uygun.',
    build: {
      name: 'Bora Demirkol',
      classId: 'fighter',
      level: 1,
      speciesId: 'human',
      size: 'medium',
      speciesSkill: 'persuasion',
      backgroundId: 'soldier',
      abilityMethod: 'standard-array',
      baseAbilities: { str: 15, dex: 12, con: 14, int: 8, wis: 13, cha: 10 },
      backgroundIncreases: { str: 2, con: 1 },
      classSkills: ['perception', 'survival'],
      fightingStyle: 'great-weapon-fighting',
      weaponMasteries: ['greatsword', 'flail', 'javelin'],
      humanFeat: { id: 'alert' },
      kit: 'a',
      backgroundKit: 'kit',
      backstory:
        "Tuzkapı surlarında on yıl nöbet tuttu. Meclis, muhafızların maaşını kesip paralı adamlar tutunca kılıcını alıp ayrıldı. Bir fenerin söndüğü gece kaybolan devriye arkadaşını hâlâ arıyor. Verdiği sözü tutar, tutmayanı da unutmaz.",
    },
  },
  {
    id: 'elvan-sogutgolgesi',
    tagline: 'Yaşlı Koru’dan çıkıp kaçakçılara iz sürmüş keskin gözlü okçu.',
    playstyle:
      'Uzaktan dövüşür: Longbow ve Archery ile isabeti yüksektir. Stealth, Perception ve Survival sayesinde keşifte ve iz sürmede öne çıkar. Yakın dövüşe mecbur kalırsa iki hafif kılıcı vardır.',
    build: {
      name: 'Elvan Söğütgölgesi',
      classId: 'fighter',
      level: 1,
      speciesId: 'elf',
      lineage: 'elven-lineage-wood-elf',
      speciesSkill: 'survival',
      speciesSpellAbility: 'wis',
      backgroundId: 'criminal',
      abilityMethod: 'standard-array',
      baseAbilities: { str: 12, dex: 15, con: 13, int: 10, wis: 14, cha: 8 },
      backgroundIncreases: { dex: 2, con: 1 },
      classSkills: ['perception', 'athletics'],
      fightingStyle: 'archery',
      weaponMasteries: ['longbow', 'shortsword', 'scimitar'],
      kit: 'b',
      backgroundKit: 'kit',
      backstory:
        "Yaşlı Koru'nun kıyısında büyüdü, gençliğinde kaçakçılara orman yollarında kılavuzluk etti. Bir gece taşıdığı sandıklardan ışıkyağı kokusu geldi; o yağın hangi fenerden eksildiğini öğrenince işi bıraktı. Eski ortakları onu hâlâ tanır, o da onların yollarını.",
    },
  },
  {
    id: 'findik-tezayak',
    tagline: 'Kilit, cep ve dar pencere uzmanı; küçük ama gözü kara.',
    playstyle:
      'Gizlenir, kilit açar, tuzak bulur. Dövüşte Sneak Attack ile tek vuruşta büyük hasar verir ama dayanıklılığı düşüktür; bir müttefikin yanında dövüşmek ister. Luck özelliği sayesinde 1 gelen zarları yeniden atar.',
    build: {
      name: 'Fındık Tezayak',
      classId: 'rogue',
      level: 1,
      speciesId: 'halfling',
      backgroundId: 'criminal',
      abilityMethod: 'standard-array',
      baseAbilities: { str: 8, dex: 15, con: 14, int: 13, wis: 12, cha: 10 },
      backgroundIncreases: { dex: 2, con: 1 },
      classSkills: ['acrobatics', 'deception', 'investigation', 'perception'],
      expertise: ['stealth', 'perception'],
      weaponMasteries: ['shortsword', 'dagger'],
      kit: 'a',
      backgroundKit: 'kit',
      backstory:
        "Tuzkapı limanının arka sokaklarında büyüdü. Meclis üyelerinin kasalarını, kimin kime borçlu olduğunu ve hangi bekçinin ne zaman uyukladığını bilir. Çaldığının yarısını liman yetimhanesine bırakır, kalanıyla fazla iyi yaşar. Bir kasada görmemesi gereken bir sözleşme gördüğünden beri kasabadan uzak durmak işine geliyor.",
    },
  },
  {
    id: 'durna-tasocak',
    tagline: 'Nûre’nin ışığını taşıyan, kalkanı da duası kadar sağlam şifacı.',
    playstyle:
      'Grubun şifacısı ve desteği: Cure Wounds ve Healing Word ile yaralıları kaldırır, Bless ile herkesin zarını güçlendirir. Chain Shirt ve Shield sayesinde Armor Class değeri yüksektir, Sacred Flame ile uzaktan da vurur. Hangi büyüyü ne zaman kullanacağını düşünmeyi seven oyuncular için.',
    build: {
      name: 'Durna Taşocak',
      classId: 'cleric',
      level: 1,
      speciesId: 'dwarf',
      backgroundId: 'acolyte',
      abilityMethod: 'standard-array',
      baseAbilities: { str: 10, dex: 12, con: 14, int: 8, wis: 15, cha: 13 },
      backgroundIncreases: { wis: 2, cha: 1 },
      classSkills: ['medicine', 'persuasion'],
      divineOrder: 'thaumaturge',
      cantrips: ['guidance', 'sacred-flame', 'thaumaturgy', 'resistance'],
      preparedSpells: ['bless', 'cure-wounds', 'guiding-bolt', 'shield-of-faith'],
      backgroundFeat: {
        id: 'magic-initiate',
        list: 'cleric',
        ability: 'wis',
        cantrips: ['light', 'spare-the-dying'],
        spell: 'healing-word',
      },
      kit: 'a',
      backgroundKit: 'kit',
      backstory:
        "Kırık Diş Dağları'ndaki bir ocak tapınağında Şafak Nöbetçisi Nûre'ye adandı. Sönen her fenerin ardından tapınağa gelen yetimleri o karşıladı. Dua etmenin yetmediğine karar verip yola çıktı: fenerler neden sönüyor, kendi gözüyle görecek. Sabırlıdır, ama yalan söyleyene karşı sabrı çabuk tükenir.",
    },
  },
  {
    id: 'mirel-yildizgoren',
    tagline: 'Sönen fenerlerin sırrını kitaplarda arayan meraklı büyücü.',
    playstyle:
      'En çok seçeneği olan karakter: Fire Bolt ile uzaktan vurur, Sleep ile dövüşü başlamadan bitirir, Shield ve Mage Armor ile kendini korur. Hit Points değeri en düşük olandır; arkada durmalıdır. Arcana, History ve Investigation ile bilgi işlerinde rakipsizdir.',
    build: {
      name: 'Mirel Yıldızgören',
      classId: 'wizard',
      level: 1,
      speciesId: 'elf',
      lineage: 'elven-lineage-high-elf',
      speciesSkill: 'perception',
      speciesSpellAbility: 'int',
      backgroundId: 'sage',
      abilityMethod: 'standard-array',
      baseAbilities: { str: 8, dex: 14, con: 13, int: 15, wis: 12, cha: 10 },
      backgroundIncreases: { int: 2, con: 1 },
      classSkills: ['investigation', 'insight'],
      cantrips: ['fire-bolt', 'mage-hand', 'minor-illusion'],
      spellbook: ['magic-missile', 'shield', 'mage-armor', 'sleep', 'burning-hands', 'detect-magic'],
      preparedSpells: ['magic-missile', 'shield', 'mage-armor', 'sleep'],
      backgroundFeat: {
        id: 'magic-initiate',
        list: 'wizard',
        ability: 'int',
        cantrips: ['ray-of-frost', 'light'],
        spell: 'thunderwave',
      },
      kit: 'a',
      backgroundKit: 'kit',
      backstory:
        "Fenerciler Loncası'nın Tuzkapı'daki yarı boş arşivinde yetişti. Fenerlerin ışığının sıradan ateş olmadığını, merceklerin içinde başka bir şey bulunduğunu gösteren eski bir defter buldu; ertesi gün defter raftan kayboldu. Soru sormayı bırakmadığı için arşivden nazikçe uzaklaştırıldı.",
    },
  },
  {
    id: 'zeberced-kulkanat',
    tagline: 'Tatlı dilli sahte vaiz; kapıları anahtarla değil sözle açar.',
    playstyle:
      'Konuşarak iş çözer: Deception ve Persuasion için Expertise sahibidir. Dövüşte Sneak Attack kullanır, Command ile bir düşmana tek kelimelik emir verir. Pazarlık, kandırma ve bilgi toplama sahnelerini seven oyuncular için.',
    build: {
      name: 'Zeberced Külkanat',
      classId: 'rogue',
      level: 1,
      speciesId: 'tiefling',
      lineage: 'fiendish-legacy-infernal',
      size: 'medium',
      speciesSpellAbility: 'cha',
      backgroundId: 'acolyte',
      abilityMethod: 'standard-array',
      baseAbilities: { str: 8, dex: 15, con: 12, int: 13, wis: 10, cha: 14 },
      backgroundIncreases: { cha: 2, wis: 1 },
      classSkills: ['deception', 'persuasion', 'stealth', 'perception'],
      expertise: ['deception', 'persuasion'],
      weaponMasteries: ['dagger', 'shortbow'],
      backgroundFeat: {
        id: 'magic-initiate',
        list: 'cleric',
        ability: 'cha',
        cantrips: ['guidance', 'light'],
        spell: 'command',
      },
      kit: 'a',
      backgroundKit: 'kit',
      backstory:
        "Yemin Nöbetçisi Mizan'ın tapınağında büyüdü, cübbeyi giydi ama yemini hiç etmedi. Yıllarca köy köy dolaşıp sahte kutsamalar sattı. Bir köyde kutsadığı fener o gece söndü ve Sis geldi; kimse onu suçlamadı, o kendini suçladı. O günden beri sattığı her yalanın karşılığını bir doğru işle ödemeye çalışıyor.",
    },
  },
  {
    id: 'umay-tasomuz',
    tagline: 'Kırık Diş Dağları’ndan inen, öfkesi çığ gibi gelen dağlı savaşçı.',
    playstyle:
      'En çok hasarı göğüsleyen karakter: Rage sırasında fiziksel darbelere Resistance kazanır ve Greataxe ile ağır vurur. Zırh giymez; Unarmored Defense ile ayakta kalır. Kuralları sadedir: Rage aç, öne atıl, vur. Büyü kullanmaz.',
    build: {
      name: 'Umay Taşomuz',
      classId: 'barbarian',
      level: 1,
      speciesId: 'goliath',
      lineage: 'giant-ancestry-stones-endurance',
      backgroundId: 'soldier',
      abilityMethod: 'standard-array',
      baseAbilities: { str: 15, dex: 13, con: 14, int: 8, wis: 12, cha: 10 },
      backgroundIncreases: { str: 2, con: 1 },
      classSkills: ['perception', 'survival'],
      weaponMasteries: ['greataxe', 'handaxe'],
      kit: 'a',
      backgroundKit: 'kit',
      backstory:
        "Kırık Diş Dağları'nın yüksek obalarında büyüdü; kervanlara geçit bekçiliği yaptı. Koruduğu bir kervan Sis'e girdi ve karşı yakadan yalnızca boş katırlar çıktı. O günden beri öfkesini içinde taşır, borcunu da: kaybolanların adlarını bileğindeki düğümlü ipte sayar. Az konuşur, sözünden dönmez.",
    },
  },
  {
    id: 'ulgar-sessizadim',
    tagline: 'Mizan’ın yemin taşları arasında yetişmiş, yumruğu duasından hızlı keşiş.',
    playstyle:
      'Silahsız ve zırhsız dövüşür: her tur Bonus Action ile fazladan bir Unarmed Strike yapar, hızlıdır ve yakalanması zordur. Hit Points değeri orta düzeydedir; vurup çekilmeyi sevenler için. Guidance ve Healing Word ile gruba küçük destekler de verir.',
    build: {
      name: 'Ulgar Sessizadım',
      classId: 'monk',
      level: 1,
      speciesId: 'orc',
      backgroundId: 'acolyte',
      abilityMethod: 'standard-array',
      baseAbilities: { str: 12, dex: 15, con: 13, int: 8, wis: 14, cha: 10 },
      backgroundIncreases: { wis: 2, int: 1 },
      classSkills: ['acrobatics', 'stealth'],
      classTools: ['flute'],
      backgroundFeat: {
        id: 'magic-initiate',
        list: 'cleric',
        ability: 'wis',
        cantrips: ['guidance', 'light'],
        spell: 'healing-word',
      },
      kit: 'a',
      backgroundKit: 'kit',
      backstory:
        "Bebekken Yemin Nöbetçisi Mizan'ın yol kenarındaki bir tapınağının eşiğine bırakıldı. Keşişler ona önce susmayı, sonra durmayı, en son vurmayı öğretti. Tapınağın yemin taşlarından biri bir gece çatladı; kimin yemininin bozulduğunu öğrenmek için yola çıktı. Sorulara soruyla karşılık verir, yemeğini hep paylaşır.",
    },
  },
  {
    id: 'arslan-tuncpul',
    tagline: 'Fenerleri korumaya ant içmiş, kalkanının arkasına herkesi alan şövalye.',
    playstyle:
      'Hem dayanıklı hem destekçi: Chain Mail ve Shield ile ön safta durur, Lay On Hands ile yaralıları dokunarak iyileştirir. Shield of Faith ve Cure Wounds gibi birkaç büyüsü vardır, nefesiyle Lightning püskürtür. Grubu ayakta tutmayı ve öne geçmeyi aynı anda isteyenler için.',
    build: {
      name: 'Arslan Tunçpul',
      classId: 'paladin',
      level: 1,
      speciesId: 'dragonborn',
      lineage: 'draconic-ancestor-bronze',
      backgroundId: 'soldier',
      abilityMethod: 'standard-array',
      baseAbilities: { str: 15, dex: 10, con: 13, int: 8, wis: 12, cha: 14 },
      backgroundIncreases: { str: 2, con: 1 },
      classSkills: ['persuasion', 'religion'],
      weaponMasteries: ['longsword', 'javelin'],
      preparedSpells: ['cure-wounds', 'shield-of-faith'],
      kit: 'a',
      backgroundKit: 'kit',
      backstory:
        "Tuzkapı'nın deniz muhafızlarında çavuştu. Bir fırtına gecesi limanın fenerine sığınan balıkçıları Sis'ten o feneri yanık tutarak kurtardı; ertesi sabah Şafak Nöbetçisi Nûre'nin adına ant içti: hiçbir ışık onun nöbetinde sönmeyecek. Gururludur, verdiği sözü fazla ciddiye alır, yardım isteyeni geri çevirmez.",
    },
  },
  {
    id: 'yaren-izsuren',
    tagline: 'Yolları, bitkileri ve izleri defterine yazan sabırlı kılavuz.',
    playstyle:
      'Uzaktan ve yakından dövüşebilir: Longbow ile okçuluk yapar, iki hafif kılıcı vardır. Hunter’s Mark ile seçtiği hedefe fazladan hasar verir, Cure Wounds ile yara sarar. Perception, Survival, Stealth ve Nature ile keşifte ve yol bulmada grubun gözüdür.',
    build: {
      name: 'Yaren İzsüren',
      classId: 'ranger',
      level: 1,
      speciesId: 'human',
      size: 'medium',
      speciesSkill: 'insight',
      backgroundId: 'sage',
      abilityMethod: 'standard-array',
      baseAbilities: { str: 12, dex: 15, con: 13, int: 10, wis: 14, cha: 8 },
      backgroundIncreases: { wis: 2, con: 1 },
      classSkills: ['perception', 'survival', 'stealth'],
      weaponMasteries: ['longbow', 'shortsword'],
      preparedSpells: ['cure-wounds', 'ensnaring-strike'],
      backgroundFeat: {
        id: 'magic-initiate',
        list: 'wizard',
        ability: 'wis',
        cantrips: ['light', 'mage-hand'],
        spell: 'detect-magic',
      },
      humanFeat: { id: 'skilled', skills: ['nature', 'animal-handling', 'athletics'] },
      kit: 'a',
      backgroundKit: 'kit',
      backstory:
        "Fenerciler Loncası için kıyı yollarının haritasını çıkaran bir kılavuzun çırağıydı. Ustası, Sis'in her yıl haritadaki hangi yolu yuttuğunu işaretlediği defteri ona bıraktı ve bir sabah geri dönmedi. Yaren defteri sürdürüyor: her yeni iz, her sönen fener bir satır. Acele etmez, gördüğünü unutmaz.",
    },
  },
  {
    id: 'tinaz-telkiran',
    tagline: 'Şakasıyla düşmanı sersemleten, şarkısıyla dostunu ayağa kaldıran ozan.',
    playstyle:
      'Grubu güçlendirir: Bardic Inspiration ile dostlarının zarına zar ekler, Healing Word ile uzaktan iyileştirir, Vicious Mockery ile düşmanın saldırısını bozar. Persuasion ve Performance ile konuşma sahnelerinde öne çıkar. Dövüşte arkada durur; her sahnede yapacak bir şeyi olsun isteyenler için.',
    build: {
      name: 'Tınaz Telkıran',
      classId: 'bard',
      level: 1,
      speciesId: 'gnome',
      lineage: 'gnomish-lineage-forest-gnome',
      speciesSpellAbility: 'cha',
      backgroundId: 'acolyte',
      abilityMethod: 'standard-array',
      baseAbilities: { str: 8, dex: 14, con: 13, int: 10, wis: 12, cha: 15 },
      backgroundIncreases: { cha: 2, wis: 1 },
      classSkills: ['performance', 'persuasion', 'perception'],
      classTools: ['lute', 'flute', 'drum'],
      cantrips: ['vicious-mockery', 'starry-wisp'],
      preparedSpells: ['healing-word', 'dissonant-whispers', 'faerie-fire', 'sleep'],
      backgroundFeat: {
        id: 'magic-initiate',
        list: 'cleric',
        ability: 'cha',
        cantrips: ['guidance', 'light'],
        spell: 'bless',
      },
      kit: 'a',
      backgroundKit: 'kit',
      backstory:
        "Harman Ana'nın Yedisöğüt'teki tapınağında ilahi söylemesi için büyütüldü; ilahilerin arasına kendi dizelerini sıkıştırınca kapının önüne kondu. O günden beri han han dolaşıp duyduğu her hikâyeyi türküye çevirir. Sönen fenerler için yazdığı türkünün son dizesi eksik; sonunu görmeden yazmayı reddediyor.",
    },
  },
  {
    id: 'yonca-yagmurotu',
    tagline: 'Yaşlı Koru’nun kıyısında bitkilerle konuşa konuşa büyümüş küçük şifacı.',
    playstyle:
      'Doğanın büyüsünü kullanır: Entangle ile düşmanları yerine bağlar, Cure Wounds ve Goodberry ile dostlarını ayakta tutar, Starry Wisp ile uzaktan vurur. Leather Armor ve Shield ile kendini korur. 2. seviyede Wild Shape ile hayvana dönüşmeye başlar; çözüm bulmayı dövüşmekten çok sevenler için.',
    build: {
      name: 'Yonca Yağmurotu',
      classId: 'druid',
      level: 1,
      speciesId: 'halfling',
      backgroundId: 'sage',
      abilityMethod: 'standard-array',
      baseAbilities: { str: 8, dex: 14, con: 13, int: 10, wis: 15, cha: 12 },
      backgroundIncreases: { wis: 2, con: 1 },
      classSkills: ['nature', 'perception'],
      primalOrder: 'magician',
      cantrips: ['starry-wisp', 'druidcraft', 'shillelagh'],
      preparedSpells: ['cure-wounds', 'entangle', 'thunderwave', 'goodberry'],
      backgroundFeat: {
        id: 'magic-initiate',
        list: 'wizard',
        ability: 'wis',
        cantrips: ['light', 'mage-hand'],
        spell: 'longstrider',
      },
      kit: 'a',
      backgroundKit: 'kit',
      backstory:
        "Yaşlı Koru'nun kıyısında, bitkileri kurutup defterlere yapıştıran bir ninenin yanında büyüdü. Nine ona her otun adını, korunun da ona geri kalanını öğretti. Son yıllarda kıyıya bakan ağaçların yaprakları vaktinden önce dökülüyor; Yonca toprağın neye üzüldüğünü öğrenmeye çıktı. Güler yüzlüdür, ama dal kıranı affetmez.",
    },
  },
  {
    id: 'korkut-kozdamar',
    tagline: 'Kanında ateş gezen, kızdığında sakalından kıvılcım dökülen dağlı.',
    playstyle:
      'Saf büyü gücü: Fire Bolt ile uzaktan, Burning Hands ile yakındaki kalabalığa vurur, Shield ile son anda kendini korur. Innate Sorcery açıkken büyüleri daha güçlüdür. Büyü sayısı azdır, seçimi kolaydır; Hit Points değeri düşük olduğu için arkada durmalıdır.',
    build: {
      name: 'Korkut Közdamar',
      classId: 'sorcerer',
      level: 1,
      speciesId: 'dwarf',
      backgroundId: 'acolyte',
      abilityMethod: 'standard-array',
      baseAbilities: { str: 8, dex: 14, con: 13, int: 10, wis: 12, cha: 15 },
      backgroundIncreases: { cha: 2, wis: 1 },
      classSkills: ['intimidation', 'persuasion'],
      cantrips: ['fire-bolt', 'shocking-grasp', 'prestidigitation', 'mage-hand'],
      preparedSpells: ['burning-hands', 'shield'],
      backgroundFeat: {
        id: 'magic-initiate',
        list: 'cleric',
        ability: 'cha',
        cantrips: ['guidance', 'light'],
        spell: 'healing-word',
      },
      kit: 'a',
      backgroundKit: 'kit',
      backstory:
        "Kırık Diş Dağları'nda, közü hiç söndürülmeyen bir ocakta doğdu. Beşiği bir gece tutuştu, ama içindeki bebek gülüyordu. Ailesi onu Nûre'nin rahiplerine emanet etti; rahipler ateşi söndürmeyi değil, dinlemeyi öğretti. Fenerler söndükçe damarlarındaki sıcaklığın da azaldığını hissediyor ve bunu kimseye söylemiyor.",
    },
  },
  {
    id: 'nergis-mumgozu',
    tagline: 'Hiç bitmeyen bir mumun içindeki sesle anlaşma yapmış gece yolcusu.',
    playstyle:
      'Kuralları sade bir büyücü: Eldritch Blast ile her tur uzaktan vurur, Hex ile seçtiği hedefe fazladan hasar verir. Büyü hakkı azdır ama Short Rest sonunda geri gelir. Eldritch Mind sayesinde Concentration’ı kolay bozulmaz. Karanlıkta iyi görür; gizemli bir karakter oynamak isteyenler için.',
    build: {
      name: 'Nergis Mumgözü',
      classId: 'warlock',
      level: 1,
      speciesId: 'elf',
      lineage: 'elven-lineage-drow',
      speciesSkill: 'perception',
      speciesSpellAbility: 'cha',
      backgroundId: 'acolyte',
      abilityMethod: 'standard-array',
      baseAbilities: { str: 8, dex: 14, con: 13, int: 12, wis: 10, cha: 15 },
      backgroundIncreases: { cha: 2, wis: 1 },
      classSkills: ['arcana', 'deception'],
      cantrips: ['eldritch-blast', 'minor-illusion'],
      preparedSpells: ['hex', 'charm-person'],
      invocations: [{ id: 'eldritch-mind' }],
      backgroundFeat: {
        id: 'magic-initiate',
        list: 'cleric',
        ability: 'cha',
        cantrips: ['guidance', 'light'],
        spell: 'sanctuary',
      },
      kit: 'a',
      backgroundKit: 'kit',
      backstory:
        "Çulha'nın tapınağında ölülerin başında mum bekledi. Bir kış gecesi mumlardan biri sabaha kadar eksilmedi ve alevin içinden biri adıyla seslendi: ışık istiyordu, karşılığında güç verecekti. Nergis kabul etti. Mumu hâlâ yanında taşır; ne zaman bir fener sönse alevin biraz büyüdüğünü fark etti ve bu hiç hoşuna gitmiyor.",
    },
  },
];

/** The parts of a pregen that are prose, for translate.ts. */
export const PregenTextsSchema = z.array(
  z.object({ id: z.string(), tagline: text, playstyle: text, build: z.object({ name: text, backstory: text }) }),
);

/** The ready-made characters with their names and stories in the given language. */
export const pregens = (language: Language = DEFAULT_LANGUAGE): readonly Pregen[] =>
  translate(PregenTextsSchema, PREGENS, 'pregens', language);

export function findPregen(id: string, language: Language = DEFAULT_LANGUAGE): Pregen | undefined {
  return pregens(language).find((pregen) => pregen.id === id);
}
