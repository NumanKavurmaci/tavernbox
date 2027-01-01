import { t } from '../i18n.ts';

/** The rows of the Wild Magic Surge table a Sorcerer can call with Tamed Surge, by the name a player picks one by. */
export const SURGE_NAMES: Readonly<Record<string, string>> = {
  'roll-each-turn': t('Her tur yeni etki'),
  'friendly-creature': t('Dost bir yaratık'),
  'regain-each-turn': t('Her tur 5 Sağlık Puanı'),
  'harder-saves': t('Zorlaşan Kurtarma Atışı'),
  'odd-effect': t('Tuhaf bir hâl'),
  'quick-spells': t('Hızlı büyüler'),
  'astral-trip': t('Astral Düzlem’e gidiş'),
  'maximum-damage': t('En yüksek hasar'),
  'resist-all': t('Bütün hasara Direnç'),
  'potted-plant': t('Saksı bitkisi'),
  'blink-steps': t('Kısa ışınlanmalar'),
  'group-invisibility': t('Topluca Görünmezlik'),
  'spectral-shield': t('Hayalet kalkan'),
  'extra-action': t('Ek Aksiyon'),
  'random-spell': t('Rastgele büyü'),
  'burning-touch': t('Yakan dokunuş'),
  reincarnate: t('Yeniden doğuş'),
  'sudden-fear': t('Ani korku'),
  teleport: t('Işınlanma'),
  'random-poison': t('Rastgele zehir'),
  'blinding-glow': t('Kör eden parıltı'),
  'life-drain': t('Can çekme'),
  'lightning-strike': t('Yıldırım'),
  'piercing-weakness': t('Delmeye karşı zayıflık'),
};

/** The surges the game plays out itself; the Game Master tells the rest. */
export const PLAYED: ReadonlySet<string> = new Set(['resist-all', 'spectral-shield', 'extra-action', 'sudden-fear', 'life-drain', 'lightning-strike']);
