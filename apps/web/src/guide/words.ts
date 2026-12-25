import { currentLanguage, t } from '../i18n.ts';
import { termName, abilityFullName } from '../labels.ts';
import type { GuideItem, GuideKit, GuideSpell } from './api.ts';

export const levelName = (level: number): string => (level === 0 ? t('Bazbüyü') : t('{level}. seviye', { level }));

const UNITS: Readonly<Record<string, (n: string) => string>> = {
  round: (n) => t('{n} raunt', { n }),
  minute: (n) => t('{n} dakika', { n }),
  hour: (n) => t('{n} saat', { n }),
  day: (n) => t('{n} gün', { n }),
};

/** "10 minutes", or null for anything that is not a plain length of time. */
function timeLength(text: string): string | null {
  const [, n = '', unit = ''] = /^(\d+) (round|minute|hour|day)s?$/.exec(text) ?? [];
  return UNITS[unit]?.(n) ?? null;
}

const DURATIONS: Readonly<Record<string, string>> = {
  Instantaneous: t('Anlık'),
  'Until dispelled': t('Dispel edilene kadar'),
  'Until dispelled or triggered': t('Dispel edilene ya da tetiklenene kadar'),
  Special: t('Özel'),
};

export function durationText({ duration, concentration }: Pick<GuideSpell, 'duration' | 'concentration'>): string {
  const most = /^up to (.+)$/i.exec(duration)?.[1];
  const time = most && timeLength(most);
  const text = time ? t('en çok {time}', { time }) : (DURATIONS[duration] ?? timeLength(duration) ?? duration);
  return concentration ? `${t('Konsantrasyon')}, ${text}` : text;
}

/** Only the kind of action: what sets off a Reaction is in the spell's text. */
export function castingTimeText(castingTime: string): string {
  const [first = castingTime] = castingTime.split(',');
  const both = /^Action \(Overgrowth\) or 8 hours \(Enrichment\)$/.test(first);
  return both ? t('Aksiyon ya da 8 saat') : (timeLength(first) ?? first);
}

const RANGES: Readonly<Record<string, string>> = { '1 mile': t('1 mil'), Special: t('Özel'), Unlimited: t('Sınırsız') };

export const rangeText = (range: string): string => RANGES[range] ?? range.replace(/ feet$/, ' ft');

/** The rules name the material in English only, so a Turkish page leaves the name out. */
export const componentsText = ({ components, material }: Pick<GuideSpell, 'components' | 'material'>): string =>
  components.join(', ') + (material && currentLanguage() === 'en' ? ` (${material})` : '');

export const areaText = ({ shape, size }: NonNullable<GuideSpell['area']>): string => `${size} ft ${termName(shape)}`;

const ON_SUCCESS: Readonly<Record<NonNullable<GuideSpell['save']>['onSuccess'], string | null>> = { none: null, half: t('başaran yarım hasar alır'), other: null };

/** How the spell reaches its target: an attack roll, a saving throw, or neither. */
export function rollText({ attack, save }: Pick<GuideSpell, 'attack' | 'save'>): string | null {
  if (attack) return attack === 'melee' ? t('Yakın dövüş büyü saldırısı') : t('Menzilli büyü saldırısı');
  if (!save) return null;
  return [t('{ability} Kurtarma Atışı', { ability: abilityFullName(save.ability) }), ON_SUCCESS[save.onSuccess]].filter(Boolean).join(', ');
}

const TRAINING: Readonly<Record<string, string>> = {
  light: t('Hafif zırh'),
  medium: t('Orta zırh'),
  heavy: t('Ağır zırh'),
  shield: t('Kalkan'),
  simple: t('Basit silahlar'),
  martial: t('Savaş silahları'),
  'martial-finesse-or-light': t('Kıvrak ya da Hafif olan savaş silahları'),
  'martial-light': t('Hafif olan savaş silahları'),
};

/** A kind of armor or weapon a class is trained with. */
export const trainingText = (training: string): string => TRAINING[training] ?? training;

export const priceText = (gp: number): string => (gp >= 1 || gp === 0 ? `${gp} GP` : gp >= 0.1 ? `${Math.round(gp * 10)} SP` : `${Math.round(gp * 100)} CP`);

export function armorClassText({ category, baseAc, dexBonus, maxDexBonus }: NonNullable<GuideItem['armor']>): string {
  if (category === 'shield') return `${t('Zırh Sınıfı')} +${baseAc}`;
  const most = maxDexBonus ? t(' (en çok {maxDexBonus})', { maxDexBonus }) : '';
  return `${t('Zırh Sınıfı')} ${baseAc}${dexBonus ? ` + ${abilityFullName('dex')}${most}` : ''}`;
}

export function attunementText(attunement: NonNullable<GuideItem['attunement']>): string {
  const who = attunement === true ? [] : [...(attunement.classes ?? []), ...(attunement.species ?? [])].map(termName);
  if (attunement !== true && attunement.caster) who.push(t('büyü yapabilenler'));
  return who.length > 0 ? t('Gerekir, yalnız: {who}', { who: who.join(', ') }) : t('Gerekir');
}

export const kitText = ({ items, gp }: GuideKit): string => [...items.map(({ name, count }) => (count > 1 ? `${count} × ${name}` : name)), gp > 0 && `${gp} GP`].filter(Boolean).join(', ');
