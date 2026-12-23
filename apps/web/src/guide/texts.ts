import { useEffect, useState } from 'react';
import { currentLanguage } from '../i18n.ts';

type Texts = Readonly<Record<string, string>>;

const english = () => currentLanguage() === 'en';
const core = async () => (await (english() ? import('@dnd/srd-data/en/core.json') : import('@dnd/srd-data/tr/core.json'))).default;
const features = async () => (await (english() ? import('@dnd/srd-data/en/features.json') : import('@dnd/srd-data/tr/features.json'))).default;

/** The rule texts are large files, so each comes with the first page that needs it. */
const TEXTS = {
  spells: async () => (await (english() ? import('@dnd/srd-data/en/spells.json') : import('@dnd/srd-data/tr/spells.json'))).default,
  monsters: async () => (await (english() ? import('@dnd/srd-data/en/monsters.json') : import('@dnd/srd-data/tr/monsters.json'))).default,
  items: async () => ({
    ...(await (english() ? import('@dnd/srd-data/en/magic-items.json') : import('@dnd/srd-data/tr/magic-items.json'))).default,
    ...(await (english() ? import('@dnd/srd-data/en/equipment.json') : import('@dnd/srd-data/tr/equipment.json'))).default,
  }),
  features: async () => (await features()).features,
  traits: async () => (await features()).traits,
  abilities: async () => (await core()).abilities,
  skills: async () => (await core()).skills,
  classes: async () => (await core()).classes,
  subclasses: async () => (await core()).subclasses,
  species: async () => (await core()).species,
  lineages: async () => (await core()).lineages,
  backgrounds: async () => (await core()).backgrounds,
  feats: async () => (await core()).feats,
  terms: async () => (await core()).terms,
  conditions: async () => (await core()).conditions,
  damageTypes: async () => (await core())['damage-types'],
  properties: async () => (await core())['weapon-properties'],
  masteries: async () => (await core())['weapon-masteries'],
} satisfies Record<string, () => Promise<Texts>>;

export type TextKind = keyof typeof TEXTS;

/** The texts of one kind by index, or null while they load. */
export function useTexts(kind: TextKind): Texts | null {
  const [texts, setTexts] = useState<Texts | null>(null);
  useEffect(() => {
    let current = true;
    void TEXTS[kind]().then((loaded) => current && setTexts(loaded));
    return () => {
      current = false;
    };
  }, [kind]);
  return texts;
}
