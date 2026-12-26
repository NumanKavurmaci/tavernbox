import type { TurnOptions } from '@dnd/shared';
import type { IconName } from '../iconPaths.ts';
import { itemIcon } from '../itemIcons.ts';

/** The pictures on the buttons of a turn. The drawings are those of iconPaths.ts. */
type TurnAction = TurnOptions['standardActions'][number]['action'] | 'help' | 'walk' | 'stand' | 'mount' | 'dismount' | 'drop';

export const ACTION_ICONS: Readonly<Record<TurnAction, IconName>> = {
  dash: 'sprint',
  disengage: 'return-arrow',
  dodge: 'acrobatic',
  hide: 'hooded-figure',
  search: 'spyglass',
  help: 'shaking-hands',
  walk: 'footsteps',
  stand: 'upgrade',
  mount: 'horse-head',
  dismount: 'footsteps',
  drop: 'meditation',
};

/** What a creature gets out of with an action. */
export const HOLD_ICONS: Readonly<Record<NonNullable<TurnOptions['escapes']>[number], IconName>> = { grapple: 'manacles', net: 'fishing-net', bonds: 'manacles', burning: 'fire', 'gaseous-form': 'fluffy-cloud' };

/** The words of a Command, which a Mantle of Majesty speaks as well. */
const WORD_ICONS: Readonly<Record<string, IconName>> = { halt: 'halt', grovel: 'kneeling', flee: 'run', approach: 'walk', drop: 'drop-weapon' };

/** The picture for one choice of a spell or a feature, where it has one. */
export const choiceIcon = (choice: string): IconName | undefined => WORD_ICONS[choice];

/** Things from the pack that are drunk, thrown or spread. */
const CONSUMABLE_ICONS: Readonly<Record<string, IconName>> = {
  acid: 'acid',
  'alchemists-fire': 'fire',
  'holy-water': 'perfume-bottle',
  'poison-basic': 'poison-bottle',
  antitoxin: 'round-potion',
};

export const consumableIcon = (item: string): IconName =>
  /^(potion|elixir)-/.test(item) ? 'round-potion' : (CONSUMABLE_ICONS[item] ?? itemIcon(item));

/** A weapon by its index; a fist, a claw or a weapon without a drawing gets a general one. */
export function weaponIcon(weapon: string): IconName {
  if (weapon.startsWith('unarmed')) return 'fist';
  if (weapon === 'improvised-weapon') return 'broken-bottle';
  if (weapon.startsWith('psychic-blade')) return 'plain-dagger';
  const icon = itemIcon(weapon);
  if (icon !== 'swap-bag') return icon;
  return /claw|talon|rend/i.test(weapon) ? 'claw-slashes' : /bite|fang/i.test(weapon) ? 'fangs' : 'attack';
}

/** Words in a spell's index and the picture for it; the first that fits counts. */
const SPELL_LOOKS: ReadonlyArray<readonly [RegExp, IconName]> = [
  [/fire-shield/, 'fire-shield'],
  [/sacred-flame/, 'sunbeams'],
  [/faerie-fire|hunters-mark/, 'targeting'],
  [/dragons-breath/, 'dragon-breath'],
  [/forcecage/, 'cage'],
  [/maze/, 'maze'],
  [/earthquake/, 'earth-crack'],
  [/prismatic/, 'rainbow-star'],
  [/time-stop/, 'hourglass'],
  [/^wish/, 'magic-lamp'],
  [/gravity/, 'gravitation'],
  [/undead|animate-dead/, 'raise-skeleton'],
  [/fog|gaseous|gust|wind-w/, 'fog'],
  [/water|tsunami/, 'big-wave'],
  [/smite|spiritual-weapon|arcane-sword|crusader|steel-wind|magic-weapon|true-strike|shillelagh|divine-favor/, 'winged-sword'],
  [/fireball|meteor/, 'fireball'],
  [/fire|incendiary|flam|burn|scorch|heat|hellish/, 'flame'],
  [/lightning|shocking|witch-bolt/, 'lightning-arc'],
  [/thunder|shatter/, 'thunder-struck'],
  [/agathys|^ice|-ice$|cold|frost|freez|sleet/, 'snowflake-1'],
  [/acid|vitriolic/, 'acid'],
  [/poison|sickness|stinking|cloudkill|contagion/, 'poison-gas'],
  [/water-breathing/, 'bubbles'],
  [/heal|cure|restoration|remove-curse|revivify|raise-dead|resurrection|regenerate|spare|aura-of-life|goodberry/, 'healing'],
  [/^aid$|false-life|heroism|heroes-feast|beacon/, 'heart-plus'],
  [/antimagic|armor|shield|stoneskin|barkskin|protection|sanctuary|resistance|warding|death-ward|globe/, 'magic-shield'],
  [/bless|guidance|guiding|sacred|radiance|sunbe|sunburst|divine-word|holy-aura|celestial|moonbeam|starry|dawn|daylight|spirit-guardians|guardian-of-faith|destructive-wave/, 'sunbeams'],
  [/blade|knife|dagger|arrow|volley|barrage|missile|orb$|burst|eldritch-blast/, 'magic-swirl'],
  [/enhance-ability|enlarge/, 'muscle-up'],
  [/invisib|mislead|blur|mirror-image/, 'invisible'],
  [/fly|feather|levitate/, 'feathered-wing'],
  [/haste|longstrider|expeditious|freedom|jump/, 'running-shoe'],
  [/step|door|teleport|blink|banish|plane|ethereal/, 'portal'],
  [/^web$/, 'spider-face'],
  [/conjure|summon|animal|beast|insect/, 'paw-print'],
  [/entangle|ensnaring|thorn|spike-growth|plant|vine/, 'tree-roots'],
  [/hold|slow|command|grease|tentacles|hadar|telekinesis|arcane-hand|flesh-to-stone/, 'magic-palm'],
  [/charm|regal|person|monster|suggest|friends|sleep|laughter|dance|pattern|confusion|compulsion|calm|color-spray/, 'psychic-waves'],
  [/mind|befuddle|stun|synaptic|phantasmal|whispers|mockery/, 'brainstorm'],
  [/fear|eyebite|blind/, 'evil-eyes'],
  [/hex|curse|bane|blight|death|toll|chill|harm|wounds|vampiric|enfeeble|disintegrate/, 'death-skull'],
];

export const spellIcon = (spell: string): IconName => SPELL_LOOKS.find(([looks]) => looks.test(spell))?.[1] ?? 'spell';
