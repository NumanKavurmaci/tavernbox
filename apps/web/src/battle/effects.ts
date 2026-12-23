import { termName } from '../labels.ts';
import type { Fighter } from './contract.ts';

type Effect = Fighter['effects'][number];

/**
 * What lasts on a creature and is worth knowing about it, by the engine's id. The rest is bookkeeping
 * of the rules, such as whom an attacker has marked. Null: the id is the name.
 */
const SHOWN: Partial<Record<Effect, string | null>> = {
  bless: null,
  bane: null,
  shield: null,
  'shield-of-faith': null,
  'mage-armor': null,
  aid: null,
  blur: null,
  'faerie-fire': null,
  dodge: null,
  haste: null,
  slow: null,
  'spirit-guardians': null,
  'death-ward': null,
  stoneskin: null,
  'energy-protection': 'Protection from Energy',
  'beacon-of-hope': null,
  'aura-of-life': null,
  banished: 'Banishment',
  'greater-invisibility': null,
  rage: null,
  'sacred-weapon': null,
  'divine-favor': null,
  heroism: null,
  'magic-weapon': null,
  'protection-from-evil': 'Protection from Evil and Good',
  'hunters-mark': null,
  barkskin: null,
  longstrider: null,
  'large-form': null,
  'celestial-revelation': null,
  guidance: null,
  resistance: null,
  'enhance-ability': null,
  'poison-ward': 'Protection from Poison',
  'warding-bond': null,
  enlarged: 'Enlarge',
  reduced: 'Reduce',
  jump: null,
  levitate: null,
  sanctuary: null,
  'heroes-feast': null,
  inspired: 'Bardic Inspiration',
  'innate-sorcery': null,
  hex: null,
  shillelagh: null,
  'mirror-image': null,
  'fire-shield': null,
  confused: 'Confusion',
  'freedom-of-movement': null,
  fly: null,
  'vow-of-enmity': null,
  'starry-form': null,
  'crusaders-mantle': null,
  'mind-sliver': null,
  'synaptic-static': null,
  'armor-of-agathys': null,
  'yolandes-regal-presence': null,
  'witch-bolt': null,
  antitoxin: null,
  oiled: 'Oil',
  invulnerable: 'Potion of Invulnerability',
  'boots-of-speed': null,
};

/** The names of what lasts on a creature, each once. */
export const effectNames = (effects: readonly Effect[]): string[] => [
  ...new Set(effects.flatMap((id) => (SHOWN[id] === undefined ? [] : [SHOWN[id] ?? termName(id)]))),
];
