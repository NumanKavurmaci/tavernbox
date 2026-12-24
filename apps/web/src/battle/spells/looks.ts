import type { MoteName } from './motes.ts';

/**
 * What each spell looks like on the map. A spell names an element, and where it needs one a way to
 * fly and a mark it leaves; everything it does not say comes from the element, and for a spell or a
 * breath that is not listed, from the damage it does.
 */

/** How the small pieces of an element move around whoever is struck. */
export type Way = 'burst' | 'rise' | 'fall' | 'swirl' | 'gather';
/** What goes from the caster to the target. `drain` comes back the other way. */
export type FlightKind = 'orb' | 'star' | 'spike' | 'darts' | 'ray' | 'crackle' | 'jag' | 'waves' | 'spray' | 'vine' | 'drain';
/** What opens around the target, besides the pieces. */
export type LandKind = 'ring' | 'column' | 'bolt' | 'dome' | 'reticle' | 'waves' | 'arcs' | 'bars' | 'ghosts' | 'omen';
/** What is drawn over a whole area besides the pieces: only the mightiest spells have one. */
export type OverKind = 'fan' | 'sun' | 'cracks' | 'cage' | 'bead' | 'meteors' | 'bands';
/** How the pieces of an area that stays move on their squares. */
export type Sway = 'flicker' | 'drift' | 'spin' | 'bob' | 'still';

interface Element {
  tone: string;
  /** The lighter colour in its middle. */
  glow: string;
  mote: MoteName;
  way: Way;
  flight: FlightKind;
  land: LandKind;
  sway: Sway;
}

const element = (tone: string, glow: string, mote: MoteName, way: Way, flight: FlightKind, land: LandKind, sway: Sway = 'bob'): Element => ({ tone, glow, mote, way, flight, land, sway });

const ELEMENTS = {
  fire: element('#ff7a3c', '#ffd35a', 'flame', 'rise', 'orb', 'ring', 'flicker'),
  cold: element('#7fd4ff', '#eefcff', 'flake', 'burst', 'spike', 'ring'),
  lightning: element('#86a8ff', '#f2f6ff', 'spark', 'burst', 'jag', 'arcs', 'flicker'),
  thunder: element('#b9a5ff', '#f0eaff', 'shard', 'burst', 'waves', 'waves'),
  acid: element('#bfe04a', '#f1ffb0', 'drop', 'burst', 'orb', 'ring'),
  poison: element('#74cc5c', '#c9f5b4', 'puff', 'rise', 'spray', 'ring', 'drift'),
  necrotic: element('#a784d6', '#e6d5ff', 'wisp', 'gather', 'orb', 'ring'),
  radiant: element('#ffe07a', '#fffdf0', 'star', 'rise', 'star', 'ring'),
  force: element('#e08cff', '#fbeaff', 'shard', 'burst', 'ray', 'ring', 'spin'),
  psychic: element('#ff8ad0', '#ffe3f4', 'spiral', 'swirl', 'waves', 'ring'),
  nature: element('#7ccf5a', '#dcf5a8', 'leaf', 'swirl', 'vine', 'ring', 'still'),
  stone: element('#b9a58a', '#eadfcd', 'rock', 'burst', 'orb', 'ring', 'still'),
  wind: element('#bfe3ea', '#ffffff', 'gust', 'swirl', 'waves', 'ring', 'drift'),
  shadow: element('#7d6aa8', '#c4b4e8', 'puff', 'gather', 'orb', 'ring', 'drift'),
  steel: element('#dfe6f0', '#ffffff', 'blade', 'swirl', 'spike', 'ring', 'spin'),
  life: element('#7fdc9c', '#e6fff0', 'cross', 'rise', 'star', 'ring'),
  ward: element('#8cc8ff', '#f0f9ff', 'shield', 'rise', 'star', 'dome'),
  vigour: element('#ffc861', '#fff4d6', 'chevron', 'rise', 'star', 'ring'),
  charm: element('#ff8fb4', '#ffe6ee', 'heart', 'rise', 'waves', 'ring'),
  will: element('#ffb25e', '#fff0d8', 'spiral', 'swirl', 'waves', 'bars'),
  sleep: element('#a9b8ff', '#eef1ff', 'zed', 'rise', 'waves', 'ring'),
  song: element('#ff9ad8', '#ffeaf7', 'note', 'rise', 'waves', 'waves'),
  illusion: element('#b69cff', '#9ff2e2', 'shard', 'swirl', 'star', 'ghosts'),
  web: element('#d9d6e2', '#ffffff', 'web', 'burst', 'spray', 'ring', 'still'),
} satisfies Record<string, Element>;

export type ElementName = keyof typeof ELEMENTS;

/** What a spell changes of its element, and what it adds. */
interface Touch extends Partial<Omit<Element, 'flight'>> {
  /** `null`: it does not fly, it happens at the target. */
  flight?: FlightKind | null;
  /** An area that opens away from its caster instead of from its middle. */
  own?: true;
  /** Something is thrown to the middle of the area first. */
  lob?: true;
  /** One bolt or beam runs down the whole area. */
  beam?: 'jag' | 'ray';
  over?: OverKind;
  /** Every other piece is this one. */
  mix?: MoteName;
  /** The pieces, and the rays of a fan, take these colours in turn. */
  hues?: readonly string[];
}

export interface Look extends Omit<Element, 'flight'> {
  element: ElementName;
  flight: FlightKind | null;
  own: boolean;
  lob: boolean;
  beam?: 'jag' | 'ray';
  over?: OverKind;
  mix?: MoteName;
  hues?: readonly string[];
}

type Entry = ElementName | readonly [ElementName, Touch];

const near = (name: ElementName, more: Touch = {}): Entry => [name, { flight: null, ...more }];
const self = (name: ElementName, more: Touch = {}): Entry => [name, { own: true, ...more }];

/** Red, orange, yellow, green, blue, indigo, violet. */
const RAINBOW = ['#ff5a4f', '#ff9a3c', '#ffe05a', '#6fd66a', '#5ab4ff', '#6f7bff', '#c06bff'];

const SPELLS: Readonly<Record<string, Entry>> = {
  // Fire
  'fire-bolt': 'fire',
  'produce-flame': 'fire',
  'scorching-ray': ['fire', { flight: 'ray' }],
  'flaming-sphere': 'fire',
  'searing-smite': near('fire'),
  'hellish-rebuke': near('fire', { land: 'column' }),
  'heat-metal': near('fire', { land: 'arcs' }),
  'fire-shield': near('fire', { way: 'swirl', land: 'dome' }),
  'flame-blade': near('fire', { mote: 'blade', way: 'swirl' }),
  'burning-hands': self('fire'),
  fireball: ['fire', { lob: true }],
  'flame-strike': ['fire', { way: 'fall' }],
  'wall-of-fire': 'fire',
  // Cold
  'ray-of-frost': ['cold', { flight: 'ray' }],
  'ice-knife': 'cold',
  'armor-of-agathys': near('cold', { land: 'dome', way: 'swirl' }),
  'cone-of-cold': self('cold', { mote: 'crystal' }),
  'ice-storm': ['cold', { mote: 'crystal', way: 'fall' }],
  'sleet-storm': ['cold', { way: 'fall', sway: 'drift' }],
  'freezing-sphere': ['cold', { lob: true }],
  'wall-of-ice': ['cold', { mote: 'crystal', sway: 'still' }],
  // Lightning and thunder
  'shocking-grasp': near('lightning'),
  'lightning-arrow': ['lightning', { flight: 'spike' }],
  'chain-lightning': 'lightning',
  'witch-bolt': ['lightning', { flight: 'crackle' }],
  'lightning-bolt': self('lightning', { beam: 'jag' }),
  'call-lightning': ['lightning', { flight: null, land: 'bolt', way: 'burst' }],
  thunderclap: self('thunder'),
  thunderwave: self('thunder', { mote: 'gust' }),
  'thunderous-smite': near('thunder'),
  shatter: 'thunder',
  'destructive-wave': self('thunder', { glow: '#ffe07a' }),
  // Acid and poison
  'acid-splash': ['acid', { lob: true }],
  'acid-arrow': ['acid', { flight: 'spike' }],
  'vitriolic-sphere': ['acid', { lob: true }],
  'poison-spray': 'poison',
  'ray-of-sickness': ['poison', { flight: 'ray', mote: 'skull' }],
  cloudkill: ['poison', { mote: 'puff' }],
  'stinking-cloud': ['poison', { tone: '#b7c04e', glow: '#eef2b0' }],
  // Necrotic
  'chill-touch': near('necrotic', { mote: 'skull', way: 'rise' }),
  'toll-the-dead': near('necrotic', { mote: 'skull', way: 'rise', land: 'waves' }),
  'inflict-wounds': near('necrotic'),
  'wrathful-smite': near('necrotic', { mote: 'skull', way: 'burst' }),
  'vampiric-touch': ['necrotic', { flight: 'drain', tone: '#d1495b', glow: '#ffc2c8', mote: 'drop' }],
  blight: near('necrotic', { mote: 'leaf', tone: '#a08a5c' }),
  harm: near('necrotic', { mote: 'skull' }),
  hex: near('necrotic', { land: 'reticle' }),
  'bestow-curse': near('necrotic', { mote: 'skull', way: 'swirl' }),
  contagion: near('poison', { mote: 'skull' }),
  'arms-of-hadar': self('necrotic', { mote: 'tentacle', way: 'burst' }),
  'hunger-of-hadar': ['shadow', { mote: 'tentacle', sway: 'flicker' }],
  'circle-of-death': ['necrotic', { mote: 'skull', way: 'rise' }],
  'ray-of-enfeeblement': ['necrotic', { flight: 'ray' }],
  eyebite: near('necrotic', { mote: 'eye', way: 'rise' }),
  'false-life': near('necrotic', { mote: 'heart', way: 'rise' }),
  // Radiant
  'sacred-flame': near('radiant', { land: 'column', mote: 'flame' }),
  'guiding-bolt': 'radiant',
  'starry-wisp': ['radiant', { tone: '#a9d8ff' }],
  'divine-smite': near('radiant', { land: 'column', way: 'burst' }),
  'blinding-smite': near('radiant', { land: 'arcs', way: 'burst' }),
  'shining-smite': near('radiant', { way: 'swirl' }),
  'word-of-radiance': self('radiant', { way: 'burst' }),
  moonbeam: ['radiant', { tone: '#b8d4ff', glow: '#ffffff', way: 'fall' }],
  sunbeam: self('radiant', { beam: 'ray' }),
  'spirit-guardians': self('radiant', { mote: 'ghost', way: 'swirl' }),
  'guardian-of-faith': ['radiant', { mote: 'shield' }],
  'jallarzis-storm-of-radiance': ['radiant', { way: 'fall' }],
  'crusaders-mantle': self('radiant'),
  daylight: ['radiant', { way: 'burst' }],
  light: near('radiant', { way: 'burst' }),
  'dancing-lights': near('radiant', { way: 'swirl' }),
  // Force
  'magic-missile': ['force', { flight: 'darts' }],
  'eldritch-blast': ['force', { flight: 'crackle', glow: '#a8ffd2' }],
  disintegrate: ['force', { flight: 'ray', tone: '#8fe85a', glow: '#eaffd6', mote: 'rock' }],
  'arcane-hand': near('force', { mote: 'hand', way: 'burst' }),
  'spiritual-weapon': near('force', { mote: 'blade', way: 'swirl' }),
  'banishing-smite': near('force', { way: 'gather' }),
  'blade-barrier': ['steel', { tone: '#e08cff' }],
  'wall-of-force': ['force', { sway: 'still' }],
  'resilient-sphere': near('force', { land: 'dome', sway: 'still' }),
  'globe-of-invulnerability': self('ward', { sway: 'still' }),
  counterspell: ['force', { flight: 'jag', land: 'arcs' }],
  'dispel-magic': near('force', { way: 'gather', tone: '#9fb4ff' }),
  telekinesis: near('force', { mote: 'hand', way: 'rise' }),
  levitate: near('force', { mote: 'chevron', way: 'rise' }),
  // Psychic, and the mind
  'mind-sliver': ['psychic', { flight: 'spike' }],
  'mind-spike': ['psychic', { flight: 'spike', land: 'reticle' }],
  'staggering-smite': near('psychic'),
  'synaptic-static': ['psychic', { lob: true }],
  'phantasmal-force': near('psychic', { mote: 'eye', land: 'ghosts' }),
  'phantasmal-killer': near('psychic', { mote: 'skull', land: 'ghosts', tone: '#a784d6' }),
  'yolandes-regal-presence': self('psychic', { mote: 'crown', way: 'rise', tone: '#ffcf5e' }),
  'vicious-mockery': 'song',
  'dissonant-whispers': ['song', { tone: '#a784d6' }],
  'irresistible-dance': near('song', { way: 'swirl' }),
  'hideous-laughter': near('song', { mote: 'laugh' }),
  sleep: 'sleep',
  'charm-person': 'charm',
  'charm-monster': 'charm',
  'animal-friendship': ['charm', { mote: 'paw' }],
  suggestion: near('charm', { mote: 'spiral', way: 'swirl' }),
  'mass-suggestion': near('charm', { mote: 'spiral', way: 'swirl' }),
  command: near('will', { mote: 'bang', way: 'rise', land: 'waves' }),
  compulsion: near('will', { mote: 'bang', way: 'rise' }),
  confusion: ['will', { mote: 'query', way: 'rise', land: 'ring' }],
  'hold-person': near('will'),
  'hold-monster': near('will'),
  'dominate-person': near('will', { mote: 'crown', way: 'rise' }),
  'dominate-beast': near('will', { mote: 'crown', way: 'rise' }),
  bane: near('necrotic', { mote: 'chevron', way: 'fall' }),
  slow: ['will', { mote: 'hourglass', way: 'rise', land: 'ring' }],
  fear: self('shadow', { mote: 'ghost', way: 'burst' }),
  'blindness-deafness': near('shadow', { mote: 'eye' }),
  banishment: near('illusion', { way: 'gather', land: 'ring' }),
  // Illusion and light
  'color-spray': self('illusion', { tone: '#ff9f6b', glow: '#8ff0ff', way: 'burst' }),
  'hypnotic-pattern': ['illusion', { mote: 'spiral', way: 'swirl' }],
  'faerie-fire': ['illusion', { mote: 'flame', way: 'rise', tone: '#c58cff' }],
  silence: ['shadow', { mote: 'note', tone: '#8f93a8', sway: 'still' }],
  darkness: ['shadow', { tone: '#4b3f6b' }],
  'fog-cloud': ['wind', { mote: 'puff', tone: '#aeb8c4', way: 'rise' }],
  invisibility: near('illusion', { way: 'gather' }),
  'greater-invisibility': near('illusion', { way: 'gather' }),
  blur: near('illusion'),
  'mirror-image': near('illusion'),
  mislead: near('illusion'),
  // Nature, stone and wind
  'thorn-whip': ['nature', { mote: 'thorn', way: 'burst' }],
  'grasping-vine': 'nature',
  'ensnaring-strike': near('nature', { land: 'bars' }),
  'hail-of-thorns': ['nature', { mote: 'thorn', way: 'burst', flight: 'spike' }],
  entangle: ['nature', { mote: 'vine', way: 'rise' }],
  'spike-growth': ['nature', { mote: 'thorn', way: 'rise' }],
  'wall-of-thorns': ['nature', { mote: 'thorn', way: 'rise' }],
  'insect-plague': ['nature', { mote: 'bug', way: 'swirl', tone: '#c9a94e', sway: 'drift' }],
  'black-tentacles': ['shadow', { mote: 'tentacle', way: 'rise', sway: 'flicker' }],
  web: ['web', { lob: true }],
  grease: ['stone', { mote: 'drop', tone: '#a08a4c', sway: 'still' }],
  'wall-of-stone': 'stone',
  'flesh-to-stone': near('stone', { way: 'gather', land: 'bars' }),
  stoneskin: near('stone', { way: 'gather', land: 'dome' }),
  barkskin: near('nature', { land: 'dome' }),
  shillelagh: near('nature'),
  'gust-of-wind': self('wind'),
  'wind-wall': 'wind',
  polymorph: near('nature', { mote: 'paw', way: 'swirl' }),
  'conjure-animals': near('nature', { mote: 'paw' }),
  'conjure-woodland-beings': self('nature'),
  'conjure-fey': near('illusion', { mote: 'leaf' }),
  'conjure-elemental': near('stone', { mote: 'flame', way: 'swirl' }),
  'conjure-minor-elementals': self('stone', { mote: 'flame' }),
  // Steel
  'cloud-of-daggers': 'steel',
  'steel-wind-strike': near('steel'),
  'conjure-barrage': self('steel', { way: 'burst' }),
  'conjure-volley': ['steel', { way: 'fall' }],
  'cordon-of-arrows': near('steel', { way: 'fall' }),
  'true-strike': near('steel', { land: 'reticle' }),
  'magic-weapon': near('steel', { way: 'rise', tone: '#8cc8ff' }),
  'hunters-mark': near('nature', { land: 'reticle', way: 'gather' }),
  // Help
  'cure-wounds': near('life'),
  'healing-word': 'life',
  'mass-healing-word': 'life',
  'mass-cure-wounds': near('life', { land: 'column' }),
  'prayer-of-healing': near('life'),
  heal: near('life', { land: 'column' }),
  'aura-of-life': self('life'),
  'spare-the-dying': near('life', { mote: 'heart' }),
  revivify: near('life', { mote: 'heart', land: 'column', tone: '#ffe07a' }),
  'raise-dead': near('life', { mote: 'heart', land: 'column', tone: '#ffe07a' }),
  'lesser-restoration': near('life', { way: 'swirl' }),
  'greater-restoration': near('life', { way: 'swirl', land: 'column' }),
  'heroes-feast': near('life', { mote: 'heart' }),
  aid: near('life', { mote: 'heart', tone: '#8cc8ff' }),
  bless: near('radiant', { land: 'column' }),
  guidance: near('radiant', { way: 'swirl' }),
  'beacon-of-hope': near('radiant', { mote: 'heart' }),
  'divine-favor': near('radiant'),
  shield: near('ward'),
  'mage-armor': near('ward', { tone: '#b69cff' }),
  'shield-of-faith': near('ward', { tone: '#ffe07a' }),
  sanctuary: near('ward', { tone: '#fff2c4', mote: 'star' }),
  resistance: near('ward'),
  'protection-from-evil-and-good': near('ward', { tone: '#ffe07a' }),
  'protection-from-energy': near('ward', { way: 'swirl' }),
  'protection-from-poison': near('ward', { tone: '#74cc5c' }),
  'warding-bond': near('ward', { mote: 'heart' }),
  'death-ward': near('ward', { tone: '#c4b4e8' }),
  heroism: near('vigour', { mote: 'crown' }),
  haste: near('vigour', { way: 'swirl' }),
  'expeditious-retreat': near('vigour'),
  longstrider: near('vigour'),
  jump: near('vigour'),
  'enlarge-reduce': near('vigour', { way: 'burst' }),
  'enhance-ability': near('vigour', { mote: 'paw' }),
  'freedom-of-movement': near('wind', { way: 'rise' }),
  'feather-fall': near('wind', { mote: 'feather', way: 'fall' }),
  fly: near('wind', { mote: 'feather', way: 'rise' }),
  'gaseous-form': near('wind', { mote: 'puff' }),
  blink: near('illusion'),
  'misty-step': near('illusion', { mote: 'puff', way: 'burst' }),
  'dimension-door': near('illusion', { way: 'gather', land: 'column' }),
  darkvision: near('shadow', { mote: 'eye', way: 'rise' }),
  'see-invisibility': near('illusion', { mote: 'eye', way: 'rise' }),
  'true-seeing': near('radiant', { mote: 'eye' }),
  'pass-without-trace': self('shadow', { mote: 'leaf' }),
  // Level 7
  'arcane-sword': near('force', { mote: 'blade', way: 'burst', land: 'omen' }),
  'conjure-celestial': ['radiant', { mix: 'cross', way: 'fall' }],
  'delayed-blast-fireball': ['fire', { over: 'bead' }],
  'divine-word': near('radiant', { mote: 'bang', land: 'waves' }),
  etherealness: near('illusion', { mote: 'ghost', way: 'gather' }),
  'finger-of-death': ['necrotic', { flight: 'ray', mote: 'skull', land: 'omen' }],
  'fire-storm': ['fire', { way: 'swirl' }],
  forcecage: near('force', { way: 'gather', over: 'cage', sway: 'still' }),
  'plane-shift': near('illusion', { way: 'swirl', land: 'column' }),
  'power-word-fortify': near('vigour', { mote: 'shield', land: 'waves' }),
  'prismatic-spray': self('illusion', { way: 'burst', over: 'fan', hues: RAINBOW }),
  'project-image': near('illusion'),
  regenerate: near('life', { mote: 'heart', way: 'swirl' }),
  resurrection: near('life', { mote: 'heart', land: 'column', tone: '#ffe07a' }),
  'reverse-gravity': ['force', { mote: 'chevron', mix: 'rock', way: 'rise', tone: '#9fb4ff', sway: 'bob' }],
  sequester: near('illusion', { way: 'gather', land: 'dome' }),
  symbol: ['necrotic', { mote: 'eye', way: 'rise' }],
  teleport: near('illusion', { way: 'gather', land: 'column', tone: '#8cc8ff' }),
  // Level 8
  'animal-shapes': near('nature', { mote: 'paw', way: 'swirl', land: 'waves' }),
  'antimagic-field': self('ward', { mote: 'shard', way: 'gather', tone: '#9aa4b8', glow: '#e6ecf5', sway: 'still' }),
  befuddlement: near('psychic', { mote: 'query', land: 'omen' }),
  'dominate-monster': near('will', { mote: 'crown', way: 'rise', land: 'omen' }),
  earthquake: ['stone', { mix: 'puff', over: 'cracks' }],
  glibness: near('charm', { mote: 'star', way: 'swirl' }),
  'holy-aura': self('radiant', { mote: 'shield', mix: 'star', land: 'dome' }),
  'incendiary-cloud': ['fire', { mote: 'puff', mix: 'flame', way: 'swirl', tone: '#d9603a', sway: 'drift' }],
  maze: near('illusion', { mote: 'maze', way: 'gather', land: 'omen' }),
  'mind-blank': near('ward', { tone: '#ff8ad0' }),
  'power-word-stun': near('will', { mote: 'bang', way: 'burst', land: 'omen' }),
  sunburst: ['radiant', { lob: true, way: 'burst', over: 'sun', tone: '#ffc94a' }],
  telepathy: near('psychic'),
  tsunami: ['cold', { mote: 'wave', mix: 'drop', way: 'burst', tone: '#3f9fd8', glow: '#d8f4ff', sway: 'drift' }],
  // Level 9
  'astral-projection': near('illusion', { mote: 'ghost', way: 'rise' }),
  foresight: near('radiant', { mote: 'eye', way: 'swirl' }),
  gate: near('illusion', { way: 'swirl', land: 'column', hues: RAINBOW }),
  imprisonment: near('will', { way: 'gather', tone: '#a784d6' }),
  'mass-heal': near('life', { mix: 'heart', land: 'column' }),
  'meteor-swarm': ['fire', { mix: 'rock', way: 'burst', over: 'meteors' }],
  'power-word-heal': near('life', { land: 'omen' }),
  'power-word-kill': near('necrotic', { mote: 'skull', way: 'burst', land: 'omen' }),
  'prismatic-wall': ['illusion', { way: 'rise', over: 'bands', hues: RAINBOW }],
  shapechange: near('nature', { mote: 'paw', way: 'swirl', land: 'omen' }),
  'storm-of-vengeance': near('thunder', { mote: 'puff', mix: 'spark', way: 'fall', land: 'waves', tone: '#7f8fc4' }),
  'time-stop': near('will', { mote: 'hourglass', way: 'gather', land: 'omen', tone: '#8cc8ff', glow: '#f0f9ff' }),
  'true-polymorph': near('illusion', { mote: 'paw', way: 'swirl', land: 'omen' }),
  'true-resurrection': near('life', { mote: 'heart', mix: 'star', land: 'column', tone: '#ffe07a' }),
  weird: ['psychic', { mote: 'ghost', mix: 'skull', way: 'rise', tone: '#a784d6' }],
  wish: near('radiant', { way: 'swirl', land: 'omen' }),
};

/** The spells that have a look of their own. */
export const LOOKS: readonly string[] = Object.keys(SPELLS);

/** "Hunter's Mark" and "hunters-mark" are the same spell. */
export const indexOf = (name: string): string =>
  name
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const isElement = (name: string | undefined): name is ElementName => name !== undefined && Object.hasOwn(ELEMENTS, name);

/** The look of a spell or a breath by its name or index; `damage` decides where nothing else is known, as for Chromatic Orb. */
export function lookOf(name: string | undefined, damage?: string): Look {
  const index = indexOf(name ?? '');
  const entry: Entry = (Object.hasOwn(SPELLS, index) ? SPELLS[index] : undefined) ?? (isElement(damage) ? damage : 'force');
  const [base, touch]: readonly [ElementName, Touch] = typeof entry === 'string' ? [entry, {}] : entry;
  return { element: base, own: /breath$/.test(index), lob: false, ...ELEMENTS[base], ...touch };
}
