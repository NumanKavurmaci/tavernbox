import type { IconName } from './iconPaths.ts';

/** Every class takes its subclass at this level. */
export const SUBCLASS_LEVEL = 3;

/** The picture for each subclass, by its id; a new one without an entry gets the general icon. */
const SUBCLASS_ICONS: Readonly<Record<string, IconName>> = {
  champion: 'trophy',
  'battle-master': 'chess-king',
  'eldritch-knight': 'rune-sword',
  thief: 'robber-hand',
  assassin: 'hooded-assassin',
  soulknife: 'diving-dagger',
  'arcane-trickster': 'card-pickup',
  'life-domain': 'ankh',
  'trickery-domain': 'drama-masks',
  'light-domain': 'sun',
  'war-domain': 'warhammer',
  evoker: 'explosion-rays',
  abjurer: 'rosa-shield',
  illusionist: 'two-shadows',
  diviner: 'eye-of-horus',
  'path-of-the-berserker': 'viking-head',
  'path-of-the-wild-heart': 'eagle-head',
  'path-of-the-zealot': 'thunder-struck',
  'warrior-of-the-open-hand': 'hand',
  'warrior-of-shadow': 'ninja-head',
  'warrior-of-mercy': 'bird-mask',
  'warrior-of-the-elements': 'fire-wave',
  'oath-of-devotion': 'templar-heart',
  'oath-of-vengeance': 'executioner-hood',
  'oath-of-the-ancients': 'deer-head',
  hunter: 'archery-target',
  'beast-master': 'tiger-head',
  'gloom-stalker': 'moon-bats',
  'college-of-lore': 'book-aura',
  'college-of-valor': 'trumpet-flag',
  'college-of-glamour': 'rose',
  'circle-of-the-land': 'mountains',
  'circle-of-the-moon': 'moon-claws',
  'circle-of-the-stars': 'polar-star',
  'circle-of-the-sea': 'trident',
  'draconic-sorcery': 'spiked-dragon-head',
  'shadow-sorcery': 'shadow-grasp',
  'wild-magic-sorcery': 'dice-fire',
  'clockwork-sorcery': 'big-gear',
  'fiend-patron': 'diablo-skull',
  'celestial-patron': 'angel-wings',
  'archfey-patron': 'butterfly',
  'great-old-one-patron': 'brain-tentacle',
};

export const subclassIcon = (id: string): IconName => SUBCLASS_ICONS[id] ?? 'feature';
