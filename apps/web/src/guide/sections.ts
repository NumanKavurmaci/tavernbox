import { t } from '../i18n.ts';
import type { GuideData } from './api.ts';

export interface GuideSection {
  id: string;
  title: string;
  about: (data: GuideData) => string;
}

export const SECTIONS: readonly GuideSection[] = [
  { id: 'how-to-play', title: t('Nasıl oynanır'), about: () => t('İlk kez mi oynuyorsun? Davet linkinden ilk dövüşe, resimlerle adım adım.') },
  { id: 'classes', title: t('Sınıflar'), about: ({ classes }) => t('{n} sınıf ve alt sınıfları: seviye seviye ne kazanırsın.', { n: classes.length }) },
  { id: 'species', title: t('Irklar'), about: ({ species }) => t('{n} ırk, özellikleri ve soyları.', { n: species.length }) },
  { id: 'backgrounds', title: t('Geçmişler'), about: ({ backgrounds }) => t('{n} geçmiş: verdikleri beceri, marifet ve eşyalar.', { n: backgrounds.length }) },
  { id: 'feats', title: t('Marifetler'), about: ({ feats }) => t('{n} marifet ve ne işe yaradıkları.', { n: feats.length }) },
  { id: 'spells', title: t('Büyüler'), about: ({ spells }) => t('{n} büyü. Sınıfa, seviyeye ve büyü okuluna göre süz, her birinin ne yaptığını oku.', { n: spells.length }) },
  { id: 'items', title: t('Eşyalar'), about: ({ items }) => t('{n} eşya: silahlar, zırhlar, iksirler ve büyülü eşyalar.', { n: items.length }) },
  { id: 'monsters', title: t('Canavarlar'), about: ({ monsters }) => t('Karşına çıkabilecek {n} yaratık.', { n: monsters.length }) },
  { id: 'rules', title: t('Kurallar'), about: () => t('Durum Etkileri, hasar türleri ve temel terimler.') },
];
