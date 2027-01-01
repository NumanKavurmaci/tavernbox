import { feetBetween, landings, type Aim, type AreaOption, type CombatView, type HelpTarget, type TurnOptions } from '@dnd/shared';
import { useEffect, useEffectEvent, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { HEALTH_NAMES } from '../battle/BattleSides.tsx';
import { MoveBar, MoveTile, type Move, type MoveGroup, type MoveTab } from '../battle/MoveBar.tsx';
import { MoveWords, useMoveTip, type MoveInfo } from '../battle/MoveTip.tsx';
import { cheapest, riderOn, ridersOf, type OnHit, type Rider } from '../battle/onHit.ts';
import { mainPool, Powers, SlotStars } from '../battle/Powers.tsx';
import { SpellPicker } from '../battle/SpellPicker.tsx';
import { COST_NAMES, CostMark, TurnPurse, type TurnCost } from '../battle/TurnCosts.tsx';
import { ACTION_ICONS, choiceIcon, consumableIcon, HOLD_ICONS, spellIcon, weaponIcon } from '../battle/actionIcons.ts';
import { RollLines, type RangeFeet, type RollPreview } from '../battle/RollPreview.tsx';
import { useStateTexts } from '../battle/looks/states.ts';
import { rageOf, withoutKeptRage } from '../battle/rage.ts';
import { runningOn } from '../battle/running.ts';
import { nothingLeft } from '../battle/turnOver.ts';
import { HoldBack, readiedText } from './HoldBack.tsx';
import { identityOf, rearm } from '../battle/rearm.ts';
import { useAutoEnd } from '../battle/useAutoEnd.ts';
import { useFightKeys } from '../battle/useFightKeys.ts';
import { aimAt, aimedArea, askedOf, isPlaced, sameAim, type AimedArea } from '../battle/aiming.ts';
import type { AreaMood } from '../battle/AreaShape.tsx';
import { surgeText } from '../battle/moveTexts.ts';
import { PLAYED, SURGE_NAMES } from '../battle/surges.ts';
import { breathText, battleOf, sideOf, squaresOf, type Square, type Steps } from '../battle/contract.ts';
import { FORM_SPELLS, castPrice, chargesFor, levelName, priceOfUse, storedAt, storesFor } from '../casting.ts';
import { featureIcon } from '../featureIcons.ts';
import { useLackingText } from '../spellComponents.ts';
import { currentLanguage, ruleTermOf, t, tx } from '../i18n.ts';
import { abilityName, healthText, plainDamage, signed, spellLevelName, termName } from '../labels.ts';
import type { IconName } from '../iconPaths.ts';
import { magicIcon } from '../itemIcons.ts';
import type { GameView, PartyMember, PlayerCommand, PowerOption, StoreOption } from '../model.ts';
import { Downed } from './Downed.tsx';
import { StepIn } from './StepIn.tsx';
import { Icon } from './Icon.tsx';
import { SpellIcon } from './SpellIcon.tsx';
import { StoreButtons } from './Spells.tsx';

type Combatant = CombatView['combatants'][number];
type AttackOption = TurnOptions['attacks'][number];
type SpellOption = TurnOptions['spells'][number];
type FeatureOption = TurnOptions['features'][number];
type ItemOption = TurnOptions['items'][number];
/** What the form a creature is in can do, by the name of the action: a dragon's breath. It is aimed as the power of an item is. */
type FormPower = NonNullable<TurnOptions['specials']>[number] & { name: string; charges?: undefined; daily?: undefined };
type Escape = NonNullable<TurnOptions['escapes']>[number];

type UnarmedMode = NonNullable<AttackOption['unarmedModes']>[number];
type Mastery = NonNullable<AttackOption['masteries']>[number];
type Cunning = NonNullable<TurnOptions['cunning']>['effects'][number];
type Brutal = NonNullable<AttackOption['brutal']>[number];
type Technique = NonNullable<AttackOption['techniques']>[number];
type Dreadful = NonNullable<AttackOption['dreadful']>[number];
type Maneuver = NonNullable<AttackOption['maneuvers']>[number];
type Bash = NonNullable<AttackOption['bash']>[number];
type ElementalMove = NonNullable<AttackOption['elemental']>[number];
type Metamagic = NonNullable<SpellOption['metamagic']>[number];
type SorceryOptions = NonNullable<TurnOptions['metamagic']>;
type Surge = NonNullable<TurnOptions['surges']>[number];

/** What Metamagic costs together: the dearest option is free while Arcane Apotheosis has its turn. */
function metamagicCost(chosen: readonly Metamagic[], sorcery: SorceryOptions | undefined): number {
  const costs = chosen.map((id) => sorcery?.costs[id] ?? 0);
  return costs.reduce((total, cost) => total + cost, 0) - (sorcery?.free ? Math.max(0, ...costs) : 0);
}

/** Metamagic that joins any other; the server's limit counts only the rest. */
const JOINING_METAMAGIC: readonly Metamagic[] = ['empowered-spell', 'seeking-spell'];

type AttackExtra = 'flurry' | 'stunning' | 'quivering' | 'smite' | 'inspired' | 'harm' | 'push' | 'rend';

/** Extras of an attack that are simply on or off, named as the option offers them and the command takes them. */
const ATTACK_EXTRAS: readonly { key: AttackExtra; label: string; damageOnly?: boolean; hint?: string }[] = [
  { key: 'flurry', label: 'Flurry of Blows (1 Focus)' },
  { key: 'stunning', label: 'Stunning Strike (1 Focus)' },
  {
    key: 'quivering',
    label: 'Quivering Palm (4 Focus)',
    damageOnly: true,
    hint: t('İsabet ederse hedefte titreşim başlar. Onu sonra Özellikler’den bitirip 10d12 Güç hasarı verirsin. Aynı anda tek yaratıkta durur.'),
  },
  { key: 'smite', label: 'Eldritch Smite (1 Pact slot)' },
  { key: 'inspired', label: 'Combat Inspiration' },
  { key: 'harm', label: 'Hand of Harm', damageOnly: true },
  { key: 'push', label: t('İsabet ederse 5 ft it'), damageOnly: true },
  {
    key: 'rend',
    label: 'Rend Mind',
    hint: t('Sneak Attack hasarı verirsen hedef İrfan Kurtarma Atışı yapar; başaramazsa Sersemlemiş olur. Uzun Dinlenmeye kadar bir kez bedava, sonrası 3 Psionic Energy Die.'),
  },
];

/** What an extra costs once its free use is gone, or while it has none. */
function extraPrice(key: AttackExtra, member: PartyMember | null, chosen: readonly AttackExtra[]): string {
  const left = (pool: string): number => member?.resources.find((resource) => resource.key === pool)?.left ?? 0;
  if (key === 'harm') return chosen.includes('flurry') && left('flurry-of-healing-and-harm') > 0 ? '' : ' (1 Focus)';
  if (key === 'rend') return left('rend-mind') > 0 ? '' : ' (3 Psionic Energy Die)';
  return '';
}

/** The extras an attack offers; some of them ride only on a hit that deals damage, not on a grapple or a shove. */
const extrasOf = (option: AttackOption, unarmed: UnarmedMode | null) =>
  ATTACK_EXTRAS.filter(({ key, damageOnly }) => option[key] && !(damageOnly && unarmed !== null && unarmed !== 'damage'));

/** Attacks apart from the usual ones, as the option marks them and the command takes them, with the words on their button. */
const ATTACK_KINDS = [
  { key: 'extra', label: t('Ek saldırı') },
  { key: 'haste', label: 'Haste' },
  { key: 'bonus', label: '' },
  { key: 'horde', label: 'Horde Breaker' },
  { key: 'sudden', label: 'Sudden Strike' },
  { key: 'hew', label: 'Hew' },
  { key: 'pole', label: 'Pole Strike' },
  { key: 'telekinetic', label: 'Telekinetic Master' },
] as const;
const kindsOf = (option: AttackOption) => ATTACK_KINDS.filter(({ key }) => option[key]);

/** What getting out of each hold is called, and what it means. */
const HOLDS: Readonly<Record<Escape, { name: string; note: string }>> = {
  grapple: { name: 'Escape', note: t('Grapple’dan kurtul') },
  net: { name: 'Escape', note: t('Ağdan kurtul') },
  bonds: { name: 'Escape', note: t('Büyünün bağından kurtul') },
  burning: { name: 'Extinguish', note: t('Yere yatıp ateşi söndür') },
  'gaseous-form': { name: 'End Gaseous Form', note: t('Sis hâlinden çık, büyü senin için biter') },
};

/** The shape for a price; null when it is nothing. */
const markOf = (cost: AttackOption['cost']): TurnCost | null => (cost === 'free' ? null : cost);
/** A flask takes the place of one attack, so without an Attack action under way it starts one. */
const itemCost = ({ cost }: ItemOption, options: TurnOptions): TurnCost => (cost === 'attack' && options.attacksLeft === 0 ? 'action' : cost);

/** Maneuvers that name a second creature: another enemy near the target, or an ally who steps away. */
const SECOND_TARGET: Partial<Record<Maneuver, string>> = {
  'sweeping-attack': t('İkinci düşman:'),
  'maneuvering-attack': t('Uzaklaşacak dost:'),
};

const CHOICE_NAMES: Readonly<Record<string, string>> = {
  revert: t('Kendi biçimine dön'),
  slot: t('Büyü Hanesi kazan'),
  shape: t('Wild Shape hakkı kazan'),
  strike: t('Ek hasar'),
  toward: t('Kendine çek'),
  away: t('Uzağa it'),
  focus: '1 Focus',
  'focus-stun': t('Stunning Strike ile, 2 Focus'),
  dash: t('Depar'),
  disengage: t('Geri Çekilme'),
  dodge: t('Sakınma'),
  help: t('Yardım'),
  self: t('Zırh Sınıfı bonusu bana'),
  ally: t('Zırh Sınıfı bonusu ona'),
  swap: t('yer değiştir'),
  gift: t('dostuna ver'),
  both: t('ikinize de'),
  restore: 'Restoring Touch',
  refreshing: 'Refreshing Step',
  taunting: 'Taunting Step',
  disappearing: 'Disappearing Step',
  dreadful: 'Dreadful Step',
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma',
  cage: t('Kafes'),
  box: t('Kapalı kutu'),
  wall: t('Duvar'),
  globe: t('Küre'),
  far: '150 ft',
  fly: 'Glistening Flight',
  swim: 'Aquatic Adaptation',
  see: 'See the Invisible',
  worm: 'Wormlike Movement',
};

/** What the choice of a spell is about, where the names alone do not say it. */
const SPELL_CHOICE_HINTS: Readonly<Record<string, string>> = {
  hex: t('Eldritch Hex: hedef hangi Kurtarma Atışlarında Dezavantaj alsın?'),
  'misty-step': t('Steps of the Fey: ışınlanmaya eklenen etki'),
  guidance: t('Hangi beceriyle yapacağı Denemelere 1d4 eklensin?'),
  resistance: t('Hangi hasar türü 1d4 azalsın?'),
  'enhance-ability': t('Hangi kabiliyetin Denemelerinde Avantaj alsın?'),
  'destructive-wave': t('Gök Gürültüsü hasarının yanında hangisi olsun?'),
  'summon-dragon': t('Nefesi hangi hasar türünden olsun? Sen de o türe Direnç kazanırsın.'),
  ...Object.fromEntries(
    ['summon-beast', 'summon-undead', 'summon-aberration', 'summon-construct', 'summon-elemental', 'summon-celestial', 'summon-fiend', 'giant-insect', 'find-steed'].map((spell) => [spell, t('Hangi biçimde gelsin?')]),
  ),
  forcecage: t('Kafes 20 ft’lik: içindekiler çıkamaz ama iki taraf birbirine saldırabilir. Kapalı kutu 10 ft’lik: içindekiler hiçbir şey yapamaz, onlara da bir şey ulaşmaz.'),
  'prismatic-wall': t('Duvar 90 ft uzunluğunda; küre 30 ft genişliğinde ve içi boş. Dostların zararsız geçer, geçen düşmanlar her katman için Kurtarma Atışı yapar.'),
  shapechange: t('Aklın, Sağlık Puanın ve büyülerin sende kalır; formun Sağlık Puanı Geçici Sağlık Puanı olur. Büyü sürerken yeni forma Büyü Hanesi harcamadan geçersin.'),
  'true-polymorph': t('Hedef her şeyiyle o yaratık olur. Kendi Tehlike Derecesinden (karakterse seviyesinden) güçlü bir form alamaz.'),
  contagion: t('Hedef hangi kabiliyetin Kurtarma Atışlarında Dezavantaj alsın?'),
  'enlarge-reduce': t('Seçmezsen dostunu büyütür, düşmanını küçültür.'),
};

/** Bard level 20, Words of Creation: these reach a second creature that stands near the first. */
const WORDS_OF_CREATION: ReadonlySet<string> = new Set(['power-word-heal', 'power-word-kill']);

/** What naming a target does, where the feature's name does not say it. */
const TARGET_HINTS: Readonly<Record<string, string>> = {
  'battle-medic': t('Healer’s Kit’in bir kullanımını harcar; hedef bir Sağlık Zarı atıp iyileşir.'),
  portent: t('Seçtiğin yaratığın sıradaki d20’si bu zar olur.'),
  'shadow-step': t('İstersen vardığın yerde bir Silahsız Saldırı için hedef seç.'),
  'wrath-of-the-sea': t('İstersen ilk dalganın vuracağı hedefi de seç.'),
  'starry-form': t('İstersen biçime girerken yapılacak ilk atış için hedef seç.'),
  'moonlight-step': t('Seçtiğin dostun da vardığın yerin yakınına gelir.'),
  'clockwork-cavalcade': t('30 ft içindeki dostlara toplam 100 Sağlık Puanı dağılır. İstersen üstündeki 6. seviye ve altı büyüler bitecek yaratıkları da seç.'),
  'quivering-palm': t('Titreşimi bitirirsin: hedef Dayanıklılık Kurtarma Atışı yapar, 10d12 Güç hasarı alır; başarırsa yarısını.'),
  'inspiring-smite': t('2d8 + Paladin seviyen kadar Geçici Sağlık Puanı, seçtiklerine eşit bölünür. Kimseyi seçmezsen hepsi senin olur.'),
  'bulwark-of-force': t('Seçtiklerin 1 dakika Yarım Siper alır. Kimseyi seçmezsen yalnız sen alırsın.'),
  'exceptional-training': t('Yoldaşının 5 ft yanındaki bir düşmanı seç: dostlarından birinin ona sıradaki saldırısı Avantajla atılır.'),
  'primal-companion': t('Ölen yoldaşına dokunursun; 1 dakika sonra bütün Sağlık Puanıyla geri döner. Elindeki en düşük seviyeli Büyü Hanesini harcar.'),
  'telekinetic-movement': t('Önce dostunu seç, sonra konacağı kareyi. Durduğu yerden en çok 30 ft uzağa gider.'),
  'hand-of-ultimate-mercy': t('Ölen dostun 4d10 + İrfan Bonusu Sağlık Puanı ile dirilir. Uzun Dinlenmeye kadar bir kez.'),
};
/** What a feature does as a whole, where its name does not say it. */
const FEATURE_HINTS: Readonly<Record<string, string>> = {
  'beast-walk': t('Yoldaşın kendi Hareket Hızıyla seçtiğin kareye yürür. Aksiyon harcamaz.'),
  'exceptional-training': t('Yoldaşına Bonus Aksiyonla komut verdiğin turda o da kendi Bonus Aksiyonunu kullanır.'),
  'nature-magician': t('Wild Shape haklarını tek bir Büyü Hanesine çevirirsin. Uzun Dinlenmeye kadar bir kez.'),
  'elemental-epitome': t('Seçtiğin hasar türüne Direnç kazanırsın; önceki biter.'),
  'warping-implosion': t('Ayrıldığın yerin 30 ft çevresindeki herkes, dostların da, Kuvvet Kurtarma Atışı yapar: başaramayan 3d10 Güç hasarı alıp oraya çekilir, başaran yarısını alır.'),
  'revelation-in-flesh': t('Her biri 1 Sorcery Point. Birden çok seçebilirsin; 10 dakika sürer.'),
};
/** What each form of a feature does, where picking one is the whole question. */
const CHOICE_HINTS: Readonly<Record<string, string>> = {
  'heavenly-wings': t('Uçarsın: Uçma Hızın Hareket Hızın kadar olur.'),
  'inner-radiance': t('Her turunun sonunda 10 ft içindeki herkes Işıltı hasarı alır, dostların da.'),
  'necrotic-shroud': t('10 ft içindeki düşmanlar Karizma Kurtarma Atışı yapar; başaramayan Korkmuş olur.'),
  gift: t('Deniz püskürtüsü dostunu sarar; o da kendi Bonus Aksiyonuyla vurur. 1 Wild Shape harcar.'),
  both: t('Püskürtü ikinizi de sarar. 2 Wild Shape harcar.'),
  restore: t('Kör, Cezbedilmiş, Sağır, Korkmuş, Felç ve Sersemlemiş kalkar. Havuzdan her biri için 5 Sağlık Puanı gider.'),
  falcon: t('Zırh giymiyorsan Uçma Hızın Hareket Hızın kadar olur.'),
  lion: t('5 ft yakınındaki düşmanlar, senden başkasına saldırırken Dezavantaj alır.'),
  far: t('Rage başına bir kez. 10 ft içindeki en çok altı dostunu da yanında götürebilirsin; haritadan seç.'),
  fly: t('Hareket Hızın kadar Uçma Hızı.'),
  swim: t('Hareket Hızının iki katı kadar Yüzme Hızı; su altında nefes alırsın.'),
  see: t('60 ft içindeki Görünmez yaratıkları görürsün.'),
  worm: t('Dar aralıklardan geçer, 5 ft hareketle bağlardan ve Yakalanmış durumundan kurtulursun.'),
  ram: t('Yakın dövüşte vurduğun Büyük ya da daha küçük yaratık Düşmüş olur.'),
};
/** What the ways of a Brutal Strike and a Cunning Strike do to the one who is hit. */
const STRIKE_HINTS: Readonly<Record<string, string>> = {
  forceful: t('Hedefi 15 ft uzağa iter.'),
  hamstring: t('Hedefin Hareket Hızı sonraki turuna kadar 15 ft düşer.'),
  staggering: t('Hedef sonraki Kurtarma Atışında Dezavantaj alır ve Fırsat Saldırısı yapamaz.'),
  sundering: t('Bir dostunun hedefe sıradaki saldırısı +5 alır.'),
  poison: t('Hedef Dayanıklılık Kurtarma Atışı yapar; başaramazsa Zehirlenmiş olur.'),
  trip: t('Hedef Çeviklik Kurtarma Atışı yapar; başaramazsa Düşmüş olur.'),
  withdraw: t('Vurunca Hareket Hızının yarısı kadar yürürsün; Fırsat Saldırısı almazsın.'),
  stealth: t('Bu saldırı saklandığın yeri belli etmez.'),
  daze: t('Hedef Dayanıklılık Kurtarma Atışı yapar; başaramazsa sonraki turunda yürüme, Aksiyon ve Bonus Aksiyondan yalnız birini yapar.'),
  'knock-out': t('Hedef Dayanıklılık Kurtarma Atışı yapar; başaramazsa hasar alana kadar Bilinçsiz olur.'),
  obscure: t('Hedef Çeviklik Kurtarma Atışı yapar; başaramazsa Kör olur.'),
};
/** What a Psionic Energy Die and the roots of the World Tree add to a hit. */
const PSIONIC_HINTS: Readonly<Record<string, string>> = {
  strike: t('İsabet ederse 1 Psionic Energy Die + Zekâ Bonusu kadar Güç hasarı. Iskada zar harcanmaz.'),
  prone: t('Güç hasarının yanında hedef Kuvvet Kurtarma Atışı yapar; başaramazsa Düşmüş olur.'),
  push: t('Güç hasarının yanında hedef Kuvvet Kurtarma Atışı yapar; başaramazsa 10 ft itilir.'),
};
const ROOT_HINTS: Readonly<Record<string, string>> = {
  push: t('Silahın kendi ustalığına ek: Büyük ya da daha küçük hedef 10 ft itilir.'),
  topple: t('Silahın kendi ustalığına ek: hedef Dayanıklılık Kurtarma Atışı yapar; başaramazsa Düşmüş olur.'),
};
/** Their repeated action lays the area anew: a moving Darkness, the pack of Conjure Animals, a Gust of Wind turned another way. */
const AREA_MOVES: ReadonlySet<string> = new Set(['darkness', 'conjure-animals', 'gust-of-wind', 'moonbeam', 'cloud-of-daggers', 'flaming-sphere']);
/** Spells whose repeated use puts them on somebody new. */
const MOVES_ON: ReadonlySet<string> = new Set(['hex', 'hunters-mark']);
/** Which condition to lift depends on the target: the server takes one it suffers from unless the player names it. */
const HEALS_WHAT_IS_THERE: ReadonlySet<string> = new Set(['lesser-restoration', 'greater-restoration']);
/** Features that last: once one is on, using it again spends no further use. */
const LASTING: ReadonlySet<string> = new Set(['wrath-of-the-sea', 'invoke-duplicity', 'starry-form', 'natures-sanctuary']);
/** Features that can be used without naming a target. */
const OPTIONAL_TARGETS: ReadonlySet<string> = new Set(['shadow-step', 'wrath-of-the-sea', 'starry-form', 'clockwork-cavalcade', 'travel-along-the-tree', 'inspiring-smite', 'bulwark-of-force']);
/** They move another creature and not their user: Telekinetic Movement a friend, a Beast Master's command the beast. */
const MOVES_ANOTHER: ReadonlySet<string> = new Set(['telekinetic-movement', 'beast-walk']);
/** Where only one creature is in question, there is nothing to ask. */
const PICKS_ITSELF: ReadonlySet<string> = new Set(['moonlight-step', 'beast-walk', 'primal-companion']);
/** Teleports that take others along, who are picked where they stand now. */
const WITH_GUESTS: ReadonlySet<string> = new Set(['moonlight-step', 'travel-along-the-tree']);
/** Features of which several forms can be taken at once. */
const MANY_CHOICES: ReadonlySet<string> = new Set(['revelation-in-flesh']);

/** Choices that the button's name leaves out when they are the only one. */
const UNSAID_CHOICES: ReadonlySet<string> = new Set(['heal', 'attack', 'flurry']);

/** Features that ask how many dice of their pool to heal with. */
const HEALING_DICE: Readonly<Record<string, string>> = { 'warrior-of-the-gods': 'd12', 'healing-light': 'd6', 'recover-vitality': 'd10' };

/** A choice as the server names it: a rules term, or a spell slot to spend or to make. */
function choiceName(choice: string, feature?: string): string {
  const healingDie = HEALING_DICE[feature ?? ''];
  if (healingDie) return t('{choice}{healingDie} iyileş', { choice, healingDie });
  if (feature === 'portent') return t('Zar {choice}', { choice });
  if (feature === 'nature-magician') return t('{choice} Wild Shape · {level}. seviye Büyü Hanesi', { choice, level: Number(choice) * 2 });
  if (feature === 'bastion-of-law') return t('{choice} Sorcery Point · {choice}d8 koruma', { choice });
  const [, kind, level] = /^(points-|slot-|)(\d)$/.exec(choice) ?? [];
  if (level) return kind === 'points-' ? t('{level}. seviye Büyü Hanesini puana çevir', { level }) : kind === 'slot-' ? t('{level}. seviye Büyü Hanesi yap', { level }) : t('{level}. seviye Büyü Hanesi harca', { level });
  return CHOICE_NAMES[choice] ?? termName(choice);
}

/** A move the player has chosen, with what is still to be said about it. */
export type Armed =
  | {
      kind: 'attack';
      option: AttackOption;
      twoHanded: boolean;
      /** Knock the target out instead of killing it: only a blow in melee can. */
      nonlethal: boolean;
      /** What an Unarmed Strike does; null for a weapon. */
      unarmed: UnarmedMode | null;
      /** A mastery to use instead of the weapon's own; null keeps the weapon's. */
      mastery: Mastery | null;
      /** Cunning Strike effects to add if the attack is a Sneak Attack. */
      cunning: Cunning[];
      /** Barbarian: make this the reckless first attack of the turn. */
      reckless: boolean;
      brutal: Brutal | null;
      /** Barbarian level 17: the second effect of the same Brutal Strike. */
      brutalAlso: Brutal | null;
      /** Which of `ATTACK_EXTRAS` are on. */
      extras: readonly AttackExtra[];
      technique: Technique | null;
      /** Gloom Stalker: what a Dreadful Strike does if the attack hits. */
      dreadful: Dreadful | null;
      /** Battle Master: the maneuver on this attack and the second creature it names. */
      maneuver: Maneuver | null;
      maneuverTarget: string | null;
      elemental: ElementalMove | null;
      /** Shield Master: what the Shield does to a target that is hit. */
      bash: Bash | null;
      /** Psi Warrior: what a Psionic Energy Die adds if the attack hits. */
      psionic: NonNullable<AttackOption['psionic']>[number] | null;
      /** World Tree: the mastery that joins the weapon's own. */
      roots: NonNullable<AttackOption['roots']>[number] | null;
      /** A spell to cast if the attack hits, with the slot level to spend; null slot level is the free casting. */
      onHit: { option: OnHit; slotLevel: number | null } | null;
      /** Charges of the weapon to spend if the attack hits. */
      charges: number;
    }
  | {
      kind: 'spell';
      option: SpellOption;
      slotLevel: number | null;
      /** Aberrant Sorcery: Sorcery Points pay for the spell in place of a slot. */
      points: boolean;
      choice: string | null;
      picked: string[];
      metamagic: Metamagic[];
      /** The damage type Transmuted Spell turns the spell into. */
      transmute: SorceryOptions['transmute'][number] | null;
      overchannel: boolean;
      /** Wild Magic Sorcery level 18: the row of the surge table to call along with it. */
      surge: Surge | null;
    }
  | { kind: 'feature'; option: FeatureOption; choice: string | null; picked: string[]; amount: string }
  | { kind: 'item'; option: ItemOption }
  /** What a magic item does for its user, apart from casting a spell. */
  | { kind: 'power'; option: PowerOption | FormPower; picked: string[] }
  /** A monster's Multiattack, for the Game Master who plays it: whom each attack is for, in order. */
  | { kind: 'multi'; option: { name: string; targets: readonly string[]; count: number; range?: undefined; rolls?: undefined }; picked: string[] }
  | { kind: 'help'; option: { targets: readonly HelpTarget[] } };

/** Overchannel works with a slot of this level or lower. */
const OVERCHANNEL_LEVEL = 5;
const canOverchannel = ({ option, slotLevel }: Extract<Armed, { kind: 'spell' }>): boolean => option.overchannel !== undefined && slotLevel !== null && slotLevel <= OVERCHANNEL_LEVEL;

/** How many targets a spell may name at the chosen slot level; null when the rules engine sets no limit. */
function spellTargetLimit({ option, slotLevel, metamagic }: Extract<Armed, { kind: 'spell' }>): number | null {
  const target = option.target;
  // An invocation's casting without a slot can work on the caster alone.
  if (option.freeSelf && slotLevel === null) return 0;
  if (!target) return null;
  if (target.type === 'self') return 0;
  if (target.type === 'area') return target.max;
  // Twinned Spell adds a target as if the slot were a level higher.
  const up =
    (slotLevel !== null && option.level > 0 ? Math.max(0, slotLevel - option.level) : 0) + (metamagic.includes('twinned-spell') ? 1 : 0);
  return target.count + (target.perSlot ?? 0) * up;
}

/** The feature an option stands for; a Battle Master's maneuvers share one feature and go by their own names, and so does the Shadow Step that is paid for. */
const featureKey = (option: FeatureOption): string => option.maneuver ?? (option.feature === 'shadow-step' && option.choices ? 'improved-shadow-step' : option.feature);

/** What an option costs in the turn. Some maneuvers are paid with part of an action or of the movement. */
const FEATURE_COSTS: Readonly<Record<string, string>> = { 'commanders-strike': t('Bir saldırı yerine'), 'bait-and-switch': t('5 ft hareket') };

/** What a feature takes the place of, by the choice that says so. */
const IN_PLACE_OF: Readonly<Record<string, string>> = { attack: t('Bir saldırı yerine'), flurry: t('Bir Flurry of Blows vuruşu yerine') };

/** The words for a price that no shape says: a part of something, or nothing at all. A Primal Companion strikes for a Bonus Action or in place of an attack. */
const priceOf = (option: FeatureOption): string =>
  FEATURE_COSTS[featureKey(option)] ??
  (option.cost === 'bonus' ? undefined : IN_PLACE_OF[option.choices?.[0] ?? '']) ??
  (option.cost === 'free' ? t('Serbest') : '');

const featureCost = (option: FeatureOption): TurnCost | null => {
  if (featureKey(option) === 'bait-and-switch') return 'movement';
  if (option.cost === 'free') return null;
  return option.cost === 'action' && priceOf(option) ? 'attack' : option.cost;
};

/** Uses of a feature that have no text of their own, with the feature or the feat that tells of them. */
const PART_OF: Readonly<Record<string, string>> = {
  'nature-magician': 'archdruid',
  'blink-steps': 'boon-of-dimensional-travel',
  'merge-with-shadows': 'boon-of-the-night-spirit',
  'recover-vitality': 'boon-of-recovery',
};

/** What a feature spends once its own uses are gone and the server still offers it. */
const WITHOUT_USES: Readonly<Record<string, string>> = {
  'beguiling-magic': ' · 1 Bardic Inspiration',
  'moonlight-step': t(' · 2. seviye ve üstü Büyü Hanesi harcar'),
  'awakened-mind': ' · 1 Pact slot',
  'dragon-wings': ' · 3 Sorcery Point',
  'trance-of-order': ' · 5 Sorcery Point',
  'hurl-through-hell': ' · 1 Pact slot',
  'umbral-form': ' · 6 Sorcery Point',
  'clockwork-cavalcade': ' · 7 Sorcery Point',
  'warping-implosion': ' · 5 Sorcery Point',
  'telekinetic-movement': ' · 1 Psionic Energy Die',
  'psi-powered-leap': ' · 1 Psionic Energy Die',
  'psychic-veil': ' · 1 Psionic Energy Die',
  'innate-sorcery': ' · 2 Sorcery Point',
  'intimidating-presence': ' · 1 Rage',
  'zealous-presence': ' · 1 Rage',
  'bulwark-of-force': ' · 1 Psionic Energy Die',
  'living-legend': t(' · {level}. seviye Büyü Hanesi harcar', { level: 5 }),
  'illusory-self': t(' · Büyü Hanesiyle yenile'),
  'holy-nimbus': t(' · {level}. seviye Büyü Hanesi harcar', { level: 5 }),
  'avenging-angel': t(' · {level}. seviye Büyü Hanesi harcar', { level: 5 }),
  'elder-champion': t(' · {level}. seviye Büyü Hanesi harcar', { level: 5 }),
};

/** Monk features without uses of their own: what each takes from the Focus Points that the server counts as its uses. */
const FOCUS_PRICES: Readonly<Record<string, number>> = { 'elemental-attunement': 1, 'elemental-burst': 2, 'hand-of-healing': 1, 'superior-defense': 3, 'cloak-of-shadows': 3 };

/** How much of a feature is left, for its button. */
function usesOf({ feature, uses }: FeatureOption): string {
  if (uses === undefined) return '';
  // The ward's own Hit Points, which this option restores.
  if (feature === 'arcane-ward') return ` · Ward ${uses} HP`;
  if (feature === 'beasts-of-ill-omen') return t(' · 3 Sorcery Point');
  if (feature === 'hand-of-ultimate-mercy') return ' · 5 Focus';
  if (feature === 'revelation-in-flesh') return ' · 1+ Sorcery Point';
  if (FOCUS_PRICES[feature]) return ` · ${FOCUS_PRICES[feature]} Focus`;
  return uses > 0 ? t(' · {uses} kaldı', { uses }) : (WITHOUT_USES[feature] ?? '');
}

/** "Goblin 1 × 2, Ogre": who is picked and how often. */
const tally = (picked: readonly string[], nameOf: (id: string) => string): string =>
  [...new Set(picked)]
    .map((id) => {
      const times = picked.filter((one) => one === id).length;
      return times > 1 ? `${nameOf(id)} × ${times}` : nameOf(id);
    })
    .join(', ');

function canRepeat(option: SpellOption): boolean {
  return option.target?.type === 'creatures' && option.target.repeat === true;
}

function Token({ combatant, current, names }: { combatant: Combatant; current: boolean; names: ReadonlyMap<string, string> }) {
  const engaged = combatant.engaged.map((id) => names.get(id) ?? id);
  return (
    <li className={`token token-${combatant.side}${current ? ' token-current' : ''} token-${combatant.health}`}>
      <span className="token-name">
        {combatant.name}
        {combatant.form && <small lang="en"> ({combatant.form.name})</small>}
      </span>
      <span className="token-state">
        {combatant.hp !== undefined && combatant.hpMax !== undefined
          ? healthText(combatant)
          : HEALTH_NAMES[combatant.health]}
      </span>
      {(combatant.conditions.length > 0 || combatant.concentration || combatant.readied) && (
        <span className="token-tags" lang="en">
          {combatant.conditions.map((condition) => (
            <span key={condition}>{termName(condition)}</span>
          ))}
          {combatant.concentration && <span>{t('Konsantrasyon')}: {termName(combatant.concentration)}</span>}
          {combatant.readied && <span lang={currentLanguage()}>{readiedText(combatant.readied)}</span>}
        </span>
      )}
      {engaged.length > 0 && <span className="token-engaged">{tx('Yakın dövüşte: {join}', { join: engaged.join(', ') })}</span>}
    </li>
  );
}

/** A shape as the rules write it. */
const SHAPE_NAMES: Readonly<Record<AreaOption['shape']['kind'], (shape: AreaOption['shape']) => string>> = {
  sphere: ({ feet }) => `${feet} ft ${ruleTermOf('Sphere')}`,
  cube: ({ feet }) => `${feet} ft ${ruleTermOf('Cube')}`,
  cone: ({ feet }) => `${feet} ft ${ruleTermOf('Cone')}`,
  line: ({ feet, width }) => `${feet} × ${width ?? 5} ft ${ruleTermOf('Line')}`,
  emanation: ({ feet }) => `${feet} ft ${ruleTermOf('Emanation')}`,
};

/** Why the weapon itself cannot shoot now, whoever is in range. */
const unreadyOf = ({ ammo, reloading }: AttackOption): string | null => (ammo === 0 ? t('Cephane yok') : reloading ? t('Yeniden doldurulmalı') : null);

/** Whether the attack can leave its target alive: a Grapple or a Shove does no damage, and a shot cannot be held back. */
const canSpare = ({ option, unarmed }: Pick<Extract<Armed, { kind: 'attack' }>, 'option' | 'unarmed'>): boolean =>
  (unarmed === null || unarmed === 'damage') && option.targets.some(({ how }) => how === 'melee');

/** The area an option fills on the map; some features let the choice made give the shape. */
function areaOf(armed: Armed): AreaOption | null {
  if (armed.kind === 'spell' || armed.kind === 'power') {
    const area = armed.option.area;
    const shape = 'choice' in armed ? area?.shapeOf?.[armed.choice ?? ''] : undefined;
    return area && shape ? { ...area, shape } : (area ?? null);
  }
  if (armed.kind === 'feature') return armed.option.areas?.[armed.choice ?? ''] ?? armed.option.area ?? null;
  return null;
}

/** How far the chosen option carries, for the map to draw; null for what stays with its user. */
function rangeOf(armed: Armed): RangeFeet | null {
  if (armed.kind === 'help') return { near: 5 };
  if (armed.kind === 'attack') {
    const { reach = 0, range } = armed.option;
    const near = Math.max(reach, range?.normal ?? 0);
    return near > 0 ? { near, ...(range ? { far: range.long } : {}) } : null;
  }
  const area = areaOf(armed);
  // A teleport shows its squares instead, and so does a call.
  if (('teleport' in armed.option && armed.option.teleport) || ('calls' in armed.option && armed.option.calls)) return null;
  // What starts from its user is as long as its shape, which the map shows.
  const range = area ? (area.origin === 'self' ? 0 : area.range) : armed.option.range;
  if (!range) return null;
  // Distant Spell doubles a range and lets a touch reach 30 feet.
  return { near: armed.kind === 'spell' && armed.metamagic.includes('distant-spell') ? (range <= 5 ? 30 : range * 2) : range };
}

/** The dice a weapon adds to a hit for this many of its charges; null when they do something else. */
function chargeDamage({ charges }: AttackOption, count: number): NonNullable<RollPreview['damage']>[number] | null {
  if (!charges?.extra || count === 0) return null;
  const { dice, type } = charges.extra;
  return { dice: dice.replace(/^\d+/, (times) => String((Number(times) * count) / charges.each)), ...(type ? { type } : {}) };
}

/** What the Help action does for each kind of target. */
const HELP_NOTES: Readonly<Record<HelpTarget['how'], string>> = {
  distract: t('Bir dostunun ona yapacağı ilk saldırı Avantajla.'),
  stabilize: t('Zorluk Derecesi 10 Sıhhiye Denemesiyle stabil hale getirirsin.'),
  assist: t('Kurtulmak için atacağı ilk Deneme Avantajla yapılır.'),
};

/** The dice the chosen option rolls, at one target or in general; null when the engine names none. */
function rollsOf(armed: Armed, targetId?: string): RollPreview | null {
  if (armed.kind === 'help') {
    const how = armed.option.targets.find(({ id }) => id === targetId)?.how;
    return how ? { note: HELP_NOTES[how] } : null;
  }
  if (armed.kind === 'spell') {
    const rolls = armed.option.rolls?.[armed.slotLevel ?? 0] ?? armed.option.rolls?.[armed.option.level];
    const sight = armed.option.sights?.find(({ id }) => id === targetId);
    return rolls || sight ? { ...rolls, ...sight } : null;
  }
  if (armed.kind !== 'attack') return armed.option.rolls ?? null;
  const { option, unarmed, twoHanded, reckless, brutal, charges, onHit } = armed;
  const more = chargeDamage(option, charges);
  // A smite adds its dice to the hit; the other spells hurt in a way of their own.
  const smite = (onHit?.option.melee && onHit.option.rolls?.[onHit.slotLevel ?? 0]?.damage) || [];
  if (unarmed !== null && unarmed !== 'damage') {
    const { wrestleDc } = option;
    return wrestleDc === undefined ? null : { save: { ability: 'str / dex', dc: wrestleDc } };
  }
  const target = option.targets.find((one) => one.id === targetId);
  const { mode, advantage = [], disadvantage = [], cover } = target ?? {};
  // Reckless Attack gives Advantage; a Brutal Strike gives up all there is.
  const swinging = reckless && brutal === null;
  const against = mode === 'disadvantage' || disadvantage.length > 0;
  const rolled = swinging ? (against ? undefined : 'advantage') : brutal !== null && mode === 'advantage' ? undefined : mode;
  return {
    attack: option.attackBonus,
    ...(rolled ? { mode: rolled } : {}),
    advantage: brutal !== null ? [] : swinging ? [...advantage, 'Reckless Attack'] : advantage,
    disadvantage,
    ...(cover ? { cover } : {}),
    damage: [{ dice: (twoHanded && option.twoHandedDamage) || option.damage, type: option.damageType }, ...(more ? [more] : []), ...smite],
  };
}

/** What the turn controls lend the map: where to walk, whom to aim at, and what a click does. */
export interface MapControls {
  steps: Steps;
  goal: Square | null;
  /** The walk to the goal draws an Opportunity Attack: what to say of it on the map. */
  goalRisk: string | null;
  onGoal: (square: Square) => void;
  targets: ReadonlySet<string>;
  picked: readonly string[];
  /** How far what is being aimed carries. */
  range: RangeFeet | null;
  /** Those among the targets that the option does not reach from here: using it walks up to them first. */
  distant: ReadonlySet<string>;
  /** The dice that aiming at a creature would roll. */
  rolls: (id: string) => RollPreview | null;
  /** Aims at a creature. Returns false when nothing is being aimed. */
  onTarget: (id: string) => boolean;
  /** The area being aimed: how it lies now, and whom it would hurt. */
  area: { drawing: AimedArea['drawing']; mood: AreaMood; caught: ReadonlySet<string>; endangered: ReadonlySet<string> } | null;
  /** A teleport, or a creature that is called, looks for its square: where it can be, and the one chosen. */
  leap: { from: Square; squares: readonly Square[]; goal: Square | null; onPick: (square: Square) => void } | null;
  /** Takes the mouse over the map while an area looks for its place. */
  onAim: ((point: Square, place: boolean) => void) | null;
}

/** A turn with nothing in it, for the map while someone else acts. */
const NO_OPTIONS = {
  combatantId: '', canAct: false, actions: 0, bonusAction: false, reaction: false, movement: 0, movementMax: 0, attacksLeft: 0, hasteAction: false,
  standardActions: [], canEscape: false, canStand: false, attacks: [], spells: [], features: [], items: [],
} satisfies Partial<TurnOptions> as unknown as TurnOptions;

/** The fight and what this player can do in it. `map` lays out the battle map and the turn; without one the zones are listed. */
export function CombatPanel({ game, combat, map }: { game: GameView; combat: CombatView; map?: (controls: MapControls, turn: ReactNode) => ReactNode }) {
  const names = new Map(combat.combatants.map((combatant) => [combatant.id, combatant.name]));
  const byId = new Map(combat.combatants.map((combatant) => [combatant.id, combatant]));
  const current = byId.get(combat.currentId);
  const currentMember = current?.kind === 'character' ? game.party.find((member) => member.id === current.ref) : undefined;
  // The server lets a player act for their own character and for one nobody has picked.
  // The Game Master is sent the options of an enemy whose turn is theirs to play, and of nobody else.
  const mayAct = (currentMember !== undefined && (currentMember.isMe || currentMember.player === null)) || (game.gm !== undefined && current !== undefined && currentMember === undefined && combat.options !== undefined);
  const options = combat.options && mayAct && game.command ? combat.options : null;

  const stepIn = <StepIn game={game} combat={combat} />;
  // Once it is over nobody is waited for.
  const waiting = game.fightOver ? <p className="combat-wait">{t('Savaş bitti.')}</p> : (
    <p className="combat-wait" role="status">
      {current
        ? current.side === 'enemy'
          ? game.gmName && !game.gm && game.settings?.current.enemies !== 'server'
            ? t('Sıra {current} yaratığında: {gm} oynuyor.', { current: current.name, gm: game.gmName })
            : t('Sıra {current} yaratığında.', { current: current.name })
          : currentMember?.player && !currentMember.isMe
          ? t('Sıra {current} karakterinde ({player}).', { current: current.name, player: currentMember.player })
          : t('Sıra {current} karakterinde.', { current: current.name })
        : t('Sıra bekleniyor.')}
      {currentMember?.player && !currentMember.isMe && !currentMember.connected && ` ${t('Bağlantısı koptu, dönmesi bekleniyor.')}`}
      {game.skipReplay && (
        <button type="button" className="ghost small" onClick={game.skipReplay} title={t('Olanları izlemeden şimdiki duruma geç')}>
          {t('Atla')}
        </button>
      )}
      {stepIn}
    </p>
  );
  // While the game waits for somebody's die, the server takes no other move.
  // Whoever this player acts for shows what they have left; between turns it is their own character. Nobody else's.
  const shown = mayAct ? currentMember : game.party.find((member) => member.isMe);
  /** Whether nobody else at the table could be moving the same character. */
  const alone = currentMember?.isMe === true || !game.party.some((member) => member.player && !member.isMe && member.connected);
  const { setEmptyHand } = game;
  const shared = { stepIn, alone, combat, ...(setEmptyHand && mayAct && currentMember ? { onEmptyHand: (on: boolean) => setEmptyHand(currentMember.id, on) } : {}), member: shown ?? null, names, actorName: current?.name ?? '', disabled: game.status !== 'open' || Boolean(game.rollRequest) || game.rolling === true };

  // On the map the controls stay in place when the turn passes on, so that the map does too.
  if (map) return <TurnControls {...shared} options={options ?? NO_OPTIONS} send={game.command ?? (() => {})} wrap={map} waiting={options ? null : waiting} />;

  return (
    <section className="combat" aria-label={t('Savaş')}>
      <header className="combat-head">
        <strong>{t('Savaş')}</strong>
        <span className="combat-round">{t('Raunt {round}', { round: combat.round })}</span>
        <ol className="initiative" aria-label={t('Öncelik sırası')}>
          {combat.order.map((id) => {
            const combatant = byId.get(id);
            if (!combatant) return null;
            const out = combatant.health === 'dead' || combatant.health === 'down';
            return (
              <li
                key={id}
                className={`init init-${combatant.side}${id === combat.currentId ? ' init-current' : ''}${out ? ' init-out' : ''}`}
                aria-current={id === combat.currentId ? 'step' : undefined}
              >
                {combatant.name}
              </li>
            );
          })}
        </ol>
      </header>

      <div className="zones">
        {combat.zones.map((zone) => (
          <div key={zone.id} className="zone">
            <h4>{zone.name}</h4>
            <ul>
              {combat.combatants
                .filter((combatant) => combatant.zone === zone.id)
                .map((combatant) => (
                  <Token key={combatant.id} combatant={combatant} current={combatant.id === combat.currentId} names={names} />
                ))}
            </ul>
          </div>
        ))}
      </div>

      {options && game.command ? (
        <TurnControls key={`${combat.round}:${options.combatantId}`} {...shared} options={options} send={game.command} />
      ) : (
        <>
          <Downed combat={combat} member={shared.member} />
          {waiting}
        </>
      )}
    </section>
  );
}

const TOUCH = matchMedia('(hover: none)').matches;

/** The name on a button of the turn, with its picture and the shape of what it costs. */
function ButtonName({ icon, cost, children }: { icon: IconName; cost?: TurnCost | null; children: ReactNode }) {
  return (
    <span className="turn-name">
      <Icon name={icon} />
      <span>{children}</span>
      {cost && <CostMark cost={cost} />}
    </span>
  );
}

/** The spell slot and the points that what is being aimed would take. */
/** The Sorcery Points that pay for the spell itself. */
const pointsOf = ({ option, points }: Extract<Armed, { kind: 'spell' }>): number => (points ? (option.points ?? 0) : 0);

/** The forms taken of a feature that gives several at once; the command names them with commas between. */
const chosen = (choice: string | null): string[] => choice?.split(',').filter(Boolean) ?? [];

function spendingOf(armed: Armed | null, runs: (option: FeatureOption) => boolean, sorcery?: SorceryOptions): { slot: number | null; points: Record<string, number> } {
  if (armed?.kind === 'attack') return { slot: armed.onHit?.slotLevel ?? null, points: armed.psionic ? { 'psionic-dice': 1 } : {} };
  if (armed?.kind === 'spell') return { slot: armed.option.from ? null : isWish(armed.option) ? WISH_LEVEL : armed.slotLevel, points: { 'sorcery-points': metamagicCost(armed.metamagic, sorcery) + pointsOf(armed) } };
  if (armed?.kind === 'feature' && armed.option.feature === 'revelation-in-flesh') return { slot: null, points: { 'sorcery-points': chosen(armed.choice).length } };
  // A feature with uses of its own takes one; Lay on Hands takes as much as it is told to.
  if (armed?.kind === 'feature' && !runs(armed.option) && armed.option.feature !== 'lay-on-hands') {
    const focus = FOCUS_PRICES[armed.option.feature];
    return { slot: null, points: focus ? { focus } : { [armed.option.feature]: 1 } };
  }
  return { slot: null, points: {} };
}

/** The dice and the reach of a choice for the note about it. */
const factsOf = (rolls: RollPreview | null | undefined, reach: string | null, area?: AreaOption | null): NonNullable<MoveInfo['facts']> => [
  [t('Menzil'), reach],
  [t('Alan'), area && SHAPE_NAMES[area.shape.kind](area.shape)],
  [t('İsabet zarı'), rolls?.attack !== undefined && `d20${signed(rolls.attack)}`, 'dice-twenty-faces-twenty'],
  [t('Hasar zarı'), rolls?.damage?.map(({ dice, type }) => `${plainDamage(dice)}${type ? ` ${termName(type)}` : ''}`).join(' + '), 'rolling-dices'],
  [t('İyileştirme'), rolls?.healing && `${rolls.healing} ${t('Sağlık Puanı')}`, 'healing'],
  [t('Kurtarma Atışı'), rolls?.save && `${abilityName(rolls.save.ability)}, ${t('Zorluk Derecesi {dc}', { dc: rolls.save.dc })}${rolls.save.half ? ` (${t('başarırsa yarısı')})` : ''}`],
];
const reachOf = (feet: number | undefined): string | null => (!feet ? null : feet <= 5 ? t('Dokunma') : `${feet} ft`);

function attackInfo(option: AttackOption): MoveInfo {
  const { reach, range } = option;
  return {
    name: option.name,
    kind: kindsOf(option).map(({ label }) => label).filter(Boolean).join(' · '),
    cost: markOf(option.cost),
    facts: factsOf(
      { attack: option.attackBonus, damage: [{ dice: option.damage, type: option.damageType }] },
      [reach ? `${reach} ft` : null, range ? `${range.normal} / ${range.long} ft` : null].filter(Boolean).join(' · '),
    ),
    text: { table: 'item', key: option.made ?? option.weapon },
  };
}

/** The slot a Wish takes, whatever it copies. */
const WISH_LEVEL = 9;
/** Cast by a Wish of the caster's own; the one a Cleric's god grants takes no slot. */
const isWish = (option: SpellOption): boolean => option.wish === true && !option.divine;

function spellInfo(option: SpellOption): MoveInfo {
  const level = option.level === 0 || option.free || option.divine || option.again ? null : (option.slotLevels[0] ?? null);
  const slot = option.from ? null : isWish(option) ? WISH_LEVEL : level;
  const own = option.area?.origin === 'self';
  return {
    name: option.name,
    kind: [spellLevelName(option.level), option.concentration && t('Konsantrasyon')].filter(Boolean).join(' · '),
    cost: option.time === 'free' ? null : option.time,
    slot,
    price: option.innate ? (option.innate.left !== undefined ? t('Bugün {count} hakkı kaldı', { count: option.innate.left }) : null) : option.again ? t('Büyü Hanesi harcamaz') : option.from ? castPrice(option, level) : option.freePool && slot === null ? t('1 {pool} harcar', { pool: option.freePool === 'focus' ? 'Focus Point' : 'Channel Divinity' }) : option.level > 0 && slot === null ? t('Büyü Hanesi harcamaz') : null,
    facts: factsOf(option.rolls?.[level ?? 0] ?? option.rolls?.[option.level], own || option.target?.type === 'self' ? t('Kendisi') : reachOf(option.area?.range ?? option.range), option.area),
    components: option.from || option.again ? undefined : option.spell,
    text: { table: 'spell', key: option.spell, ...(option.grown ? { also: option.grown } : {}) },
  };
}

/** A spell that waits for a hit; what it needs is an attack, so that is said with its level. */
function riderInfo({ spell }: Rider): MoveInfo {
  const slot = cheapest(spell);
  return {
    name: spell.name,
    kind: [spellLevelName(spell.level), t('Saldırın isabet edince')].join(' · '),
    cost: 'bonus',
    slot,
    price: slot === null ? t('Büyü Hanesi harcamaz') : null,
    facts: factsOf(spell.rolls?.[slot ?? 0], null),
    components: spell.spell,
    text: { table: 'spell', key: spell.spell },
  };
}

/** A light out of a pack is shown as the light, not as the pack. */
const lightIcon = (name: string): IconName => (name === 'Torch' ? 'torch' : name === 'Candle' ? 'candle-flame' : 'lantern-flame');

const itemInfo = (option: ItemOption, options: TurnOptions): MoveInfo => ({
  name: option.name,
  kind: option.lit === undefined ? t('{count} adet', { count: option.count }) : option.lit ? t('Yanıyor') : t('Yanmıyor'),
  cost: itemCost(option, options),
  facts: factsOf(option.rolls, reachOf(option.range)),
  text: { table: 'item', key: option.lit === undefined ? option.item : 'light-source' },
});

const powerInfo = (option: PowerOption | FormPower, item?: string): MoveInfo => ({
  name: option.name,
  cost: option.cost,
  price: priceOfUse(option),
  facts: factsOf(option.rolls, option.area?.origin === 'self' || !option.targets ? t('Kendisi') : 'teleport' in option && option.teleport ? reachOf(option.teleport.feet) : reachOf(option.area?.range ?? option.range), option.area),
  ...(item ? { text: { table: 'item', key: item } } : {}),
});

const NO_CASTING: Readonly<Record<NonNullable<NonNullable<TurnOptions['withheld']>['casting']>, string>> = {
  raging: t('Rage sürerken büyü yapılamaz.'),
  befuddled: t('Befuddlement altındayken büyü yapılamaz.'),
  antimagic: t('Antimagic Field içindesin: büyü yapılamaz.'),
  silenced: t('Silence içindesin: sözlü bileşeni olan büyü yapılamaz.'),
  'wild-shaped': t('Bu biçimdeyken büyü yapılamaz.'),
};
const NO_HIDING: Readonly<Record<NonNullable<NonNullable<TurnOptions['withheld']>['hide']>, string>> = {
  near: t('Dibinde düşman varken saklanılmaz.'),
  seen: t('Bir düşman seni görüyor: Dörtte Üç Siper, Tam Siper ya da zifiri karanlık gerekir.'),
  barred: t('Burada saklanacak yer yok.'),
};

/** What the character holds, at a table with the spell components rule, and what it is to hold when the turn is over. */
function Hands({ hands, member, onEmpty }: { hands: NonNullable<TurnOptions['hands']>; member: PartyMember | null; onEmpty?: (on: boolean) => void }) {
  const held = hands.held.map((key) => (key === '' ? t('sınıfının odağı') : (member?.equipment?.items.find((item) => item.key === key)?.name ?? termName(key))));
  const full = [...held, ...(hands.shield ? ['Shield'] : []), ...(hands.grapple ? [t('tuttuğun yaratık')] : []), ...(hands.free > 0 ? [t('{count} boş el', { count: hands.free })] : [])];
  return (
    <small className="turn-hands" title={hands.handled ? t('Bu tur bir eşyayı eline aldın ya da kaldırdın; bir daha yapamazsın.') : t('Bu tur bir eşyayı eline alabilir ya da kaldırabilirsin; oyun gerekince bunu kendisi yapar.')}>
      <span>{t('Ellerinde: {held}', { held: full.join(', ') })}</span>
      {hands.empty !== undefined && onEmpty && (
        <label className="check-line">
          <input type="checkbox" checked={hands.empty} onChange={(event) => onEmpty(event.target.checked)} />
          {t('Tur sonunda bir elim boş kalsın')}
        </label>
      )}
      {hands.empty !== undefined && onEmpty && (
        <span className="turn-hands-why">
          {hands.empty
            ? t('Açık: Shield gibi Reaksiyon büyülerine elin hazır olur. Silahın elinde değilse uzaklaşan düşmana ancak silahsız vurursun.')
            : t('Kapalı: silahın elinde kalır, uzaklaşan düşmana onunla vurursun. İki elin de doluysa Shield gibi Reaksiyon büyülerini yapamazsın.')}
        </span>
      )}
    </small>
  );
}

function TurnControls(props: {
  /** Nobody else at the table can move this character. */
  alone: boolean;
  combat: CombatView;
  options: TurnOptions;
  names: ReadonlyMap<string, string>;
  actorName: string;
  disabled: boolean;
  send: (command: PlayerCommand) => void;
  /** Lays out the battle map with the controls and hands it what they know. */
  wrap?: (controls: MapControls, turn: ReactNode) => ReactNode;
  /** Shown in place of the choices while it is not this player's turn. */
  waiting?: ReactNode;
  /** Buttons for this player's other characters who could go now. */
  stepIn: ReactNode;
  /** The character whose spell slots and points this player may see here. */
  member: PartyMember | null;
  /** Has the character end its turns with a hand empty, or with its weapon in it. */
  onEmptyHand?: (on: boolean) => void;
}) {
  const { alone, combat, options: offered, member, onEmptyHand, names, actorName, disabled, send, wrap, waiting, stepIn } = props;
  const options = useMemo(() => withoutKeptRage(offered, combat), [offered, combat]);
  const rage = rageOf(combat, offered.combatantId);
  const stateLines = useStateTexts();
  const actorId = options.combatantId;
  const [armed, setArmed] = useState<Armed | null>(null);
  /** A move with nothing more to ask, which waits for its button. */
  const [ready, setReady] = useState<{ info: MoveInfo; picture: ReactNode; go: () => void; /** The Ready action asks what to hold back, and until when. */ hold?: true } | null>(null);
  /** The key of the icon last pressed. */
  const [held, setHeld] = useState<string | null>(null);
  /** The kind of move last looked at, which stays open from turn to turn. */
  const [tab, setTab] = useState<string | null>(null);
  const tip = useMoveTip();
  const sides = new Map(combat.combatants.map((combatant) => [combatant.id, combatant.side]));
  const nameOf = (id: string) => names.get(id) ?? id;

  /** Where the area is placed, and where the mouse holds it until then. */
  const [spot, setSpot] = useState<Aim | null>(null);
  const [trial, setTrial] = useState<Aim | null>(null);

  // Every change to the fight can change what is possible: a half-made choice goes on where it still stands, and
  // where it does not the player is told why it is gone.
  const [goal, setGoal] = useState<Square | null>(null);
  const [lost, setLost] = useState<string | null>(null);
  /** On a touch screen: whom the next tap strikes. The first one only shows whom it would be. */
  const [marked, setMarked] = useState<string | null>(null);
  const known = useRef(options);
  /** Takes up the plain move that waits for its button again; set further down, where the moves are. */
  const renew = useRef<() => boolean>(() => false);
  const recheck = useEffectEvent(() => {
    tip.close();
    if (goal && !options.steps?.some(([x, y]) => x === goal.x && y === goal.y)) setGoal(null);
    if (ready && !renew.current()) {
      setReady(null);
      setLost(t('Seçtiğin hamle artık yapılamıyor: {name}.', { name: ready.info.name }));
    }
    if (!armed) return;
    const next = rearm(armed, options);
    setArmed(next.armed);
    if (next.armed === null) setLost(t('Seçtiğin hamle artık yapılamıyor: {name}.', { name: armed.option && 'name' in armed.option ? armed.option.name : termName(armed.kind === 'feature' ? armed.option.feature : 'help') }));
    else if (next.dropped > 0) setLost(t('Seçtiğin hedeflerden bazıları artık uygun değil; yeniden seç.'));
  });
  useEffect(() => {
    if (known.current === options) return;
    known.current = options;
    recheck();
  }, [options]);
  useEffect(() => {
    if (armed === null || armed.kind !== 'attack') setMarked(null);
  }, [armed]);

  // Aiming and walking take turns on the map.
  useEffect(() => {
    if (armed) setGoal(null);
  }, [armed]);

  // An area belongs to one option, and to one shape of it.
  const battle = wrap ? battleOf(combat) : null;
  const caster = battle?.fighters.find(({ id }) => id === actorId);
  const area = armed && caster ? areaOf(armed) : null;
  const shapeKey = area ? `${area.shape.kind}:${area.shape.feet}:${area.shape.width ?? ''}` : '';
  const armedKey = armed && identityOf(armed);
  const needsNoSpot = area !== null && askedOf(area.shape).length === 0;
  useEffect(() => {
    setSpot(needsNoSpot ? {} : null);
    setTrial(null);
  }, [armedKey, shapeKey, needsNoSpot]);
  /** Where the creature a spell calls may appear. The square is the player's to name or to leave to the rules. */
  const calls = battle && caster && armed?.kind === 'spell' ? (armed.option.calls ?? null) : null;
  const leap = battle && caster && armed && 'teleport' in armed.option ? (armed.option.teleport ?? calls) : calls;
  /** Somebody else is moved: the squares lie around whoever is picked. */
  const lifting = armed?.kind === 'feature' && MOVES_ANOTHER.has(armed.option.feature);
  const mover = lifting ? battle?.fighters.find(({ id }) => id === armed.picked[0]) : caster;
  const leapSquares =
    leap && battle && mover
      ? landings(battle.board, mover.at, sideOf(mover), leap, battle.fighters.filter(({ id, health }) => (calls !== null || id !== mover.id) && health !== 'dead').flatMap(squaresOf))
      : [];
  /** The square is for the Cleric's illusion and not for the Cleric. */
  const ghostly = armed?.kind === 'feature' && armed.option.feature === 'invoke-duplicity' && armed.choice !== 'swap';
  /** The square is the middle of the Cube of Nature's Sanctuary. */
  const cubed = armed?.kind === 'feature' && armed.option.feature === 'natures-sanctuary';
  const landing = leap ? (spot?.at ?? null) : null;
  const placed = leap ? landing !== null : area !== null && isPlaced(area.shape, spot);
  const shown = leap ? null : placed ? spot : (trial ?? spot);
  const lying =
    battle && caster && area && armed && shown
      ? aimedArea(battle, caster, { ...area, range: rangeOf(armed)?.near ?? area.range }, shown, rollsOf(armed)?.damage?.[0]?.type)
      : null;
  /** Those the area would touch, by whom it works on. */
  const caught = (lying?.caught ?? []).filter(({ side }) => area?.who === undefined || area.who === 'all' || (side === caster?.side) === (area.who === 'allies'));
  const kind = area?.who === 'allies' || (armed !== null && rollsOf(armed)?.healing !== undefined);
  /** Friends in the way of something that is not meant for them. */
  const friends = kind || area?.choose !== undefined ? [] : caught.filter(({ side }) => side === caster?.side);
  /** Those Sculpt Spells keeps from harm: the first in the fight's own order, never the caster. */
  const shielded = new Set(
    combat.combatants
      .filter(({ id }) => id !== actorId && friends.some((friend) => friend.id === id))
      .slice(0, area?.spares ?? 0)
      .map(({ id }) => id),
  );
  const endangered = friends.filter(({ id }) => !shielded.has(id));

  // The panel opens under the spells and features, which can be out of sight for a caster with a long list.
  const panel = useRef<HTMLDivElement>(null);
  const armedOption = armed?.option;
  const armedChoice = armed && 'choice' in armed ? armed.choice : null;
  useEffect(() => {
    // Newer browsers return a promise here, which React must not get as a cleanup.
    void panel.current?.scrollIntoView({ block: 'nearest' });
  }, [armedOption, ready, armedChoice]);

  const run = (command: PlayerCommand) => {
    setLost(null);
    setArmed(null);
    setReady(null);
    send(command);
  };

  const attack = (state: Extract<Armed, { kind: 'attack' }>, target: AttackOption['targets'][number]) =>
    run({
      type: 'attack',
      actorId,
      targetId: target.id,
      weapon: state.option.weapon,
      ...(state.twoHanded ? { twoHanded: true } : {}),
      ...(state.nonlethal && canSpare(state) ? { nonlethal: true } : {}),
      ...(target.how === 'ranged' ? { thrown: true } : {}),
      ...Object.fromEntries(kindsOf(state.option).map(({ key }) => [key, true])),
      ...(state.unarmed ? { unarmed: state.unarmed } : {}),
      ...(state.mastery ? { mastery: state.mastery } : {}),
      ...(state.cunning.length > 0 ? { cunning: state.cunning } : {}),
      // A Brutal Strike needs Reckless Attack this turn; the option still offers it when it has not been declared.
      ...(state.option.reckless && (state.reckless || state.brutal) ? { reckless: true } : {}),
      ...(state.brutal ? { brutal: state.brutal } : {}),
      ...(state.brutal && state.brutalAlso ? { brutalAlso: state.brutalAlso } : {}),
      ...Object.fromEntries(extrasOf(state.option, state.unarmed).flatMap(({ key }) => (state.extras.includes(key) ? [[key, true]] : []))),
      ...(state.technique && (state.extras.includes('flurry') || !state.option.flurry) ? { technique: state.technique } : {}),
      ...(state.onHit
        ? {
            onHit:
              state.onHit.slotLevel === null
                ? { spell: state.onHit.option.spell, free: true }
                : { spell: state.onHit.option.spell, slotLevel: state.onHit.slotLevel },
          }
        : {}),
      ...(state.dreadful ? { dreadful: state.dreadful } : {}),
      ...(state.maneuver ? { maneuver: state.maneuver } : {}),
      ...(state.maneuverTarget ? { maneuverTarget: state.maneuverTarget } : {}),
      ...(state.elemental ? { elemental: state.elemental } : {}),
      ...(state.bash ? { bash: state.bash } : {}),
      ...(state.psionic ? { psionic: state.psionic } : {}),
      ...(state.roots ? { roots: state.roots } : {}),
      ...(state.charges > 0 ? { charges: state.charges } : {}),
    });

  const cast = (state: Extract<Armed, { kind: 'spell' }>, targets: string[]) =>
    run({
      type: 'cast',
      actorId,
      spell: state.option.spell,
      ...(state.option.from ? { from: state.option.from.key } : {}),
      ...(state.slotLevel !== null ? { slotLevel: state.slotLevel } : state.points ? { pay: 'points' } : state.option.free && state.option.level > 0 && !state.option.from ? { free: true } : {}),
      ...(state.option.from ? storedAt(state.option.from) : {}),
      ...(targets.length > 0 ? { targets } : {}),
      ...(state.choice ? { choice: state.choice } : {}),
      ...(placed ? spot : {}),
      ...(state.option.divine ? { divine: true } : {}),
      ...(state.option.wish ? { wish: true } : {}),
      ...(state.metamagic.length > 0 ? { metamagic: state.metamagic } : {}),
      ...(state.transmute ? { transmute: state.transmute } : {}),
      ...(state.overchannel && canOverchannel(state) ? { overchannel: true } : {}),
      ...(state.surge && state.slotLevel !== null ? { surge: state.surge } : {}),
    });

  /** The second creatures a maneuver can name: enemies beside one that is in reach, or the other party members standing. */
  const secondTargets = (maneuver: Maneuver, option: AttackOption): string[] =>
    maneuver === 'sweeping-attack'
      ? [...new Set(Object.values(option.sweepTargets ?? {}).flat())]
      : combat.combatants
          .filter((one) => one.side === sides.get(actorId) && one.id !== actorId && one.health !== 'down' && one.health !== 'dead')
          .map((one) => one.id);

  const invokeFeature = (state: Pick<Extract<Armed, { kind: 'feature' }>, 'option' | 'choice' | 'amount'>, picked: string[]) => {
    // Commander's Strike names the ally first, then the enemy.
    const targets = [...(state.option.ally ? [state.option.ally] : []), ...picked];
    run({
      type: 'feature',
      actorId,
      feature: state.option.feature,
      ...(state.option.maneuver ? { maneuver: state.option.maneuver } : {}),
      ...(targets.length > 0 ? { targets } : {}),
      ...(state.choice ? { choice: state.choice } : {}),
      ...(placed ? spot : {}),
      ...(/^\d+$/.test(state.amount) && Number(state.amount) > 0 ? { amounts: [Number(state.amount)] } : {}),
    });
  };

  const attackAll = (picked: readonly string[]) => run({ type: 'multiattack', actorId, targetId: picked[0]!, targets: [...picked] });

  const invokePower = (option: PowerOption | FormPower, targets: string[]) => {
    const where = placed ? spot : {};
    if ('action' in option) run({ type: 'special', actorId, action: option.action, targets, ...where });
    else run({ type: 'item', actorId, item: option.item, power: option.power, ...(targets.length > 0 ? { targets } : {}), ...where });
  };

  const armAttack = (option: AttackOption, onHit: Extract<Armed, { kind: 'attack' }>['onHit'] = null) =>
    setArmed({
      kind: 'attack',
      option,
      twoHanded: option.bothHands === true,
      nonlethal: false,
      unarmed: option.unarmedModes?.[0] ?? null,
      mastery: null,
      cunning: [],
      reckless: false,
      brutal: null,
      brutalAlso: null,
      extras: [],
      technique: null,
      dreadful: null,
      maneuver: null,
      maneuverTarget: null,
      elemental: null,
      bash: null,
      psionic: null,
      roots: null,
      onHit,
      charges: 0,
    });

  const armSpell = (option: SpellOption) => {
    const slotLevel = option.level === 0 || option.free ? null : (option.slotLevels[0] ?? null);
    setArmed({
      kind: 'spell',
      option,
      slotLevel,
      points: option.points !== undefined && slotLevel === null && !option.free,
      // What is best depends on the target for these, so the server decides unless the player says otherwise.
      choice: option.spell === 'enlarge-reduce' || FORM_SPELLS.has(option.spell) || HEALS_WHAT_IS_THERE.has(option.spell) ? null : (option.choices?.[0] ?? null),
      picked: [],
      // With the action spent, only Quickened Spell still gets the spell out.
      metamagic: option.quickenedOnly ? ['quickened-spell'] : [],
      overchannel: false,
      surge: null,
      transmute: null,
    });
  };

  const armFeature = (option: FeatureOption) => {
    const start = { option, choice: MANY_CHOICES.has(option.feature) ? null : (option.choices?.[0] ?? null), amount: '' };
    if (!option.targets && !option.choices && !option.area && !option.teleport) return invokeFeature(start, []);
    setArmed({ kind: 'feature', picked: PICKS_ITSELF.has(option.feature) && option.targets?.length === 1 ? [...option.targets] : [], ...start });
  };

  /** What tells apart the entries of a feature the server offers once for each ally; null for the others. */
  const placeOf = (option: FeatureOption): string | null => (option.ally ? nameOf(option.ally) : null);

  /** The spray of the sea put around a friend, which is another matter than one's own. */
  const givesAway = (option: FeatureOption): boolean => option.feature === 'wrath-of-the-sea' && option.choices?.includes('gift') === true;

  /** Whether a feature that lasts is on already, so using it again spends nothing more. */
  const runs = (option: FeatureOption): boolean =>
    LASTING.has(option.feature) &&
    !givesAway(option) &&
    combat.combatants.find((combatant) => combatant.id === actorId)?.effects.some((effect) => effect === option.feature) === true;
  /** Pressed while the Rage is on, it only keeps it going: nothing new begins, and no use is spent. */
  const keepsRage = (option: FeatureOption): boolean => option.feature === 'rage' && rage !== 'off';
  /** What an option does beside the others of the same feature. */
  const roleOf = (option: FeatureOption): string => {
    if (option.feature === 'starry-form' && runs(option)) return option.choices ? t('takımyıldızını değiştir') : t('Archer atışı');
    if (option.feature === 'natures-sanctuary' && runs(option)) return t('yerini değiştir');
    if (option.feature === 'moonlight-step' && option.targets) return t('bir dostunla');
    if (keepsRage(option)) return t('sürdür');
    if (givesAway(option) && option.choices!.length > 1) return t('dostuna ver');
    if (option.feature === 'hand-of-healing' && option.choices && option.cost === 'bonus') return t('Flurry of Blows ile başla');
    return '';
  };
  /** Whom the feature can be aimed at with the choice made; of the Starry Forms only the Archer shoots, and a bidden beast needs an enemy only to help against. */
  const targetsOf = ({ option, choice }: Extract<Armed, { kind: 'feature' }>) =>
    (option.feature === 'starry-form' && option.choices && choice !== 'archer') || (option.feature === 'exceptional-training' && choice !== 'help') ? undefined : option.targets;
  const optionalTarget = (option: FeatureOption): boolean => OPTIONAL_TARGETS.has(option.feature) && !runs(option) && !givesAway(option);

  /** Whom the attack can go for with what is chosen on it so far. */
  const attackTargets = ({ option, nonlethal, unarmed, brutal, maneuver, maneuverTarget, onHit }: Extract<Armed, { kind: 'attack' }>) =>
    option.targets.filter(
      (target) =>
        // The server lists who is small enough to grapple or shove, who a Brutal Strike can be aimed
        // at, and which on-hit spells need a hit in melee.
        (unarmed === null || unarmed === 'damage' || (option.wrestleTargets ?? []).includes(target.id)) &&
        (brutal === null || (option.brutalTargets ?? []).includes(target.id)) &&
        (maneuver !== 'sweeping-attack' || (maneuverTarget !== null && (option.sweepTargets?.[target.id] ?? []).includes(maneuverTarget))) &&
        (!onHit?.option.melee || target.how === 'melee') &&
        (!nonlethal || !canSpare({ option, unarmed }) || target.how === 'melee'),
    );

  const steps = options.steps ?? [];
  const walk = ({ x, y }: Square) => run({ type: 'move', actorId, to: { x, y } });
  const applyItem = (option: ItemOption, targetId?: string) => run({ type: 'item', actorId, item: option.item, ...(targetId ? { targetId } : {}) });
  /** Whether the teleport takes along those picked where they stand now. */
  const guests = armed !== null && (armed.kind === 'spell' ? armed.option.guests !== undefined : armed.kind === 'feature' && WITH_GUESTS.has(armed.option.feature));
  /** Whether a creature is next to the square the teleport ends on. */
  const besideLanding = (id: string): boolean => {
    const other = battle?.fighters.find((fighter) => fighter.id === id);
    return other !== undefined && battle !== null && caster !== undefined && landing !== null && feetBetween(battle.board, landing, sideOf(caster), other.at, sideOf(other)) <= 5;
  };
  /** Someone stands in reach of a Grapple or a Shove, and is too large for it. */
  const tooBig = armed?.kind === 'attack' && armed.unarmed !== null && armed.unarmed !== 'damage' && armed.option.targets.some((target) => target.how === 'melee') && !armed.option.wrestleTargets?.length;
  /** Everyone the chosen attack, spell, feature or item can be aimed at. */
  const aims: readonly string[] = !armed || disabled
    ? []
    : area
      ? area.choose !== undefined && placed ? caught.map(({ id }) => id) : []
    : armed.kind === 'attack'
      ? attackTargets(armed).map((target) => target.id)
      : armed.kind === 'help'
        ? armed.option.targets.map(({ id }) => id)
      : armed.kind === 'spell'
        ? leap ? (armed.option.guests ?? []) : spellTargetLimit(armed) === 0 ? [] : spellTargets(armed)
        : armed.kind === 'item' || armed.kind === 'power' || armed.kind === 'multi'
          ? (armed.option.targets ?? [])
          : armed.option.feature === 'beast-walk' ? [] : (targetsOf(armed) ?? []).filter((id) => !leap || lifting || guests || besideLanding(id));
  const range = armed && rangeOf(armed);
  const distant = new Set(range ? combat.combatants.filter(({ id, feet }) => aims.includes(id) && (feet ?? 0) > (range.far ?? range.near)).map(({ id }) => id) : []);
  const place = (point: Square, chosen: boolean) => {
    if (!area || !caster || !armed) return;
    const next = aimAt(area.shape, point, caster, placed ? null : spot);
    if (!chosen) {
      if (!placed && !sameAim(trial, next)) setTrial(next);
      return;
    }
    if (!next || !battle || aimedArea(battle, caster, { ...area, range: range?.near ?? area.range }, next, undefined).outside) return;
    // The first click lays it down, the second on the same spot lets it go, unless a friend stands in it. A spell waits for its button.
    if (placed && sameAim(spot, next)) {
      if (endangered.length === 0 && armed.kind === 'feature') invokeFeature(armed, []);
      if (endangered.length === 0 && armed.kind === 'power') invokePower(armed.option, []);
      return;
    }
    setSpot(next);
    setTrial(null);
    if (area.choose !== undefined && isPlaced(area.shape, next) && 'picked' in armed) {
      const inside = aimedArea(battle, caster, area, next, undefined).caught;
      setArmed({ ...armed, picked: inside.filter(({ side }) => (side === caster.side) === kind).slice(0, area.choose).map(({ id }) => id) });
    }
  };
  const land = (square: Square) => {
    if (!armed || (armed.kind !== 'spell' && armed.kind !== 'feature' && armed.kind !== 'power')) return;
    // As with a walk, the first click shows it and the second does it. A spell waits for its button.
    if (armed.kind === 'feature' && landing && landing.x === square.x && landing.y === square.y && !(guests && armed.option.targets && !optionalTarget(armed.option) && armed.picked.length === 0)) return invokeFeature(armed, armed.picked);
    if (armed.kind === 'power' && landing && landing.x === square.x && landing.y === square.y) return invokePower(armed.option, []);
    setSpot({ at: square });
    // Who comes along is picked where they stand now.
    if (guests || lifting) return;
    // Whoever was picked beside another square may be out of reach from this one.
    setArmed({ ...armed, picked: [] });
  };
  /** The enemies that get an Opportunity Attack on the walk to the goal, by name. */
  const risk =
    goal && !disabled && !armed && !ready
      ? (options.risks?.find(([x, y]) => x === goal.x && y === goal.y)?.[2] ?? [])
          .map((id) => combat.combatants.find((combatant) => combatant.id === id)?.name ?? id)
          .join(', ')
      : '';
  const controls: MapControls = {
    leap: leap && caster && !disabled ? { from: leap.from ?? mover?.at ?? caster.at, squares: leapSquares, goal: landing, onPick: land, ...(cubed ? { cube: 3 } : {}) } : null,
    area: lying && { drawing: lying.drawing, mood: lying.outside ? 'far' : placed ? 'fixed' : 'aim', caught: new Set(caught.map(({ id }) => id)), endangered: new Set(endangered.map(({ id }) => id)) },
    onAim: area && !disabled && askedOf(area.shape).length > 0 && !(placed && area.choose !== undefined) ? place : null,
    steps: disabled || armed || ready ? [] : steps,
    goal,
    goalRisk: risk ? t('Opportunity Attack: {names}', { names: risk }) : null,
    // The first tap shows the way and its cost, the second walks it.
    onGoal: (square) => (goal && goal.x === square.x && goal.y === square.y ? walk(square) : setGoal(square)),
    targets: new Set(aims),
    picked: marked !== null ? [marked] : armed && 'picked' in armed ? armed.picked : [],
    range,
    distant,
    rolls: (id) => {
      if (!armed || !aims.includes(id)) return null;
      const rolls = rollsOf(armed, id);
      return distant.has(id) ? { ...rolls, note: t('Önce yanına yürürsün.') } : rolls;
    },
    onTarget: (id) => {
      if (!armed || !aims.includes(id)) return false;
      if (armed.kind === 'attack') {
        const target = attackTargets(armed).find((one) => one.id === id);
        // A finger covers more than one square: on a touch screen the first tap marks, the second strikes.
        if (target && TOUCH && marked !== id) setMarked(id);
        else if (target) attack(armed, target);
        return true;
      }
      if (armed.kind === 'help') {
        run({ type: 'help', actorId, targetId: id });
        return true;
      }
      if (armed.kind === 'item') {
        applyItem(armed.option, id);
        return true;
      }
      if (armed.kind === 'multi') {
        setArmed({ ...armed, picked: armed.picked.length < armed.option.count ? [...armed.picked, id] : [id] });
        return true;
      }
      const limit = area?.choose ?? (armed.kind === 'spell' ? (guests ? 1 : spellTargetLimit(armed)) : (armed.option.maxTargets ?? null));
      // One target is all it takes, unless something else is still to be chosen. A spell waits for its button.
      if (limit === 1 && !area && !leap && armed.kind === 'feature' && !optionalTarget(armed.option)) {
        invokeFeature(armed, [id]);
        return true;
      }
      if (limit === 1 && !area && armed.kind === 'power') {
        invokePower(armed.option, [id]);
        return true;
      }
      const { picked } = armed;
      const full = limit !== null && picked.length >= limit;
      const again = armed.kind === 'spell' && canRepeat(armed.option);
      const without = picked.filter((one) => one !== id);
      if (lifting) setSpot(null);
      setArmed({ ...armed, picked: picked.includes(id) && (!again || full) ? without : limit === 1 ? [id] : full ? picked : [...picked, id] });
      return true;
    },
  };
  const actor = combat.combatants.find(({ id }) => id === actorId);
  const prone = actor?.conditions.includes('prone') === true;
  const breath = actor && breathText(actor);
  const running = runningOn(actorId, combat.combatants);
  const host = actor?.inside && combat.combatants.find(({ id }) => id === actor.inside);
  const goalCost = goal && steps.find(([x, y]) => x === goal.x && y === goal.y)?.[2];

  const rolls = armed && rollsOf(armed);
  /** Whether the chosen option asks for a creature at all. */
  const aiming = armed !== null && area === null && leap === null && (armed.kind === 'spell' ? spellTargetLimit(armed) !== 0 : armed.kind !== 'feature' || targetsOf(armed) !== undefined);
  const usable = options.attacks.filter((option) => option.targets.length > 0);
  // A weapon with several ways to attack, such as a Monk's fists, is named once.
  const outOfReach = options.attacks.filter(
    (option, index, all) =>
      option.targets.length === 0 && !option.extra && all.findIndex((other) => other.weapon === option.weapon && other.targets.length === 0) === index,
  );

  const featureInfo = (option: FeatureOption): MoveInfo => {
    const area = option.areas ? null : option.area;
    return {
      name: termName(featureKey(option)),
      kind: placeOf(option),
      cost: featureCost(option),
      price: [priceOf(option), runs(option) || keepsRage(option) ? t(' · sürüyor') : usesOf(option)].map((part) => part.replace(/^ · /, '')).filter(Boolean).join(' · '),
      facts: factsOf(option.rolls, area?.origin === 'self' ? t('Kendisi') : reachOf(area?.range ?? option.range), area),
      text: keepsRage(option) ? { table: 'action', key: 'keep-rage' } : { table: 'feature', key: PART_OF[option.feature] ?? featureKey(option), ...(option.grown ? { also: option.grown } : {}) },
    };
  };

  /** What a power's item is in the rule data and in a picture. */
  const itemOf = ({ item }: PowerOption) => member?.equipment?.items.find(({ key }) => key === item);

  /** What the caster has ready, and what a god or a Wish would cast for them out of far longer lists. */
  const own = options.spells.filter(({ divine, wish }) => !divine && !wish);
  const granted = options.spells.filter(({ divine }) => divine);
  const wished = options.spells.filter(isWish);
  /** The spells of magic items, item by item. */
  const lent = [...new Set(options.itemSpells?.map(({ from }) => from?.key))].map((key) => (options.itemSpells ?? []).filter(({ from }) => from?.key === key));
  const endTurn = () => run({ type: 'end_turn', actorId });
  // Never for a character that somebody else at the table can also move.
  const ending = useAutoEnd(`${combat.round}:${actorId}`, !waiting && !disabled && !armed && !ready && alone && nothingLeft(options), endTurn);
  useFightKeys(wrap !== undefined && !waiting && !disabled, {
    cancel: () => {
      if (!armed && !ready && !goal) return false;
      letGo();
      setGoal(null);
      return true;
    },
  });
  /** The slots of a level where one is chosen, with the one that would go. */
  const starsOf = (level: number, spend: boolean): ReactNode => {
    const slot = member?.spellSlots.find((one) => one.level === level);
    return slot ? <SlotStars slot={slot} spend={spend ? 1 : 0} /> : 'slot';
  };
  const spending = spendingOf(armed, runs, options.metamagic);
  const { multiattack } = options;
  const multi: Move[] = multiattack
    ? [
        {
          key: 'multiattack',
          group: 'attacks',
          info: { name: 'Multiattack', cost: 'action', kind: t('{count} saldırı', { count: options.multiattacks ?? 1 }) },
          picture: <Icon name="sword-clash" />,
          cost: 'action',
          pick: () => setArmed({ kind: 'multi', option: { name: 'Multiattack', targets: multiattack, count: options.multiattacks ?? 1 }, picked: [] }),
        },
      ]
    : [];
  const attackMoves: Move[] = [
    ...multi,
    ...usable.map((option): Move => {
      const kinds = kindsOf(option);
      return {
        key: ['attack', option.weapon, ...kinds.map(({ key }) => key)].join(':'),
        group: 'attacks',
        info: { ...attackInfo(option), price: option.ammo === undefined ? null : t('{count} cephane', { count: option.ammo }) },
        picture: <Icon name={weaponIcon(option.made ?? option.weapon)} />,
        cost: markOf(option.cost),
        mark: kinds.find(({ label }) => label)?.label[0],
        pick: () => armAttack(option),
      };
    }),
    ...outOfReach.map(
      (option): Move => ({
        key: `attack:${option.weapon}`,
        group: 'attacks',
        info: attackInfo(option),
        picture: <Icon name={weaponIcon(option.made ?? option.weapon)} />,
        cost: markOf(option.cost),
        pick: () => {},
        off: unreadyOf(option) ?? t('Menzilde hedef yok'),
      }),
    ),
    ...(options.specials ?? []).map((special): Move => {
      const option: FormPower = { ...special, name: special.action };
      return {
        key: `special:${option.action}`,
        group: 'attacks',
        info: powerInfo(option),
        picture: <Icon name={spellIcon(option.action.toLowerCase().replaceAll(' ', '-'))} />,
        cost: option.cost,
        pick: () => setArmed({ kind: 'power', option, picked: [] }),
      };
    }),
  ];

  /** A move that asks for nothing more: it waits for its button, since an icon is easily pressed by mistake. */
  const plainMove = (key: string, info: MoveInfo, icon: IconName, command: PlayerCommand, mark?: string): Move => {
    const picture = <Icon name={icon} />;
    return { key, group: 'acts', info, picture, cost: info.cost ?? null, mark, pick: () => setReady({ info, picture, go: () => run(command) }) };
  };
  /** What the rules have an action for and this turn cannot offer: shown all the same, with the reason. */
  const idle = (key: 'hide' | 'help' | 'search', why: string): Move => ({
    key: key === 'help' ? 'help' : `${key}:false:false`,
    group: 'acts',
    info: { name: termName(key), cost: 'action', text: { table: 'action', key } },
    picture: <Icon name={ACTION_ICONS[key]} />,
    cost: 'action',
    pick: () => {},
    off: why,
  });
  const { withheld = {} } = options;
  const lackingWhy = useLackingText(withheld.lacking);
  /** What the game has no rules for: the Game Master settles it in words. */
  const byWord = (key: 'ready' | 'influence', name: string): Move => ({
    key,
    group: 'acts',
    info: { name, cost: 'action', text: { table: 'action', key } },
    picture: <Icon name={key === 'ready' ? 'hourglass' : 'talk'} />,
    cost: 'action',
    pick: () => {},
    off: t('Bunun düğmesi yok: ne yapmak istediğini GM’e yaz.'),
  });
  const holdInfo: MoveInfo = { name: t('Hazırlan'), cost: 'action', text: { table: 'action', key: options.ready ? 'hold-back' : 'ready' } };
  const actMoves: Move[] = [
    ...options.standardActions.map((entry) =>
      plainMove(
        `${entry.action}:${entry.bonus}:${entry.haste === true}`,
        { name: termName(entry.action), kind: entry.haste ? 'Haste' : null, cost: entry.bonus ? 'bonus' : 'action', text: { table: 'action', key: entry.action } },
        ACTION_ICONS[entry.action],
        { type: 'action', actorId, action: entry.action, ...(entry.bonus ? { bonus: true } : {}), ...(entry.haste ? { haste: true } : {}) },
        entry.haste ? 'H' : undefined,
      ),
    ),
    ...(options.help
      ? [
          {
            key: 'help',
            group: 'acts',
            info: { name: 'Help', cost: 'action', facts: factsOf(null, reachOf(5)), text: { table: 'action', key: 'help' } },
            picture: <Icon name={ACTION_ICONS.help} />,
            cost: 'action',
            pick: () => setArmed({ kind: 'help', option: { targets: options.help ?? [] } }),
          } satisfies Move,
        ]
      : []),
    ...(withheld.hide ? [idle('hide', NO_HIDING[withheld.hide])] : []),
    ...(withheld.search ? [idle('search', t('Saklanan bir düşman yok.'))] : []),
    ...(withheld.help ? [idle('help', t('Yardım edebileceğin kimse 5 ft içinde değil.'))] : []),
    ...(options.ready
      ? [
          {
            key: 'ready',
            group: 'acts',
            info: holdInfo,
            picture: <Icon name="hourglass" />,
            cost: 'action',
            pick: () => setReady({ info: holdInfo, picture: <Icon name="hourglass" />, go: () => {}, hold: true }),
          } satisfies Move,
        ]
      : options.actions > 0 && member
        ? [byWord('ready', holdInfo.name)]
        : []),
    ...(options.actions > 0 && member ? [byWord('influence', t('Etkile'))] : []),
    ...(options.escapes ?? []).map((hold) =>
      plainMove(hold, { name: HOLDS[hold].name, kind: HOLDS[hold].note, ...(options.slips?.includes(hold) ? { cost: 'movement', price: '5 ft' } : { cost: 'action' }), text: { table: 'action', key: hold } }, HOLD_ICONS[hold], { type: 'escape', actorId, from: hold }),
    ),
    ...(options.mounts ?? []).map((id) =>
      plainMove(`mount:${id}`, { name: 'Mount', kind: nameOf(id), cost: 'movement', price: t('Hareket Hızının yarısı'), text: { table: 'action', key: 'mount' } }, ACTION_ICONS.mount, { type: 'mount', actorId, targetId: id }, nameOf(id)[0]),
    ),
    ...(options.riding?.actions ?? []).map((action) =>
      plainMove(`riding:${action}`, { name: termName(action), kind: t('Bineğin yapar'), text: { table: 'action', key: `mount-${action}` } }, ACTION_ICONS[action], { type: 'action', actorId, action, mount: true }, 'M'),
    ),
    ...(options.riding?.dismount ? [plainMove('dismount', { name: 'Dismount', cost: 'movement', price: t('Hareket Hızının yarısı'), text: { table: 'action', key: 'dismount' } }, ACTION_ICONS.dismount, { type: 'dismount', actorId })] : []),
    ...(options.drops
      ? [
          plainMove(
            'drop',
            {
              name: options.drops === 'delayed-blast-fireball' ? t('Patlat') : t('Konsantrasyonu bırak'),
              kind: termName(options.drops),
              text: { table: 'action', key: options.drops === 'delayed-blast-fireball' ? 'drop-blast' : 'drop-concentration' },
            },
            options.drops === 'delayed-blast-fireball' ? 'fireball' : ACTION_ICONS.drop,
            { type: 'drop_concentration', actorId },
          ),
        ]
      : []),
  ];

  const spellMove = (option: SpellOption): Move => {
    const info = spellInfo(option);
    const rolls = option.rolls?.[option.slotLevels[0] ?? 0] ?? option.rolls?.[option.level];
    return {
      kin: `spell:${option.spell}:${option.from?.key}:${option.from?.level}`,
      key: `${option.spell}:${option.divine === true}:${option.wish === true}:${option.again === true}:${option.from?.key}:${option.from?.level}`,
      group: option.from ? `item:${option.from.key}` : `level:${option.level}`,
      info: {
        ...info,
        kind: [info.kind, option.again && (MOVES_ON.has(option.spell) ? t('yeni hedefe taşı') : AREA_MOVES.has(option.spell) ? t('alanını taşı') : t('sürüyor, yeniden kullan')), option.divine && option.wish && t('2d4 Uzun Dinlenme'), option.costless && 'Bewitching Magic'].filter(Boolean).join(' · '),
      },
      picture: <SpellIcon spell={option.spell} tone={rolls?.damage?.[0]?.type ?? (rolls?.healing ? 'healing' : undefined)} />,
      cost: option.costless || option.time === 'free' ? null : option.time,
      mark: option.innate?.left !== undefined ? String(option.innate.left) : undefined,
      pick: () => armSpell(option),
    };
  };

  /** A spell that waits for its price: shown, so that nobody thinks the character does not know it. */
  const unpaidMove = ({ spell, name, level, time, gp }: NonNullable<NonNullable<TurnOptions['withheld']>['unpaid']>[number]): Move => ({
    key: `unpaid:${spell}`,
    group: `level:${level}`,
    info: { name, kind: spellLevelName(level), cost: time, components: spell, text: { table: 'spell', key: spell } },
    picture: <SpellIcon spell={spell} />,
    cost: time,
    pick: () => {},
    off: t('Malzemesi en az {gp} GP; kesendeki para yetmiyor.', { gp }),
  });

  /** The same for one that waits for its components, where the table asks for them. */
  const lackingMove = (short: NonNullable<NonNullable<TurnOptions['withheld']>['lacking']>[number]): Move => ({
    // The spell itself, while it can be cast: getting or using up a component leaves one tile of the two.
    kin: `spell:${short.spell}:undefined:undefined`,
    key: `lacking:${short.spell}`,
    group: `level:${short.level}`,
    info: { name: short.name, kind: spellLevelName(short.level), cost: short.time, components: short.spell, text: { table: 'spell', key: short.spell } },
    picture: <SpellIcon spell={short.spell} />,
    cost: short.time,
    pick: () => {},
    off: lackingWhy(short),
  });

  const riders = ridersOf(options.attacks);
  /** A smite and its like: choosing it readies the attack it rides on, with the spell already on it. */
  const riderMove = (rider: Rider): Move => {
    const { spell, attacks: [first] } = rider;
    return {
      key: `rider:${spell.spell}`,
      group: `level:${spell.level}`,
      info: riderInfo(rider),
      picture: <SpellIcon spell={spell.spell} tone={spell.rolls?.[cheapest(spell) ?? 0]?.damage?.[0]?.type} />,
      cost: 'bonus',
      pick: () => first && armAttack(first, { option: riderOn(first, spell.spell) ?? spell, slotLevel: cheapest(spell) }),
      off: first ? undefined : spell.melee ? t('Yakın dövüş menzilinde hedef yok.') : t('Menzilde hedef yok'),
    };
  };

  const featureMove = (option: FeatureOption): Move => {
    const info = featureInfo(option);
    const place = placeOf(option);
    const role = roleOf(option).replace(/^ · /, '');
    const only = option.choices?.length === 1 && !UNSAID_CHOICES.has(option.choices[0] ?? '') ? choiceName(option.choices[0] ?? '', option.feature) : null;
    const picture = <Icon name={featureIcon(featureKey(option))} />;
    const told = { ...info, kind: [only, role, place].filter(Boolean).join(' · ') };
    // One that asks for nothing would be used at once, so it waits for its button.
    const asks = option.targets || option.choices || option.area || option.teleport;
    return {
      kin: ['feature', featureKey(option), option.ally, option.cost].join(':'),
      key: ['feature', featureKey(option), option.ally, option.choices, option.targets !== undefined].join(':'),
      group: 'features',
      info: told,
      picture,
      cost: featureCost(option),
      mark: (place ?? only)?.[0],
      pick: () => (asks ? armFeature(option) : setReady({ info: told, picture, go: () => armFeature(option) })),
    };
  };

  const itemMoves: Move[] = [
    ...options.items.map((option): Move => {
      const info = itemInfo(option, options);
      const name = option.lit === undefined ? option.name : option.lit ? t('{light}: söndür', { light: option.name }) : t('{light}: yak', { light: option.name });
      const picture = <Icon name={option.lit === undefined ? consumableIcon(option.item) : lightIcon(option.name)} />;
      return {
        key: `bag:${option.item}`,
        group: 'items',
        info: { ...info, name },
        picture,
        cost: itemCost(option, options),
        mark: option.count > 1 ? String(option.count) : undefined,
        pick: () => (option.targets ? setArmed({ kind: 'item', option }) : setReady({ info: { ...info, name }, picture, go: () => applyItem(option) })),
      };
    }),
    ...(options.powers ?? []).map((option): Move => {
      const item = itemOf(option);
      const info = powerInfo(option, item?.index ?? option.item);
      const picture = <Icon name={item?.magic ? magicIcon(item.index, item.magic) : 'feature'} />;
      return {
        key: `power:${option.item}:${option.power}`,
        group: 'items',
        info,
        picture,
        cost: option.cost,
        mark: option.charges ? String(option.charges.left) : undefined,
        pick: () => (option.targets ? setArmed({ kind: 'power', option, picked: [] }) : setReady({ info, picture, go: () => invokePower(option, []) })),
      };
    }),
  ];

  const moves = [...attackMoves, ...actMoves, ...[...own, ...lent.flat()].map(spellMove), ...riders.map(riderMove), ...(withheld.unpaid ?? []).map(unpaidMove), ...(withheld.lacking ?? []).map(lackingMove), ...options.features.map(featureMove), ...itemMoves];
  const slots = member?.spellSlots.filter(({ max }) => max > 0) ?? [];
  const levels = [...new Set([...own.map(({ level }) => level).filter((level) => level > 0), ...riders.map(({ spell }) => spell.level), ...(withheld.unpaid ?? []).map(({ level }) => level), ...(withheld.lacking ?? []).flatMap(({ level }) => (level > 0 ? [level] : [])), ...slots.map(({ level }) => level)])].sort((a, b) => a - b);
  const groups: MoveGroup[] = [
    { id: 'attacks', tab: 'attacks', name: t('Saldırı') },
    { id: 'level:0', tab: 'spells', name: t('Bazbüyü') },
    ...levels.map((level) => {
      const slot = slots.find((one) => one.level === level);
      return { id: `level:${level}`, tab: 'spells', name: spellLevelName(level), left: slot && <SlotStars slot={slot} spend={spending.slot === level ? 1 : 0} /> };
    }),
    ...lent.map(([first]) => ({
      id: `item:${first?.from?.key}`,
      tab: 'spells',
      name: [first?.from?.name, first?.from?.charges && t('{count} yük', { count: first.from.charges.left })].filter(Boolean).join(' · '),
    })),
    { id: 'features', tab: 'features', name: t('Özellik'), left: member && mainPool(member, spending.points) },
    { id: 'items', tab: 'items', name: t('Eşya') },
    { id: 'acts', tab: 'acts', name: t('Diğer') },
  ];
  const main = usable[0] ?? options.attacks[0];
  const tabs: MoveTab[] = [
    { id: 'attacks', name: t('Saldırı'), icon: main ? weaponIcon(main.made ?? main.weapon) : 'attack' },
    { id: 'spells', name: t('Büyü'), icon: 'spell' },
    { id: 'features', name: t('Özellik'), icon: 'feature' },
    { id: 'items', name: t('Eşya'), icon: 'round-potion' },
    { id: 'acts', name: t('Diğer'), icon: 'sprint' },
  ];
  const spentWhy = ({ key, cost, group }: Move): string => {
    if (rage === 'kept' && key.startsWith('feature:rage:')) return t('Rage’in sonraki turunun sonuna kadar sürüyor.');
    const gone = (cost === 'action' && options.actions === 0) || (cost === 'bonus' && !options.bonusAction);
    if (gone) return t('{cost} bu tur harcandı.', { cost: COST_NAMES[cost!] });
    const slot = slots.find(({ level }) => group === `level:${level}`);
    if (slot?.left === 0) return t('Büyü Hanesi kalmadı.');
    const { withheld } = options;
    if (withheld?.casting && (group.startsWith('level:') || group.startsWith('item:'))) return NO_CASTING[withheld.casting];
    if (withheld?.magic && cost === 'action' && (group.startsWith('level:') || group.startsWith('item:') || group === 'features')) return t('Action Surge’ün ek Aksiyonu Büyü Aksiyonu olamaz.');
    if (slot && withheld?.slots) return withheld.slots === 'quickened' ? t('Quickened Spell’den sonra bu tur yalnız bazbüyü yapılır.') : t('Bu tur zaten bir Büyü Hanesi harcadın.');
    if (key.startsWith('rider:') || (group === 'attacks' && options.actions === 0 && options.attacksLeft === 0)) return t('Bu tur saldırı hakkın kalmadı.');
    const pool = group === 'features' && member?.resources.find((resource) => key.startsWith(`feature:${resource.key}:`));
    if (pool && pool.left === 0) return t('Kullanım hakkın kalmadı.');
    if (group === 'features') return t('Bu tur kullandın ya da şu an uygun bir hedef yok.');
    if (group.startsWith('level:') || group.startsWith('item:')) return t('Şu an uygun bir hedef yok.');
    if (group === 'items') return t('Kalmadı ya da şu an kimsenin işine yaramaz.');
    return t('Durum değişti, artık yapılamaz.');
  };
  const chosenKey = armed || ready ? held : null;
  renew.current = () => {
    const again = moves.find((move) => move.key === held && move.off === undefined);
    again?.pick();
    return again !== undefined;
  };
  const letGo = () => {
    setLost(null);
    setArmed(null);
    setReady(null);
  };
  const choose = (move: Move) => {
    tip.close();
    letGo();
    if (chosenKey === move.key) return;
    setHeld(move.key);
    setGoal(null);
    move.pick();
  };
  const spellTile = (option: SpellOption) => {
    const move = spellMove(option);
    return <MoveTile key={move.key} move={move} held={chosenKey === move.key} disabled={disabled} about={tip.about} onPick={choose} />;
  };
  /** The weapons a spell taken from the list can go with; one chosen on an attack has its weapon already. */
  const asked = armed?.kind === 'attack' && armed.onHit && chosenKey === `rider:${armed.onHit.option.spell}` ? armed.onHit.option.spell : null;
  const carriers = riders.find(({ spell }) => spell.spell === asked)?.attacks ?? [];
  const powers = member && <Powers member={member} />;

  const downed = <Downed combat={combat} member={member} />;
  const turn = waiting ? (
    <div className="turn">
      {downed}
      <div className="turn-head">
        {waiting}
        {powers}
      </div>
    </div>
  ) : (
    <div className="turn">
      {downed}
      {lost && <p className="turn-lost" role="status">{lost}</p>}
      {!armed && !ready && (
        <div className="turn-head">
          <strong>{tx('Sıra sende: {actorName}', { actorName })}</strong>
          {breath && <small className="turn-breath">{breath}</small>}
          {actor?.effects.includes('time-stop') && <small className="turn-breath">{[t('Time Stop: başka bir yaratığa dokunursan zaman yeniden akar.'), actor.turnsAhead && t('{count} turun daha var.', { count: actor.turnsAhead })].filter(Boolean).join(' ')}</small>}
          {rage !== 'off' && <small className="turn-breath">{rage === 'kept' ? t('Rage sürüyor') : t('Rage sürüyor; saldırmadan bitirirsen söner')}</small>}
          {running.length > 0 && (
            <small className="turn-running">
              {t('Sende süren:')}{' '}
              {running.map(({ id, name, notes }) => (
                <span key={id} title={[stateLines[id], ...notes].filter(Boolean).join(' ')}>
                  <span lang="en">{name}</span>
                  {notes[0] && ` · ${notes[0]}`}
                </span>
              ))}
            </small>
          )}
          {options.hands && <Hands hands={options.hands} member={member} {...(onEmptyHand ? { onEmpty: onEmptyHand } : {})} />}
          <TurnPurse options={options} walk={goalCost ?? 0} />
          <span className="turn-walk">
            {!(goal && goalCost) && !options.canStand && !prone && <span className="hint">{TOUCH ? t('Dokununca seçilir, basılı tutunca ne yaptığı açılır.') : t('Üstüne gelince ne yaptığı açılır, tıklayınca seçilir.')}</span>}
            {goal && goalCost && (
              <button type="button" className="small" disabled={disabled} onClick={() => walk(goal)}>
                <ButtonName icon={ACTION_ICONS.walk} cost="movement">{prone ? t('Buraya sürün') : options.riding ? t('Buraya sür') : t('Buraya yürü')}</ButtonName>
                <small>{goalCost} ft</small>
              </button>
            )}
            {goal && goalCost && risk && (
              <span className="turn-risk" role="status">
                {t('Dikkat: bu yürüyüş {names} için Fırsat Saldırısı hakkı doğurur. Geri Çekilme ile güvenle uzaklaşırsın.', { names: risk })}
              </span>
            )}
            {options.canStand && (
              <button type="button" className="ghost small" disabled={disabled} onClick={() => run({ type: 'stand', actorId })}>
                <ButtonName icon={ACTION_ICONS.stand} cost="movement">{t('Ayağa kalk')}</ButtonName>
              </button>
            )}
            {prone && steps.length > 0 && <span className="hint">{t('Yerdesin. Sürünmek iki kat Hareket Hızı harcar.')}</span>}
          </span>
          <span className="turn-ends">
            {stepIn}
            {ending.seconds !== null && (
              <button type="button" className="ghost small turn-hold" onClick={ending.wait}>
                {t('Bekle')}
              </button>
            )}
            <button type="button" className="turn-end" disabled={disabled} onClick={endTurn}>
              {t('Turu bitir')}
              {ending.seconds !== null && <b className="turn-count" aria-hidden>{ending.seconds}</b>}
            </button>
            {ending.seconds !== null && <span className="visually-hidden" role="status">{t('Yapacak bir şey kalmadı, tur birazdan bitiyor.')}</span>}
          </span>
        </div>
      )}

      {host && <p className="hint">{t('{name} seni yuttu. Yalnız ona saldırabilir, kendine büyü yapabilirsin; yeterince hasar alırsa seni çıkarabilir.', { name: host.name })}</p>}
      {!options.canAct && <p className="hint">{t('Bu karakter şu an hamle yapamıyor.')}</p>}

      {armed && (
        <div ref={panel} className="turn-target" role="group" aria-label={t('Hedef seçimi')}>
          {armed.kind === 'help' && (
            <>
              <span className="entry-who">{tx('{option}: kime?', { option: <span lang="en">Help</span> })}</span>
              {!wrap && (
                <div className="turn-buttons">
                  {armed.option.targets.map(({ id, how }) => (
                    <button key={id} type="button" className="ghost small" disabled={disabled} onClick={() => run({ type: 'help', actorId, targetId: id })}>
                      {nameOf(id)}
                      <small>{HELP_NOTES[how]}</small>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
          {armed.kind === 'item' && (
            <>
              <span className="entry-who">{tx('{option}: kime?', { option: <span lang="en">{armed.option.name}</span> })}</span>
              {!wrap && <div className="turn-buttons">
                {armed.option.targets?.map((id) => (
                  <button key={id} type="button" className="ghost small" disabled={disabled} onClick={() => applyItem(armed.option, id)}>
                    {id === actorId ? t('{name} (kendin)', { name: nameOf(id) }) : nameOf(id)}
                  </button>
                ))}
              </div>}
            </>
          )}
          {armed.kind === 'power' && (
            <>
              <span className="entry-who">{area || leap ? <span lang="en">{armed.option.name}</span> : tx('{option}: kime?', { option: <span lang="en">{armed.option.name}</span> })}</span>
              {priceOfUse(armed.option) && <span className="hint">{priceOfUse(armed.option)}</span>}
              {!wrap && !area && !leap && (
                <PickList ids={armed.option.targets ?? []} picked={armed.picked} nameOf={nameOf} limit={armed.option.maxTargets ?? null} repeat={false} onChange={(picked) => setArmed({ ...armed, picked })} />
              )}
              {(area || leap || !wrap || armed.option.maxTargets !== 1) && (
                <div className="turn-buttons">
                  <button type="button" className="small" disabled={disabled || (area || leap ? !placed : armed.picked.length === 0)} onClick={() => invokePower(armed.option, armed.picked)}>
                    {t('Kullan')}
                  </button>
                </div>
              )}
            </>
          )}
          {armed.kind === 'multi' && (
            <>
              <span className="entry-who">{tx('{option}: kime?', { option: <span lang="en">{armed.option.name}</span> })}</span>
              <span className="hint">
                {armed.picked.length === 0
                  ? t('{count} saldırının hedeflerini sırayla seç. Bir hedefe birden çok saldırı verebilirsin.', { count: armed.option.count })
                  : armed.picked.map((id, index) => `${index + 1}. ${nameOf(id)}`).join(' · ')}
              </span>
              {!wrap && <PickList ids={armed.option.targets} picked={armed.picked} nameOf={nameOf} limit={armed.option.count} repeat onChange={(picked) => setArmed({ ...armed, picked })} />}
              {armed.picked.length > 0 && armed.picked.length < armed.option.count && <span className="hint">{t('Seçmediğin saldırılar son hedefe gider.')}</span>}
              <div className="turn-buttons">
                <button type="button" className="small" disabled={disabled || armed.picked.length === 0} onClick={() => attackAll(armed.picked)}>
                  {t('Saldır')}
                </button>
                {armed.picked.length > 0 && (
                  <button type="button" className="ghost small" onClick={() => setArmed({ ...armed, picked: [] })}>
                    {t('Temizle')}
                  </button>
                )}
              </div>
            </>
          )}
          {armed.kind === 'attack' && (
            <>
              <span className="entry-who">{tx('{option}: kime?', { option: <span lang="en">{armed.option.name}</span> })}</span>
              {marked !== null && <span className="turn-sure" role="status">{t('Saldırmak için aynı hedefe bir daha dokun: {name}.', { name: nameOf(marked) })}</span>}
              {armed.option.twoHandedDamage && (
                <label className="check-line">
                  <input
                    type="checkbox"
                    checked={armed.twoHanded}
                    onChange={(event) => setArmed({ ...armed, twoHanded: event.target.checked })}
                  />
                  {t('İki elle ({twoHandedDamage})', { twoHandedDamage: armed.option.twoHandedDamage })}
                </label>
              )}
              {canSpare(armed) && (
                <label className="check-line">
                  <input type="checkbox" checked={armed.nonlethal} onChange={(event) => setArmed({ ...armed, nonlethal: event.target.checked })} />
                  {t('Öldürme, bayılt')}
                </label>
              )}
              {armed.option.unarmedModes && armed.option.unarmedModes.length > 1 && (
                <ChoiceRow
                  choices={armed.option.unarmedModes}
                  value={armed.unarmed}
                  onPick={(mode) => setArmed({ ...armed, unarmed: mode as UnarmedMode })}
                />
              )}
              {armed.option.masteries && armed.option.masteries.length > 0 && (
                <div className="turn-buttons" lang="en">
                  <span className="hint">Mastery:</span>
                  <button
                    type="button"
                    className={`ghost small${armed.mastery === null ? ' armed' : ''}`}
                    aria-pressed={armed.mastery === null}
                    onClick={() => setArmed({ ...armed, mastery: null })}
                  >
                    <span lang={currentLanguage()}>{t('Silahınki')}</span>
                  </button>
                  {armed.option.masteries.map((mastery) => (
                    <button
                      key={mastery}
                      type="button"
                      className={`ghost small${armed.mastery === mastery ? ' armed' : ''}`}
                      aria-pressed={armed.mastery === mastery}
                      onClick={() => setArmed({ ...armed, mastery })}
                    >
                      {termName(mastery)}
                    </button>
                  ))}
                </div>
              )}
              {options.cunning && armed.option.sneaky && options.cunning.effects.length > 0 && (
                <div className="turn-buttons" lang="en">
                  <span className="hint">{options.cunning.dice ? `Cunning Strike (${options.cunning.dice}d6):` : 'Cunning Strike:'}</span>
                  {options.cunning.effects.map((effect) => {
                    const picked = armed.cunning.includes(effect);
                    const { limit = 0, dice, costs = {} } = options.cunning!;
                    const spent = [...armed.cunning, effect].reduce((sum, one) => sum + (costs[one] ?? 0), 0);
                    return (
                      <button
                        key={effect}
                        type="button"
                        className={`ghost small${picked ? ' armed' : ''}`}
                        aria-pressed={picked}
                        disabled={!picked && (armed.cunning.length >= limit || (dice !== undefined && spent > dice))}
                        onClick={() =>
                          setArmed({
                            ...armed,
                            cunning: picked ? armed.cunning.filter((other) => other !== effect) : [...armed.cunning, effect],
                          })
                        }
                      >
                        {termName(effect)}
                        {costs[effect] ? ` −${costs[effect]}d6` : ''}
                      </button>
                    );
                  })}
                </div>
              )}
              {armed.cunning.map((effect) => STRIKE_HINTS[effect] && <span key={effect} className="hint">{STRIKE_HINTS[effect]}</span>)}
              {(armed.option.reckless || extrasOf(armed.option, armed.unarmed).length > 0) && (
                <div className="turn-buttons" lang="en">
                  {armed.option.reckless && (
                    <label className="check-line">
                      <input
                        type="checkbox"
                        checked={armed.reckless || armed.brutal !== null}
                        disabled={armed.brutal !== null}
                        onChange={(event) => setArmed({ ...armed, reckless: event.target.checked })}
                      />
                      Reckless Attack
                    </label>
                  )}
                  {extrasOf(armed.option, armed.unarmed).map(({ key, label }) => (
                    <label key={key} className="check-line">
                      <input
                        type="checkbox"
                        checked={armed.extras.includes(key)}
                        onChange={(event) =>
                          setArmed({ ...armed, extras: event.target.checked ? [...armed.extras, key] : armed.extras.filter((other) => other !== key) })
                        }
                      />
                      {label}
                      {extraPrice(key, member, armed.extras)}
                    </label>
                  ))}
                </div>
              )}
              {extrasOf(armed.option, armed.unarmed).map(({ key, hint }) => hint && armed.extras.includes(key) && <span key={key} className="hint">{hint}</span>)}
              {armed.option.brutal && armed.option.brutal.length > 0 && (
                <OptionalRow
                  label="Brutal Strike:"
                  choices={armed.option.brutal}
                  value={armed.brutal}
                  onPick={(brutal) => setArmed({ ...armed, brutal: brutal as Brutal | null, brutalAlso: brutal === null || brutal === armed.brutalAlso ? null : armed.brutalAlso })}
                />
              )}
              {armed.brutal && STRIKE_HINTS[armed.brutal] && <span className="hint">{STRIKE_HINTS[armed.brutal]}</span>}
              {armed.option.brutalTwo && armed.option.brutal && armed.brutal && (
                <OptionalRow
                  label={t('İkinci etki:')}
                  choices={armed.option.brutal.filter((effect) => effect !== armed.brutal)}
                  value={armed.brutalAlso}
                  onPick={(effect) => setArmed({ ...armed, brutalAlso: effect as Brutal | null })}
                />
              )}
              {armed.brutalAlso && STRIKE_HINTS[armed.brutalAlso] && <span className="hint">{STRIKE_HINTS[armed.brutalAlso]}</span>}
              {armed.option.techniques && armed.option.techniques.length > 0 && (armed.extras.includes('flurry') || !armed.option.flurry) && (
                <OptionalRow
                  label="Open Hand Technique:"
                  choices={armed.option.techniques}
                  value={armed.technique}
                  onPick={(technique) => setArmed({ ...armed, technique: technique as Technique | null })}
                />
              )}
              {armed.option.dreadful && armed.option.dreadful.length > 0 && (
                <OptionalRow
                  label="Dreadful Strike:"
                  choices={armed.option.dreadful}
                  value={armed.dreadful}
                  onPick={(dreadful) => setArmed({ ...armed, dreadful: dreadful as Dreadful | null })}
                />
              )}
              {armed.option.maneuvers && armed.option.maneuvers.length > 0 && (
                <OptionalRow
                  label={t('Manevra:')}
                  // A sweep needs a second enemy near the first; without one it is not offered.
                  choices={armed.option.maneuvers.filter((maneuver) => maneuver !== 'sweeping-attack' || armed.option.sweepTargets)}
                  value={armed.maneuver}
                  onPick={(maneuver) => setArmed({ ...armed, maneuver: maneuver as Maneuver | null, maneuverTarget: null })}
                />
              )}
              {armed.maneuver && SECOND_TARGET[armed.maneuver] && (
                <OptionalRow
                  label={SECOND_TARGET[armed.maneuver] ?? ''}
                  choices={secondTargets(armed.maneuver, armed.option)}
                  nameOf={nameOf}
                  // The sweep cannot do without its second enemy; the ally is the player's to leave out.
                  required={armed.maneuver === 'sweeping-attack'}
                  value={armed.maneuverTarget}
                  onPick={(maneuverTarget) => setArmed({ ...armed, maneuverTarget })}
                />
              )}
              {armed.option.elemental && (
                <OptionalRow
                  label="Elemental Attunement:"
                  choices={armed.option.elemental}
                  value={armed.elemental}
                  onPick={(elemental) => setArmed({ ...armed, elemental: elemental as ElementalMove | null })}
                />
              )}
              {armed.option.bash && armed.option.bash.length > 0 && (
                <OptionalRow
                  label="Shield Bash:"
                  choices={armed.option.bash}
                  value={armed.bash}
                  onPick={(bash) => setArmed({ ...armed, bash: bash as Bash | null })}
                />
              )}
              {armed.option.psionic && (
                <OptionalRow
                  label="Psionic Strike:"
                  choices={armed.option.psionic}
                  value={armed.psionic}
                  onPick={(psionic) => setArmed({ ...armed, psionic: psionic as typeof armed.psionic })}
                />
              )}
              {armed.psionic && <span className="hint">{PSIONIC_HINTS[armed.psionic]}</span>}
              {armed.option.roots && armed.option.roots.length > 0 && (
                <OptionalRow
                  label="Battering Roots:"
                  choices={armed.option.roots}
                  value={armed.roots}
                  onPick={(roots) => setArmed({ ...armed, roots: roots as typeof armed.roots })}
                />
              )}
              {armed.roots && <span className="hint">{ROOT_HINTS[armed.roots]}</span>}
              {armed.option.charges && (
                <OptionalRow
                  label={t('İsabet ederse:')}
                  choices={Array.from({ length: armed.option.charges.most / armed.option.charges.each }, (_, index) => String((index + 1) * (armed.option.charges?.each ?? 1)))}
                  nameOf={(count) => {
                    const more = chargeDamage(armed.option, Number(count));
                    return [t('{count} yük', { count: Number(count) }), more && `+${more.dice}${more.type ? ` ${termName(more.type)}` : ''}`].filter(Boolean).join(' · ');
                  }}
                  value={armed.charges > 0 ? String(armed.charges) : null}
                  onPick={(count) => setArmed({ ...armed, charges: Number(count ?? 0) })}
                />
              )}
              {carriers.length > 1 && (
                <OptionalRow
                  label={t('Silah:')}
                  required
                  choices={carriers.map((_, index) => String(index))}
                  nameOf={(index) => [carriers[Number(index)]!.name, ...kindsOf(carriers[Number(index)]!).map(({ label }) => label)].filter(Boolean).join(' · ')}
                  value={String(carriers.indexOf(armed.option))}
                  onPick={(index) => {
                    const other = carriers[Number(index)];
                    const spell = other && armed.onHit && riderOn(other, armed.onHit.option.spell);
                    if (spell) armAttack(other, { option: spell, slotLevel: armed.onHit!.slotLevel });
                  }}
                />
              )}
              {armed.option.onHit && armed.option.onHit.length > 0 && (
                <div className="turn-buttons" lang="en">
                  <span className="hint" lang={currentLanguage()}>
                    {t('İsabet ederse (Bonus Aksiyon):')}
                  </span>
                  <button
                    type="button"
                    className={`ghost small${armed.onHit === null ? ' armed' : ''}`}
                    aria-pressed={armed.onHit === null}
                    onClick={() => setArmed({ ...armed, onHit: null })}
                  >
                    <span lang={currentLanguage()}>{t('Yok')}</span>
                  </button>
                  {/* Whoever came for one spell is only asked how to pay for it. */}
                  {armed.option.onHit.filter(({ spell }) => asked === null || spell === asked).flatMap((spell) => [
                    ...(spell.free
                      ? [
                          <button
                            key={`${spell.spell}:free`}
                            type="button"
                            className={`ghost small${armed.onHit?.option.spell === spell.spell && armed.onHit.slotLevel === null ? ' armed' : ''}`}
                            aria-pressed={armed.onHit?.option.spell === spell.spell && armed.onHit.slotLevel === null}
                            onClick={() => setArmed({ ...armed, onHit: { option: spell, slotLevel: null } })}
                          >
                            {spell.name}
                            <small lang={currentLanguage()}>{t('Büyü Hanesi harcamadan')}</small>
                          </button>,
                        ]
                      : []),
                    ...spell.slotLevels.map((level) => (
                      <button
                        key={`${spell.spell}:${level}`}
                        type="button"
                        className={`ghost small${armed.onHit?.option.spell === spell.spell && armed.onHit.slotLevel === level ? ' armed' : ''}`}
                        aria-pressed={armed.onHit?.option.spell === spell.spell && armed.onHit.slotLevel === level}
                        onClick={() => setArmed({ ...armed, onHit: { option: spell, slotLevel: level } })}
                      >
                        {spell.name}
                        <small>
                          {spellLevelName(level)} {starsOf(level, false)}
                        </small>
                      </button>
                    )),
                  ])}
                  {armed.onHit && <span className="hint" lang={currentLanguage()}>{t('Iskalarsan büyü harcanmaz.')}</span>}
                </div>
              )}
              {!wrap && <div className="turn-buttons">
                {attackTargets(armed).map((target) => (
                  <button
                    key={target.id}
                    type="button"
                    className="small"
                    disabled={disabled}
                    onClick={() => attack(armed, target)}
                  >
                    {nameOf(target.id)}
                    {target.longRange && <small>{t('Uzun menzil')} · {t('Dezavantaj')}</small>}
                  </button>
                ))}
              </div>}
            </>
          )}

          {armed.kind === 'spell' && (
            <SpellChoice
              state={armed}
              sorcery={options.metamagic ?? null}
              surges={options.surges ?? []}
              starsOf={starsOf}
              nameOf={nameOf}
              onMap={wrap !== undefined}
              area={leap ? { choose: null, placed: placed || calls !== null } : area && { choose: area.choose ?? null, placed }}
              disabled={disabled}
              onChange={setArmed}
              onCast={(targets) => cast(armed, targets)}
              {...(options.storing ? { storing: options.storing } : {})}
              actorId={actorId}
              onStore={(into) => run({ type: 'cast', actorId, spell: armed.option.spell, ...into })}
            />
          )}

          {armed.kind === 'feature' && (
            <>
              <span className="entry-who" lang="en">
                {termName(featureKey(armed.option))}
                {placeOf(armed.option) && ` · ${placeOf(armed.option)}`}
              </span>
              {armed.option.choices && armed.option.choices.length > 1 && (
                <ChoiceRow
                  choices={armed.option.choices}
                  feature={armed.option.feature}
                  value={armed.choice}
                  many={MANY_CHOICES.has(armed.option.feature) ? armed.option.uses : undefined}
                  onPick={(choice) => setArmed({ ...armed, choice, picked: targetsOf({ ...armed, choice }) ? armed.picked : [] })}
                />
              )}
              {chosen(armed.choice).map((choice) => CHOICE_HINTS[choice] && <span key={choice} className="hint">{CHOICE_HINTS[choice]}</span>)}
              {FEATURE_HINTS[armed.option.feature] && <span className="hint">{FEATURE_HINTS[armed.option.feature]}</span>}
              {armed.option.feature === 'invoke-duplicity' && armed.choice === 'swap' && (
                <span className="hint">{t('Oraya ışınlanırsın; illüzyon senin yerinde kalır.')}</span>
              )}
              {targetsOf(armed) && !runs(armed.option) && !givesAway(armed.option) && TARGET_HINTS[armed.option.feature] && (
                <span className="hint">{TARGET_HINTS[armed.option.feature]}</span>
              )}
              {armed.option.feature === 'beasts-strike' && armed.option.maxTargets === 2 && (
                <span className="hint">{t('İki vuruş yapar. Tek hedef seçersen ikisi de ona gider.')}</span>
              )}
              {!wrap && armed.option.feature !== 'beast-walk' && targetsOf(armed) && (
                <PickList
                  ids={targetsOf(armed) ?? []}
                  picked={armed.picked}
                  nameOf={nameOf}
                  limit={armed.option.maxTargets ?? null}
                  repeat={false}
                  onChange={(picked) => setArmed({ ...armed, picked })}
                />
              )}
              {armed.option.feature === 'lay-on-hands' && armed.choice === 'heal' && (
                <label className="check-line">
                  {t('Kaç Sağlık Puanı:')}
                  <input
                    type="number"
                    className="amount"
                    min={1}
                    max={armed.option.uses}
                    value={armed.amount}
                    placeholder={t('eksiği kadar')}
                    onChange={(event) => setArmed({ ...armed, amount: event.target.value })}
                  />
                  <span className="hint">{t('Havuzda {uses} Sağlık Puanı var.', { uses: armed.option.uses ?? 0 })}</span>
                </label>
              )}
              <div className="turn-buttons">
                <button
                  type="button"
                  className="small"
                  disabled={
                    disabled ||
                    ((area !== null || leap !== null) && !placed) ||
                    (MANY_CHOICES.has(armed.option.feature) && !armed.choice) ||
                    (area === null && armed.option.maxTargets !== undefined && targetsOf(armed) !== undefined && !optionalTarget(armed.option) && armed.picked.length === 0) ||
                    // The blow that stuns needs somebody to land on.
                    (armed.choice === 'focus-stun' && armed.picked.length === 0)
                  }
                  onClick={() => invokeFeature(armed, armed.picked)}
                >
                  {t('Kullan')}
                </button>
              </div>
            </>
          )}

          {wrap && controls.range && (
            <span>
              {t('Menzil:')} <b>{controls.range.near}{controls.range.far && controls.range.far > controls.range.near && ` / ${controls.range.far}`} ft</b>
            </span>
          )}
          {rolls && <RollLines rolls={rolls} />}
          {area && (
            <span className="area-note" role="status">
              <b>{SHAPE_NAMES[area.shape.kind](area.shape)}</b>
              {lying?.outside ? (
                <span className="hint">{t('Burası menzilin dışında ya da görünmüyor.')}</span>
              ) : !shown || (askedOf(area.shape).length === 2 && !isPlaced(area.shape, shown)) ? (
                <span className="hint">{askedOf(area.shape).length === 2 ? t('Duvarın başlayacağı kareyi, sonra uzanacağı yönü haritadan seç.') : askedOf(area.shape)[0] === 'toward' ? t('Yönünü haritadan seç.') : t('Yerini haritadan seç.')}</span>
              ) : (
                <>
                  {(caught.length === 0 || caught.length > friends.length) && (
                    <span>
                      {caught.length > 0
                        ? tx('İçinde: {names}', { names: <b>{caught.filter((one) => !friends.includes(one)).map(({ name }) => name).join(', ')}</b> })
                        : t('İçinde kimse yok.')}
                    </span>
                  )}
                  {shielded.size > 0 && (
                    <span>{tx('{feature} korur: {names}', { feature: <span lang="en">Sculpt Spells</span>, names: <b>{friends.filter(({ id }) => shielded.has(id)).map(({ name }) => name).join(', ')}</b> })}</span>
                  )}
                  {endangered.length > 0 && <span className="area-danger">⚠ {tx('Dostların da içinde: {names}', { names: <b>{endangered.map(({ name }) => name).join(', ')}</b> })}</span>}
                  {area.choose !== undefined && placed && <span className="hint">{t('En çok {limit} hedef işaretle ({picked}/{limit}).', { limit: area.choose, picked: 'picked' in armed ? armed.picked.length : 0 })}</span>}
                </>
              )}
              {placed && area.choose !== undefined && askedOf(area.shape).length > 0 && (
                <button type="button" className="ghost small" onClick={() => setSpot(null)}>
                  {t('Yerini değiştir')}
                </button>
              )}
            </span>
          )}
          {leap && (
            <span className="hint">
              {lifting && !mover
                ? t('Taşıyacağın dostunu haritadan seç.')
                : leapSquares.length === 0
                ? t('Uygun bir kare yok.')
                : calls
                  ? landing ? t('Başka bir kareye basarak yerini değiştirebilirsin.') : calls.from ? t('İstersen geçeceği kareyi haritadan seç; seçmezsen sana en yakın kareye geçer.') : t('İstersen geleceği kareyi haritadan seç; seçmezsen yanına gelir.')
                  : lifting
                    ? landing ? t('Aynı kareye bir daha tıklarsan dostun oraya konur.') : t('Dostunun konacağı kareyi haritadan seç.')
                  : ghostly
                    ? landing ? t('Aynı kareye bir daha tıklarsan illüzyon orada belirir.') : t('İllüzyonun duracağı kareyi haritadan seç.')
                    : cubed
                      ? landing ? t('Aynı kareye bir daha tıklarsan koruluk orada kurulur. İçindeki dostların Yarım Siper alır.') : t('Koruluğun orta karesini haritadan seç.')
                    : landing ? armed.kind === 'spell' ? t('Başka bir kareye basarak yerini değiştirebilirsin.') : t('Aynı kareye bir daha tıklarsan ışınlanırsın.') : t('Işınlanacağın kareyi haritadan seç.')}
            </span>
          )}
          {wrap && guests && aims.length > 0 && 'picked' in armed && (
            <span className="hint">{armed.picked.length > 0 ? t('Seninle gelen: {names}', { names: tally(armed.picked, nameOf) }) : t('Yanında götüreceğin dostunu haritadan seç.')}</span>
          )}
          {wrap && aiming && (
            <span className="hint">
              {aims.length > 0 ? t('Hedefi haritadan ya da hamle sırasından seç.') : tooBig ? t('Menzildeki hedef bunun için fazla iri: en çok bir boy büyüğünü tutar ya da itersin.') : t('Menzilde hedef yok.')}
              {'picked' in armed && armed.picked.length > 0 && ` ${t('Seçilen: {names}', { names: tally(armed.picked, nameOf) })}`}
            </span>
          )}
          <button type="button" className="ghost small turn-cancel" onClick={letGo}>
            {t('Vazgeç')}
          </button>
        </div>
      )}

      {!armed && ready && (
        <div ref={panel} className="turn-target" role="group" aria-label={ready.info.name}>
          <span className="turn-name entry-who">
            {ready.picture}
            {ready.info.name}
          </span>
          {ready.info.kind && <span className="hint">{ready.info.kind}</span>}
          {ready.hold && options.ready ? (
            <HoldBack options={options.ready} actorId={actorId} disabled={disabled} choiceName={choiceName} onSend={run} />
          ) : (
            <button type="button" className="small turn-confirm" disabled={disabled} onClick={ready.go}>
              {t('Kullan')}
            </button>
          )}
          <button type="button" className="ghost small turn-cancel" onClick={letGo}>
            {t('Vazgeç')}
          </button>
          <p className="turn-words">
            <MoveWords of={ready.info.text} />
          </p>
        </div>
      )}

      <MoveBar key={`${combat.round}:${actorId}`} tabs={tabs} tab={tab} onTab={setTab} groups={groups} moves={moves} spent={spentWhy} held={chosenKey} disabled={disabled} about={tip.about} onPick={choose} />
      {granted.length > 0 && (
        <SpellPicker
          icon={featureIcon('divine-intervention')}
          title="Divine Intervention"
          hint={granted.some(({ wish }) => wish) ? t('Büyü Hanesi harcamaz. “2d4 Uzun Dinlenme” yazan büyülerden sonra tanrın o kadar Uzun Dinlenme boyunca yanıt vermez.') : t('Büyü Hanesi harcamaz.')}
          spells={granted}
          button={spellTile}
        />
      )}
      {wished.length > 0 && <SpellPicker icon={spellIcon('wish')} title={t('Wish ile büyü kopyala')} hint={t('9. seviye Büyü Hanesi harcar; büyü kendi seviyesinde işler.')} spells={wished} button={spellTile} />}
      {tip.note}
    </div>
  );
  return wrap
    ? wrap(
        controls,
        <section className="combat" aria-label={t('Savaş')}>
          {turn}
        </section>,
      )
    : turn;
}

function ChoiceLabel({ choice, feature }: { choice: string; feature: string | undefined }) {
  const icon = choiceIcon(choice);
  if (!icon) return choiceName(choice, feature);
  return (
    <span className="turn-name">
      <Icon name={icon} />
      {choiceName(choice, feature)}
    </span>
  );
}

/** One choice of a few. With `many`, up to so many at once, joined with commas. */
function ChoiceRow(props: { choices: readonly string[]; feature?: string; value: string | null; many?: number | undefined; onPick: (choice: string) => void }) {
  const { choices, feature, value, many, onPick } = props;
  const picked = many === undefined ? [value] : chosen(value);
  const press = (choice: string) => onPick(many === undefined ? choice : choices.filter((one) => (one === choice) !== picked.includes(one)).join(','));
  return (
    <div className="turn-buttons" lang="en">
      {choices.map((choice) => (
        <button
          key={choice}
          type="button"
          className={`ghost small${picked.includes(choice) ? ' armed' : ''}`}
          aria-pressed={picked.includes(choice)}
          disabled={many !== undefined && !picked.includes(choice) && picked.length >= many}
          onClick={() => press(choice)}
        >
          <ChoiceLabel choice={choice} feature={feature} />
        </button>
      ))}
    </div>
  );
}

/** A row where picking nothing is a choice of its own. */
function OptionalRow(props: {
  label: string;
  choices: readonly string[];
  /** Names the choices when they are creatures and not rules terms. */
  nameOf?: (id: string) => string;
  /** One must be picked, so "none" is not offered. */
  required?: boolean;
  value: string | null;
  onPick: (choice: string | null) => void;
}) {
  const { label, choices, nameOf = choiceName, required, value, onPick } = props;
  return (
    <div className="turn-buttons" lang="en">
      <span className="hint">{label}</span>
      {!required && (
        <button type="button" className={`ghost small${value === null ? ' armed' : ''}`} aria-pressed={value === null} onClick={() => onPick(null)}>
          <span lang={currentLanguage()}>{t('Yok')}</span>
        </button>
      )}
      {choices.map((choice) => (
        <button
          key={choice}
          type="button"
          className={`ghost small${value === choice ? ' armed' : ''}`}
          aria-pressed={value === choice}
          onClick={() => onPick(choice)}
        >
          {nameOf(choice)}
        </button>
      ))}
    </div>
  );
}

/** Lets the player mark targets: a toggle each, or a counter when one creature can be named several times. */
function PickList(props: {
  ids: readonly string[];
  picked: string[];
  nameOf: (id: string) => string;
  limit: number | null;
  repeat: boolean;
  onChange: (picked: string[]) => void;
}) {
  const { ids, picked, nameOf, limit, repeat, onChange } = props;
  const full = limit !== null && limit > 1 && picked.length >= limit;
  return (
    <div className="turn-buttons">
      {ids.map((id) => {
        const count = picked.filter((entry) => entry === id).length;
        // With one target, another pick replaces it.
        const add = () => onChange(limit === 1 ? [id] : [...picked, id]);
        const removeOne = () => {
          const index = picked.lastIndexOf(id);
          onChange(picked.filter((_, position) => position !== index));
        };
        if (repeat) {
          return (
            <span key={id} className="counter">
              <button type="button" className="ghost small" disabled={count === 0} onClick={removeOne} aria-label={t('{id}: azalt', { id: nameOf(id) })}>
                −
              </button>
              <span>
                {nameOf(id)} × {count}
              </span>
              <button type="button" className="ghost small" disabled={full} onClick={add} aria-label={t('{id}: artır', { id: nameOf(id) })}>
                +
              </button>
            </span>
          );
        }
        return (
          <button
            key={id}
            type="button"
            className={`ghost small${count > 0 ? ' armed' : ''}`}
            aria-pressed={count > 0}
            disabled={count === 0 && full}
            onClick={count > 0 ? removeOne : add}
          >
            {nameOf(id)}
          </button>
        );
      })}
    </div>
  );
}

/** Tamed Surge: a row of the Wild Magic Surge table to go with the spell. */
function SurgeRow({ surges, value, onPick }: { surges: readonly Surge[]; value: Surge | null; onPick: (surge: Surge | null) => void }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let gone = false;
    setText(null);
    if (value) void surgeText(value).then((found) => !gone && setText(found));
    return () => {
      gone = true;
    };
  }, [value]);
  return (
    <>
      <label className="check-line">
        <span lang="en">Tamed Surge</span>
        <select value={value ?? ''} onChange={(event) => onPick(surges.find((surge) => surge === event.target.value) ?? null)}>
          <option value="">{t('Kullanma')}</option>
          {surges.map((surge) => (
            <option key={surge} value={surge}>
              {SURGE_NAMES[surge] ?? termName(surge)}
              {PLAYED.has(surge) ? '' : t(' (GM anlatır)')}
            </option>
          ))}
        </select>
      </label>
      <span className="hint">{text ?? t('Büyüye Wild Magic Surge tablosundan seçtiğin etkiyi eklersin. Uzun Dinlenmeye kadar bir kez.')}</span>
    </>
  );
}

/** Metamagic for the spell being cast, as far as the points and the server's limit go. */
function MetamagicRow(props: {
  state: Extract<Armed, { kind: 'spell' }>;
  offered: readonly Metamagic[];
  sorcery: SorceryOptions;
  onChange: (change: Pick<Extract<Armed, { kind: 'spell' }>, 'metamagic' | 'transmute'>) => void;
}) {
  const { state, offered, sorcery, onChange } = props;
  const spent = metamagicCost(state.metamagic, sorcery) + pointsOf(state);
  const counted = state.metamagic.filter((id) => !JOINING_METAMAGIC.includes(id)).length;
  return (
    <>
      <div className="turn-buttons" lang="en">
        <span className="hint">
          {t('Metamagic ({points} Sorcery Point kalır):', { points: sorcery.points - spent })}
        </span>
        {offered.map((id) => {
          const picked = state.metamagic.includes(id);
          const blocked = metamagicCost([...state.metamagic, id], sorcery) + pointsOf(state) > sorcery.points || (!JOINING_METAMAGIC.includes(id) && counted >= sorcery.limit);
          return (
            <button
              key={id}
              type="button"
              className={`ghost small${picked ? ' armed' : ''}`}
              aria-pressed={picked}
              disabled={picked ? state.option.quickenedOnly === true && id === 'quickened-spell' : blocked}
              onClick={() =>
                onChange({
                  metamagic: picked ? state.metamagic.filter((other) => other !== id) : [...state.metamagic, id],
                  transmute: id === 'transmuted-spell' ? null : state.transmute,
                })
              }
            >
              {termName(id)}
              <small>{sorcery.costs[id] ?? 0}</small>
            </button>
          );
        })}
      </div>
      {sorcery.free && <span className="hint">{t('Arcane Apotheosis: bu tur bir Metamagic bedelsiz.')}</span>}
      {state.metamagic.includes('transmuted-spell') && (
        <div className="turn-buttons">
          <span className="hint">{t('Yeni hasar türü:')}</span>
          <ChoiceRow
            choices={sorcery.transmute}
            value={state.transmute}
            onPick={(type) => onChange({ metamagic: state.metamagic, transmute: type as SorceryOptions['transmute'][number] })}
          />
        </div>
      )}
    </>
  );
}

/** Whom a spell can be aimed at; Distant Spell reaches further. */
const spellTargets = ({ option, metamagic }: Extract<Armed, { kind: 'spell' }>): readonly string[] =>
  (metamagic.includes('distant-spell') && option.distantTargets) || option.targets;

function SpellChoice(props: {
  state: Extract<Armed, { kind: 'spell' }>;
  /** Sorcery Points and what they can do; null for everyone but Sorcerers. */
  sorcery: SorceryOptions | null;
  /** The rows of the Wild Magic Surge table that Tamed Surge can call now. */
  surges: readonly Surge[];
  starsOf: (level: number, spend: boolean) => ReactNode;
  nameOf: (id: string) => string;
  /** Targets are chosen on the map and not here. */
  onMap: boolean;
  /** For a spell that fills an area of the map: how many of those inside may be chosen, and whether it lies somewhere yet. */
  area: { choose: number | null; placed: boolean } | null;
  disabled: boolean;
  onChange: (state: Armed) => void;
  onCast: (targets: string[]) => void;
  /** Items in reach that can keep a spell for later. */
  storing?: readonly StoreOption[];
  actorId: string;
  onStore: ComponentProps<typeof StoreButtons>['onStore'];
}) {
  const { state, sorcery, surges, starsOf, nameOf, onMap, area, disabled, onChange, onCast, storing, actorId, onStore } = props;
  const { option } = state;
  // A spell that waits in an item is cast plainly, with a slot of the caster's own.
  const stores = option.from || option.divine || option.wish || option.again || option.level === 0 || state.metamagic.length > 0 ? [] : storesFor(storing, option.slotLevels, state.slotLevel);
  const limit = spellTargetLimit(state);
  const single = limit === 1;
  const self = limit === 0;
  const targets = spellTargets(state);
  const lacks = area ? !area.placed || (area.choose !== null && state.picked.length === 0) : !self && (single || option.target?.type === 'creatures') && state.picked.length === 0;
  const ready = !lacks && (!state.metamagic.includes('transmuted-spell') || state.transmute !== null);
  /** With another slot or Metamagic the spell may reach others, or fewer. */
  const change = (next: typeof state) => {
    const most = spellTargetLimit(next);
    const reached = spellTargets(next);
    onChange(area ? next : { ...next, picked: next.picked.filter((id) => reached.includes(id)).slice(0, most ?? undefined) });
  };

  return (
    <>
      <span className="entry-who" lang="en">
        {option.name}
        {option.from && ` · ${option.from.name}`}
        {option.divine ? ' · Divine Intervention' : option.wish && ' · Wish'}
      </span>
      {option.narrative && <p className="hint">{t('Bu büyünün sonucuna GM karar verir.')}</p>}
      {option.level > 0 && (option.slotLevels.length > 0 || option.free || option.points) && (
        <div className="turn-buttons" lang="en">
          {option.free && (
            <button
              type="button"
              className={`ghost small${state.slotLevel === null && !state.points ? ' armed' : ''}`}
              aria-pressed={state.slotLevel === null && !state.points}
              onClick={() => change({ ...state, slotLevel: null, points: false })}
            >
              {option.from ? castPrice(option, null) : option.freePool ? t('1 {pool} harcar', { pool: option.freePool === 'focus' ? 'Focus Point' : 'Channel Divinity' }) : t('Büyü Hanesi harcamadan')}
            </button>
          )}
          {option.points && (
            <button
              type="button"
              className={`ghost small${state.points ? ' armed' : ''}`}
              aria-pressed={state.points}
              disabled={!state.points && sorcery !== null && metamagicCost(state.metamagic, sorcery) + option.points > sorcery.points}
              onClick={() => change({ ...state, slotLevel: null, points: true })}
            >
              {option.points} Sorcery Point
            </button>
          )}
          {option.slotLevels.map((level) => (
            <button
              key={level}
              type="button"
              className={`ghost small${state.slotLevel === level ? ' armed' : ''}`}
              aria-pressed={state.slotLevel === level}
              onClick={() => change({ ...state, slotLevel: level, points: false })}
            >
              {option.from ? [levelName(option, level), t('{count} yük', { count: chargesFor(option.from, level) })].filter(Boolean).join(' · ') : <>{spellLevelName(level)} {starsOf(level, state.slotLevel === level)}</>}
            </button>
          ))}
        </div>
      )}
      {option.choices && (
        <>
          {SPELL_CHOICE_HINTS[option.spell] && <span className="hint">{SPELL_CHOICE_HINTS[option.spell]}</span>}
          {FORM_SPELLS.has(option.spell) ? (
            <label className="check-line">
              Form
              <select value={state.choice ?? ''} onChange={(event) => onChange({ ...state, choice: event.target.value || null })}>
                <option value="">{t('Hedefe göre en uygunu')}</option>
                {option.choices.map((choice) => (
                  <option key={choice} value={choice} lang="en">
                    {choiceName(choice)}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <ChoiceRow choices={option.choices} value={state.choice} onPick={(choice) => onChange({ ...state, choice })} />
          )}
        </>
      )}
      {option.metamagic && sorcery && (
        <MetamagicRow
          state={state}
          offered={option.metamagic}
          sorcery={sorcery}
          onChange={(chosen) => change({ ...state, ...chosen })}
        />
      )}
      {option.surge && state.slotLevel !== null && surges.length > 0 && <SurgeRow surges={surges} value={state.surge} onPick={(surge) => onChange({ ...state, surge })} />}
      {canOverchannel(state) && (
        <>
          <label className="check-line" lang="en">
            <input type="checkbox" checked={state.overchannel} onChange={(event) => onChange({ ...state, overchannel: event.target.checked })} />
            Overchannel
          </label>
          {state.overchannel && (
            <span className="hint">
              {option.overchannel?.backlash
                ? t('Hasar zarları en yüksek yüzlerini gösterir. Sen de Büyü Hanesi seviyesi başına {backlash} Çürüme hasarı alırsın.', { backlash: option.overchannel.backlash })
                : t('Hasar zarları en yüksek yüzlerini gösterir. Bu Uzun Dinlenmeye kadar ilk kullanımın, sana zarar vermez.')}
            </span>
          )}
        </>
      )}
      {!area && !self && (
        <>
          {!single && (
            <p className="hint">
              {limit === null ? t('Hedefleri işaretle.') : t('En çok {limit} hedef işaretle ({picked}/{limit}).', { limit, picked: state.picked.length })}
            </p>
          )}
          {WORDS_OF_CREATION.has(option.spell) && limit === 2 && <span className="hint">{t('İkinci hedef ilkinin 10 ft yakınında olmalı; değilse büyü yalnız ilkine işler.')}</span>}
          {!onMap && targets.length === 0 && <span className="hint">{t('Menzilde hedef yok.')}</span>}
          {!onMap && <PickList ids={targets} picked={state.picked} nameOf={nameOf} limit={limit} repeat={canRepeat(option)} onChange={(picked) => onChange({ ...state, picked })} />}
        </>
      )}
      {state.points && <span className="hint">{t('Psionic Sorcery: söz ve el hareketi gerekmez; Counterspell ile bozulamaz.')}</span>}
      {/* Nothing is cast by picking alone: this is always the last step. */}
      <button type="button" className="small turn-confirm" disabled={disabled || !ready} onClick={() => onCast(option.guests ? state.picked : self || (area && area.choose === null) ? [] : state.picked)}>
        {t('Büyüyü onayla')}
      </button>
      <StoreButtons stores={stores} chosen={state.slotLevel} casterId={actorId} nameOf={nameOf} disabled={disabled} onStore={onStore} />
    </>
  );
}
