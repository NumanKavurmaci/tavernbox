import type { ScenarioJournal } from '@dnd/shared';
import type { PartyMember } from '../model.ts';
import { isMockBattle } from './battle.ts';

/**
 * A short scripted scene for the demo table. It exists so the screens can be
 * built and shown without the server or Claude; the real story comes from the GM.
 */

export const MOCK_SCENE = 'Sazlıkgeçit · Değirmen yolu';

export const MOCK_JOURNAL: ScenarioJournal = {
  done: [
    { kind: 'place', text: 'Sazlıkgeçit' },
    { kind: 'fact', text: 'Değirmencinin kayıp olduğu öğrenildi.' },
    { kind: 'won', text: 'Köprüdeki haydutlar' },
    { kind: 'place', text: 'Değirmen yolu' },
  ],
};

type MockMember = Omit<PartyMember, 'hp' | 'skills' | 'speed' | 'player' | 'spellcasting' | 'spellSlots' | 'spells' | 'spellItems' | 'resources'> & {
  hp: { current: number; max: number };
  skills: ReadonlyArray<{ key: string; ability: string; modifier: number }>;
  resources?: PartyMember['resources'];
};

const MOCK_MEMBERS: readonly MockMember[] = [
  {
    id: 'lira',
    name: 'Lira',
    className: 'Fighter',
    species: 'Human',
    level: 1,
    hp: { current: 12, max: 12 },
    armorClass: 16,
    conditions: [],
    mine: true,
    connected: true,
    submitted: false,
    isMe: true,
    attacks: [{ name: 'Longsword', attackBonus: 5, damage: '1d8+3', damageType: 'Slashing' }],
    resources: [{ key: 'second-wind', left: 2, max: 2 }],
    abilities: [
      { key: 'str', score: 16, modifier: 3 },
      { key: 'dex', score: 13, modifier: 1 },
      { key: 'con', score: 14, modifier: 2 },
      { key: 'int', score: 10, modifier: 0 },
      { key: 'wis', score: 12, modifier: 1 },
      { key: 'cha', score: 8, modifier: -1 },
    ],
    skills: [
      { key: 'athletics', ability: 'str', modifier: 5 },
      { key: 'perception', ability: 'wis', modifier: 3 },
      { key: 'intimidation', ability: 'cha', modifier: 1 },
    ],
  },
  {
    id: 'doran',
    name: 'Doran',
    className: 'Rogue',
    species: 'Halfling',
    level: 1,
    hp: { current: 5, max: 9 },
    armorClass: 14,
    conditions: [],
    mine: false,
    connected: true,
    submitted: false,
    isMe: false,
    attacks: [
      { name: 'Shortsword', attackBonus: 5, damage: '1d6+3', damageType: 'Piercing' },
      { name: 'Shortbow', attackBonus: 5, damage: '1d6+3', damageType: 'Piercing' },
    ],
    abilities: [
      { key: 'str', score: 8, modifier: -1 },
      { key: 'dex', score: 17, modifier: 3 },
      { key: 'con', score: 12, modifier: 1 },
      { key: 'int', score: 13, modifier: 1 },
      { key: 'wis', score: 10, modifier: 0 },
      { key: 'cha', score: 14, modifier: 2 },
    ],
    skills: [
      { key: 'stealth', ability: 'dex', modifier: 7 },
      { key: 'sleight-of-hand', ability: 'dex', modifier: 7 },
      { key: 'deception', ability: 'cha', modifier: 4 },
      { key: 'investigation', ability: 'int', modifier: 3 },
    ],
  },
  {
    id: 'mira',
    name: 'Mira',
    className: 'Cleric',
    species: 'Dwarf',
    level: 1,
    hp: { current: 10, max: 10 },
    armorClass: 15,
    conditions: [],
    mine: false,
    connected: true,
    submitted: false,
    isMe: false,
    attacks: [{ name: 'Mace', attackBonus: 4, damage: '1d6+2', damageType: 'Bludgeoning' }],
    abilities: [
      { key: 'str', score: 14, modifier: 2 },
      { key: 'dex', score: 10, modifier: 0 },
      { key: 'con', score: 14, modifier: 2 },
      { key: 'int', score: 10, modifier: 0 },
      { key: 'wis', score: 16, modifier: 3 },
      { key: 'cha', score: 12, modifier: 1 },
    ],
    skills: [
      { key: 'insight', ability: 'wis', modifier: 5 },
      { key: 'medicine', ability: 'wis', modifier: 5 },
    ],
  },
];

export const MOCK_PARTY: readonly PartyMember[] = MOCK_MEMBERS.map((member) => ({
  ...member,
  hp: { ...member.hp, temp: 0 },
  speed: 30,
  player: null,
  skills: member.skills.map((skill) => ({ ...skill, proficient: true })),
  spellcasting: null,
  spellSlots: [],
  spells: [],
  spellItems: [],
  resources: member.resources ?? [],
  // The demo fight lends Doran spells of every shape, so he has something to cast them with.
  ...(isMockBattle() && member.id === 'doran'
    ? {
        spellSlots: [{ level: 1, left: 3, max: 4 }, { level: 2, left: 3, max: 3 }, { level: 3, left: 1, max: 2 }],
        resources: [{ key: 'sorcery-points', left: 3, max: 5 }, { key: 'innate-sorcery', left: 1, max: 2 }],
      }
    : {}),
}));

export interface MockBeat {
  /** What the other two players send while this beat's actions are collected. */
  others: readonly { characterId: string; text: string }[];
  check: {
    characterId: string;
    ability: string;
    skill: string;
    dc: number;
    reason: string;
  };
  success: string;
  failure: string;
  suggestions: readonly string[];
}

export const MOCK_OPENING = {
  narration:
    'Yağmur, Sazlıkgeçit’in tek hanının çatısını dövüyor. Hancı Berna önünüze üç kupa bırakırken sesini alçaltıyor: değirmenci iki gecedir dönmemiş, değirmenin çarkı ise kendi kendine dönüyormuş.\n\nKapının dışında, çamurun içinde değirmene doğru uzanan taze ayak izleri var.',
  suggestions: ['Ayak izlerini takip et', 'Berna’ya değirmenciyi sor', 'Handaki diğer müşterileri süz'],
};

export const MOCK_BEATS: readonly MockBeat[] = [
  {
    others: [
      { characterId: 'doran', text: 'Pelerinimi başıma çekip izlerin yanından, gölgede yürüyorum.' },
      { characterId: 'mira', text: 'Berna’ya değirmencinin adını ve en son kiminle görüldüğünü soruyorum.' },
    ],
    check: {
      characterId: 'lira',
      ability: 'wis',
      skill: 'perception',
      dc: 12,
      reason: 'Çamurdaki ayak izlerini inceliyor',
    },
    success:
      'Lira çamurdaki izlerin başına çöküyor. İzler iki kişiye ait: biri ağır çizmeli, diğeri yalınayak ve çok daha hafif. Yalınayak olan, değirmene varmadan dere yatağına sapmış.\n\nYokuşun başındaki değirmenin penceresinde sönük, mavimsi bir ışık titriyor.',
    failure:
      'Yağmur izlerin çoğunu silmiş; Lira yalnızca değirmene doğru gittiklerini seçebiliyor.\n\nYokuşun başındaki değirmenin penceresinde sönük, mavimsi bir ışık titriyor.',
    suggestions: ['Değirmenin kapısını çal', 'Arka pencereden içeri bak', 'Dere yatağını kontrol et'],
  },
  {
    others: [
      { characterId: 'doran', text: 'Duvar dibinden süzülüp arka pencereye yaklaşıyorum.' },
      { characterId: 'mira', text: 'Kutsal simgemi elime alıp ışığın ne olduğunu anlamaya çalışıyorum.' },
    ],
    check: {
      characterId: 'doran',
      ability: 'dex',
      skill: 'stealth',
      dc: 13,
      reason: 'Fark edilmeden pencereye yaklaşıyor',
    },
    success:
      'Doran duvar dibinden süzülüp arka pencereye ulaşıyor. İçeride çark mili kendi kendine dönüyor; milin dibinde, un çuvallarının arasında bağlı bir adam kıpırdıyor.\n\nBaşında, sırtı size dönük kukuletalı biri mavi bir feneri sallayarak mırıldanıyor.',
    failure:
      'Doran’ın ayağı gevşek bir kiremide takılıyor ve tangırtı yağmurun sesini bastırıyor. İçerideki mırıltı kesiliyor.\n\nMavi ışık pencereye doğru yaklaşıyor.',
    suggestions: ['Kapıyı omuzlayıp içeri dal', 'Kukuletalıya seslen', 'Sessizce içeri sızıp adamı çöz'],
  },
  {
    others: [
      { characterId: 'doran', text: 'Pencerenin mandalını bıçağımla kaldırmayı deniyorum.' },
      { characterId: 'mira', text: 'Lira’nın arkasında duruyorum; biri yaralanırsa şifaya hazırım.' },
    ],
    check: {
      characterId: 'lira',
      ability: 'str',
      skill: 'athletics',
      dc: 15,
      reason: 'Değirmenin kapısını omuzluyor',
    },
    success:
      'Kapı menteşelerinden kopup içeri devriliyor. Kukuletalı irkilip feneri düşürüyor; mavi alev un tozuna değince çıtırdayarak sönüyor ve çark gıcırdayarak duruyor.\n\nBağlı adam, ağzındaki bezin arkasından size bir şeyler haykırıyor.',
    failure:
      'Kapı sarsılıyor ama dayanıyor; içeriden sürgünün sesi geliyor.\n\nKukuletalı artık geldiğinizi biliyor ve çarkın uğultusu giderek yükseliyor.',
    suggestions: ['Kukuletalıyı yakala', 'Değirmenciyi çöz', 'Düşen feneri al'],
  },
];

export const MOCK_RESTART = 'Sahneyi baştan oynat';

export const MOCK_ENDING = {
  narration:
    'Deneme sahnesi burada bitiyor. Gerçek oyunda hikâyeyi GM sürdürür ve zarları sunucu atar.',
  suggestions: [MOCK_RESTART],
};
