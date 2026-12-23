import { t } from '../i18n.ts';
import type { GuideData } from './api.ts';

export interface GuideSection {
  id: string;
  title: string;
  about: (data: GuideData) => string;
}

export const SECTIONS: readonly GuideSection[] = [
  { id: 'how-to-play', title: t('Nasıl oynanır'), about: () => t('İlk kez mi oynuyorsun? Davet linkinden ilk dövüşe, resimlerle adım adım.') },
  { id: 'classes', title: 'Classes', about: ({ classes }) => t('{n} class ve subclass’ları: seviye seviye ne kazanırsın.', { n: classes.length }) },
  { id: 'species', title: 'Species', about: ({ species }) => t('{n} species, özellikleri ve soyları.', { n: species.length }) },
  { id: 'backgrounds', title: 'Backgrounds', about: ({ backgrounds }) => t('{n} geçmiş: verdikleri skill, feat ve eşyalar.', { n: backgrounds.length }) },
  { id: 'feats', title: 'Feats', about: ({ feats }) => t('{n} feat ve ne işe yaradıkları.', { n: feats.length }) },
  { id: 'spells', title: 'Spells', about: ({ spells }) => t('{n} büyü. Class, seviye ve school’a göre süz, her birinin ne yaptığını oku.', { n: spells.length }) },
  { id: 'items', title: 'Items', about: ({ items }) => t('{n} eşya: silahlar, zırhlar, iksirler ve magic item’lar.', { n: items.length }) },
  { id: 'monsters', title: 'Monsters', about: ({ monsters }) => t('Karşına çıkabilecek {n} yaratık.', { n: monsters.length }) },
  { id: 'rules', title: t('Kurallar'), about: () => t('Condition’lar, hasar türleri ve temel terimler.') },
];
