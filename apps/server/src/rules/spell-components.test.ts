import {
  COMPONENT_ITEMS,
  SPELL_MATERIALS,
  applyCombatant,
  castingBlocked,
  characterCombatant,
  characterView,
  focusKinds,
  focusOf,
  forCasting,
  handIn,
  materialOf,
  missingMaterial,
  partyAtRest,
  pickMaterial,
  sheetOf,
  spellsServed,
  turnOptions,
  withComponentUses,
  withUsesOutside,
  type Character,
  type CombatCommand,
  type Combatant,
  type Encounter,
  type InventoryItem,
  type MaterialPart,
} from '@dnd/rules-engine';
import { allEquipment, allSpells, loadSrd } from '@dnd/srd-data';
import { describe, expect, it } from 'vitest';
import { act, arena, code, content, d20s, eventsOf, hero, knowing, monster, poor, type HeroId } from './helpers.ts';

/**
 * The spell components rule: V, O and M are the goals of its plan (the data,
 * the focuses, the priced materials). The hands are in spell-hands.test.ts.
 */

const RULE = { spellComponents: true };
/** The character with exactly these things in its pack. */
const carrying = (character: Character, ...items: Array<string | InventoryItem>): Character => ({
  ...character,
  inventory: items.map((item) => (typeof item === 'string' ? { index: item, count: 1 } : item)),
});
/** The character with nothing left that helps it cast. */
const bare = (character: Character): Character => ({ ...character, inventory: character.inventory.filter((item) => !forCasting(item)) });
const pc = (character: Character, zone = 'near'): Combatant => characterCombatant(character, content, zone, 'party', RULE);
const rest = (...party: Character[]): Encounter => partyAtRest(party, content, undefined, RULE);
const alone = (character: Character): Combatant => Object.values(rest(character).combatants)[0]!;
const cast = (actorId: string, spell: string, more: Partial<Extract<CombatCommand, { type: 'cast' }>> = {}): CombatCommand => ({ type: 'cast', actorId, spell, ...more });

const spells = allSpells().map(({ index }) => content.spell(index)!);
const withMaterial = spells.filter((spell) => spell.components?.includes('M'));
const plain = withMaterial.filter((spell) => !Object.hasOwn(SPELL_MATERIALS, spell.index));
const without = spells.filter((spell) => !spell.components?.includes('M'));
/** What stands between the character and the spell, asked as if the character knew it. */
const barrier = (character: Character, index: string, enc = rest(character)): string | undefined => {
  const c = enc.combatants[character.id]!;
  c.kit!.asks[index] = (content.spell(index)?.components ?? []).join('');
  return castingBlocked(enc, c, { source: 'class', name: index, index, unspoken: true })?.code;
};

describe('what each spell asks for', () => {
  it('V1: every spell is in one class: no material, one without a price, or one with a price or used up', () => {
    expect([spells.length, without.length, plain.length, Object.keys(SPELL_MATERIALS).length]).toEqual([391, 177, 143, 71]);
    expect(Object.keys(SPELL_MATERIALS).filter((index) => !withMaterial.some((spell) => spell.index === index))).toEqual([]);
  });

  it('V2: the materials are those of the rule text, by price, number and what is used up', () => {
    const differs = Object.entries(SPELL_MATERIALS).flatMap(([index, parts]) => {
      const text = content.spell(index)!.material!;
      const prices = [...text.matchAll(/([\d,]+)\+? (?:GP|CP|SP|Copper Pieces)/g)].map((match) => {
        const amount = Number(match[1]!.replaceAll(',', ''));
        return /GP/.test(match[0]) ? amount : /SP/.test(match[0]) ? amount / 10 : amount / 100;
      });
      const mine = parts.map((part) => part.gp);
      const consumed = /consumes/.test(text);
      const right =
        JSON.stringify(prices) === JSON.stringify(mine) &&
        consumed === parts.some((part) => part.spent) &&
        (!/all of which/.test(text) || parts.every((part) => part.spent)) &&
        /for each|for each corpse/.test(text) === parts.some((part) => part.each) &&
        (/\bpair\b/.test(text) ? parts[0]!.count === 2 : /\bfour\b/.test(text) ? parts.at(-1)!.count === 4 : parts.every((part) => part.count === undefined));
      return right ? [] : [`${index}: ${text} / ${JSON.stringify(parts)}`];
    });
    expect(differs).toEqual([]);
    // The part that is spent is the one the words "which the spell consumes" follow.
    expect(SPELL_MATERIALS.clone!.map((part) => part.spent)).toEqual([true, undefined]);
    expect(SPELL_MATERIALS['legend-lore']!.map((part) => part.spent)).toEqual([true, undefined]);
  });

  it('V3: a spell of the rule data with a price in its material, or one that uses it up, has its materials named', () => {
    const priced = withMaterial.filter((spell) => /\d\+? (?:GP|CP|SP)|consume/.test(spell.material!));
    expect(priced.map((spell) => spell.index).filter((index) => !Object.hasOwn(SPELL_MATERIALS, index))).toEqual([]);
    expect(priced).toHaveLength(71);
    // (Detect Thoughts asks for "1 Copper Piece": the coin is the thing itself, and nothing puts a price on it.)
  });

  it('V2: the game has an item for every material, and an item for nothing else', () => {
    const things = Object.entries(SPELL_MATERIALS).flatMap(([spell, parts]) => parts.filter((part) => !['coins', 'weapon', 'melee-weapon'].includes(part.kind)).map((part) => [spell, missingMaterial(part)] as const));
    expect(things.filter(([, need]) => !need.item)).toEqual([]);
    // As many of that item as it says are enough, and one fewer is not.
    for (const [spell, need] of things) {
      const part = SPELL_MATERIALS[spell]!.find((entry) => entry.kind === need.kind)!;
      expect(pickMaterial(part, { [need.item!]: need.count }), spell).toEqual({ [need.item!]: need.count });
      expect(pickMaterial(part, { [need.item!]: need.count - 1 }), spell).toBeUndefined();
    }
    expect(Object.keys(COMPONENT_ITEMS).filter((index) => spellsServed(index).length === 0)).toEqual([]);
  });

  it('V6: every focus and the pouch, each for its own classes', () => {
    const foci = [...allEquipment(), ...loadSrd('magic-items')].map(({ index }) => ({ index, kinds: focusKinds({ index }) })).filter(({ index, kinds }) => kinds.length > 0 || index === 'component-pouch' || index === 'spellbook');
    const of = (kind: string) => foci.filter(({ kinds }) => kinds.includes(kind as never)).map(({ index }) => index).sort();
    const mundane = allEquipment().map(({ index }) => index);
    const shelf = (category: string) => allEquipment().filter((item) => item.categories.includes(category)).map(({ index }) => index).sort();
    expect(of('arcane').filter((index) => mundane.includes(index))).toEqual(shelf('arcane-foci'));
    expect(of('druidic')).toEqual(shelf('druidic-foci'));
    expect(of('holy').filter((index) => !Object.hasOwn(COMPONENT_ITEMS, index))).toEqual(shelf('holy-symbols'));
    expect(of('instrument')).toEqual(shelf('musical-instruments'));
    const magic = foci.filter(({ index }) => !mundane.includes(index));
    expect(magic.every(({ kinds }) => kinds.join() === 'arcane')).toBe(true);
    // Every staff, wand and rod of the rules, and nothing else.
    const rods = loadSrd('magic-items').filter((entry) => ['staffs', 'wands'].includes((entry.equipment_category as { index: string }).index) || (entry.desc as string[])[0]!.startsWith('Rod')).map(({ index }) => index);
    expect(magic.map(({ index }) => index).sort()).toEqual(rods.sort());
  });
});

const CASTERS: Array<[HeroId, string, string]> = [
  ['maren', 'amulet', 'crystal'], ['tavi', 'crystal', 'amulet'], ['aldric', 'emblem', 'orb'], ['nira', 'sprig-of-mistletoe', 'wand'],
  ['melis', 'lute', 'crystal'], ['yaren', 'yew-wand', 'reliquary'], ['kaan', 'orb', 'lyre'], ['zehra', 'wand', 'sprig-of-mistletoe'],
];

/** Zehra without her invocations: her Book of Shadows would be a focus of its own. */
const plainly = (character: Character): Character => (character.build.invocations ? { ...character, build: { ...character.build, invocations: [] } } : character);

describe('focus and pouch', () => {
  it('O1: each spellcasting class casts with its own focus', () => {
    for (const [id, own] of CASTERS) expect(barrier(carrying(hero(id, 3), own), 'web'), id).toBeUndefined();
  });

  it('O2: and not with the focus of another', () => {
    for (const [id, , other] of CASTERS) expect(barrier(carrying(plainly(hero(id, 3)), other), 'web'), id).toBe('no-focus');
  });

  it('O3: a Component Pouch serves every class, and whoever has a spell without one', () => {
    for (const [id] of CASTERS) expect(barrier(carrying(hero(id, 3), 'component-pouch'), 'web'), id).toBeUndefined();
    expect(barrier(carrying(hero('suna-shadow', 3), 'component-pouch'), 'web')).toBeUndefined();
    expect(focusOf({ classId: 'monk' })).toBeUndefined();
  });

  it('O4: with neither, every spell with a plain material is refused, and a starting kit has what it takes', () => {
    const tavi = bare(hero('tavi', 3));
    const enc = rest(tavi);
    expect(plain.filter((spell) => barrier(tavi, spell.index, enc) !== 'no-focus').map((spell) => spell.index)).toEqual([]);
    for (const [id] of CASTERS) expect(barrier(hero(id, 3), 'web'), id).toBeUndefined();
    // The sentence the player reads.
    expect(() => act(rest(bare(knowing(hero('tavi', 3), 'mage-armor'))), cast('tavi', 'mage-armor', { targets: ['tavi'] }))).toThrow('needs a Spellcasting Focus or a Component Pouch, and Tavi has neither');
  });

  it('O5: spells without a material are cast with empty pockets', () => {
    const tavi = bare(hero('tavi', 3));
    const enc = rest(tavi);
    expect(without.filter((spell) => barrier(tavi, spell.index, enc) !== undefined).map((spell) => spell.index)).toEqual([]);
  });

  it('O6: a focus does not stand in for a material with a price; for Bless the Holy Symbol is the material', () => {
    const tavi = carrying(hero('tavi', 3), 'crystal', 'component-pouch');
    const enc = rest(poor(tavi, 99_999));
    // (A character with weapons has what True Strike and its like are cast with, and Gentle Repose takes two coins.)
    const free = ['conjure-barrage', 'conjure-volley', 'gentle-repose', 'steel-wind-strike', 'true-strike'];
    expect(Object.keys(SPELL_MATERIALS).filter((index) => barrier(tavi, index, enc) !== 'no-material').sort()).toEqual(alone(tavi).weapons!.length > 0 ? free : ['gentle-repose']);
    expect(barrier(carrying(hero('maren', 3), 'amulet'), 'bless')).toBeUndefined();
    expect(barrier(carrying(hero('maren', 3), 'component-pouch'), 'bless')).toBe('no-material');
  });

  it('O7: an Eldritch Knight and an Arcane Trickster use an Arcane Focus', () => {
    for (const id of ['lira-eldritch', 'doran-trickster'] as const) {
      expect(barrier(carrying(hero(id, 3), 'orb'), 'web'), id).toBeUndefined();
      expect(barrier(carrying(hero(id, 3), 'amulet'), 'web'), id).toBe('no-focus');
    }
    expect(barrier(carrying(hero('lira', 3), 'orb'), 'web')).toBe('no-focus');
  });

  it('O8: a spellbook is a focus for a Wizard, and each of ten instruments for a Bard', () => {
    expect(barrier(carrying(hero('tavi', 3), 'spellbook'), 'web')).toBeUndefined();
    expect(barrier(carrying(hero('kaan', 3), 'spellbook'), 'web')).toBe('no-focus');
    const instruments = allEquipment().filter((item) => item.categories.includes('musical-instruments')).map(({ index }) => index);
    expect(instruments).toHaveLength(10);
    for (const index of instruments) expect(barrier(carrying(hero('melis', 3), index), 'web'), index).toBeUndefined();
  });

  it('O9: the focuses of Pact of the Blade, Pact of the Tome, College of Valor and Circle of the Stars', () => {
    const pact = (id: string, more = {}): Character => { const zehra = hero('zehra', 3); return carrying({ ...zehra, build: { ...zehra.build, invocations: [{ id, ...more } as never] } }); };
    expect(barrier(pact('pact-of-the-blade', { weapon: 'longsword' }), 'web')).toBeUndefined();
    expect(barrier(pact('pact-of-the-tome', { cantrips: ['guidance', 'light', 'resistance'], rituals: ['alarm', 'identify'] }), 'web')).toBeUndefined();
    expect(barrier(pact('armor-of-shadows'), 'web')).toBe('no-focus');
    expect(barrier(carrying(hero('melis-valor', 3), 'rapier'), 'web')).toBeUndefined();
    expect(barrier(carrying(hero('melis', 3), 'rapier'), 'web')).toBe('no-focus');
    expect(barrier(carrying(hero('yaren-stars', 3)), 'web')).toBeUndefined();
    expect(barrier(carrying(hero('yaren', 3)), 'web')).toBe('no-focus');
  });

  it('O10: a magic staff, wand or rod is an Arcane Focus, and no Holy Symbol', () => {
    for (const index of ['staff-of-fire', 'wand-of-web', 'immovable-rod', 'rod-of-absorption']) {
      expect(barrier(carrying(hero('zehra', 3), index), 'web'), index).toBeUndefined();
      expect(barrier(carrying(hero('maren', 3), index), 'web'), index).toBe('no-focus');
    }
    expect(barrier(carrying(hero('yaren', 3), { index: 'weapon-1', base: 'quarterstaff', count: 1 }), 'web')).toBeUndefined();
  });

  it('O11: a spell from a feat or a species asks for its material too', () => {
    const adept = bare(hero('tavi-adept', 12));
    const bless = sheetOf(adept, content).spells.find((spell) => spell.index === 'bless')!;
    expect(bless.source).toBe('feat');
    expect(castingBlocked(rest(adept), alone(adept), bless)?.code).toBe('no-material');
    const c = alone(adept);
    c.kit!.asks['feather-fall'] = 'VM';
    expect(castingBlocked(rest(adept), c, { source: 'species', name: 'Feather Fall', index: 'feather-fall' })?.code).toBe('no-focus');
  });

  it('O12: what is cast without components asks for none', () => {
    const fire = { source: 'item' as const, name: 'Fireball', index: 'fireball' };
    expect(castingBlocked(rest(bare(hero('tavi', 5))), alone(bare(hero('tavi', 5))), fire)).toBeUndefined();
    // A Spell Scroll.
    const reader = { ...bare(hero('tavi', 5)) };
    reader.inventory = [...reader.inventory, { index: 'spell-scroll', base: 'web', count: 1 }];
    expect(eventsOf(act(arena([pc(reader), monster('goblin-warrior', 'g', 'near')]), cast(reader.id, 'web', { from: 'spell-scroll:web', at: { x: 6, y: 6 } }), d20s([1, 1, 1])).events, 'spell')).toHaveLength(1);
    // Divine Intervention and Wish.
    const maren = poor(bare(hero('maren', 10)));
    const dead = { ...hero('lira', 5), hp: 0, dead: true };
    expect(act(arena([pc(maren), pc(dead), monster('goblin-warrior', 'g', 'far')]), cast('maren', 'revivify', { divine: true, targets: ['lira'] })).encounter.combatants.lira!.dead).toBe(false);
    const wisher = knowing(poor(bare(hero('tavi', 17))), 'wish');
    expect(act(rest(wisher, dead), cast('tavi', 'raise-dead', { wish: true, targets: ['lira'] })).events.some((event) => event.type === 'spell')).toBe(true);
    // Dragon Companion and Fey Reinforcements.
    const free = (id: HeroId, level: number, spell: string, subclassId?: string) => {
      const who = bare(hero(id, level));
      const c = alone(subclassId ? { ...who, build: { ...who.build, subclassId } } : who);
      return castingBlocked(rest(who), c, c.sheet!.spells.find((entry) => entry.index === spell)!)?.code;
    };
    expect(free('kaan', 18, 'summon-dragon')).toBeUndefined();
    expect(free('nira-fey', 11, 'summon-fey')).toBeUndefined();
    expect(free('nira-fey', 9, 'summon-fey')).toBe('no-material');
  });

  it('O12: nor does what a feature casts without them', () => {
    const known = (id: HeroId, level: number, spell: string) => {
      const c = alone(bare(hero(id, level)));
      const entry = c.sheet!.spells.find(({ index }) => index === spell)!;
      return { asks: c.kit!.asks[spell], unspoken: entry.unspoken === true, code: castingBlocked(rest(bare(hero(id, level))), c, entry)?.code };
    };
    // Shadow Arts: Darkness for a Focus Point. Minor Illusion, of the same feature, asks for its bit of fleece.
    expect(known('suna-shadow', 3, 'darkness')).toEqual({ asks: '', unspoken: true, code: undefined });
    expect(known('suna-shadow', 3, 'minor-illusion').code).toBe('no-focus');
    expect(known('lira-psi', 18, 'telekinesis')).toEqual({ asks: '', unspoken: true, code: undefined });
    expect(known('tavi-adept', 8, 'mage-hand')).toMatchObject({ asks: '', unspoken: true });
    expect(known('tavi', 8, 'mage-hand')).toMatchObject({ asks: 'VS', unspoken: false });
    // Psychic Spells: the enchantments and illusions of the Warlock, and nothing else.
    for (const { index, school } of alone(hero('zehra-old-one', 5)).sheet!.spells.filter(({ source }) => source !== 'species' && source !== 'feat')) {
      const free = /enchantment|illusion/i.test(school);
      const letters = (content.spell(index)!.components ?? []).join('');
      expect(known('zehra-old-one', 5, index).asks, index).toBe(free ? letters.replace(/[VS]/g, '') : letters);
      if (free) expect(known('zehra-old-one', 5, index).unspoken, index).toBe(true);
    }
    expect(known('tavi-illusionist', 5, 'minor-illusion')).toMatchObject({ asks: 'SM', unspoken: true });
  });

  it('O13: Subtle Spell and Psionic Sorcery do without a plain material, and not without a priced one', () => {
    const kaan = bare(knowing(hero('kaan', 6), 'web', 'stoneskin'));
    const enc = rest(kaan);
    const c = enc.combatants.kaan!;
    const known = (index: string) => ({ source: 'class' as const, name: index, index });
    c.kit!.asks = { web: 'VSM', stoneskin: 'VSM' };
    expect(castingBlocked(enc, c, known('web'))?.code).toBe('no-focus');
    expect(castingBlocked(enc, c, known('web'), { subtle: true })).toBeUndefined();
    expect(castingBlocked(enc, c, known('stoneskin'), { subtle: true })?.code).toBe('no-material');
  });

  it('O14: the spell closes when the focus is gone, and opens when it is back', () => {
    const tavi = knowing(hero('tavi', 3), 'web');
    const offered = (who: Character) => { const [view] = withUsesOutside([characterView(who, content)], [who], content, RULE); return { casts: view!.casts?.some((entry) => entry.spell === 'mage-armor'), lacking: view!.lacking?.find((entry) => entry.spell === 'mage-armor')?.code }; };
    const armored = knowing(tavi, 'mage-armor');
    expect(offered(armored)).toEqual({ casts: true, lacking: undefined });
    expect(offered(bare(armored))).toEqual({ casts: false, lacking: 'no-focus' });
  });
});

const have = (part: MaterialPart, stock: Record<string, number>, targets?: number) => pickMaterial(part, stock, targets);
const maren = (...items: Array<string | InventoryItem>): Character => poor(carrying(hero('maren', 5), 'amulet', ...items), 10_000);
const fallen = (): Character => ({ ...hero('lira', 5), hp: 0, dead: true });
const fight = (caster: Character): Encounter => arena([pc(caster), pc(fallen()), monster('goblin-warrior', 'g', 'far')]);

describe('priced materials', () => {
  it('M1: a diamond worth 300 GP does for Revivify, and one worth less does not', () => {
    const step = act(fight(maren('diamond-300')), cast('maren', 'revivify', { targets: ['lira'] }));
    expect(step.encounter.combatants.lira!.dead).toBe(false);
    expect(have({ kind: 'diamond', gp: 300 }, { 'diamond-50': 9 })).toBeUndefined();
    expect(have({ kind: 'diamond', gp: 301 }, { 'diamond-300': 1 })).toBeUndefined();
  });

  it('M2: gold does not stand in for it, and the refusal names what is missing', () => {
    const enc = fight(maren());
    expect(turnOptions(enc, 'maren').spells.map((spell) => spell.spell)).not.toContain('revivify');
    expect(turnOptions(enc, 'maren').withheld).toMatchObject({ lacking: expect.arrayContaining([{ spell: 'revivify', name: 'Revivify', level: 3, time: 'action', code: 'no-material', needs: [{ kind: 'diamond', gp: 300, count: 1, item: 'diamond-300' }] }]) });
    expect(turnOptions(enc, 'maren').withheld!.unpaid).toBeUndefined();
    expect(() => act(enc, cast('maren', 'revivify', { targets: ['lira'] }))).toThrow('Revivify needs Material components Maren does not carry: diamond (300 GP)');
  });

  it('M3: of two that would do, the cheaper is used', () => {
    expect(have({ kind: 'diamond', gp: 300 }, { 'diamond-1000': 1, 'diamond-500': 2, 'diamond-300': 1 })).toEqual({ 'diamond-300': 1 });
    const step = act(fight(maren('diamond-1000', 'diamond-500')), cast('maren', 'revivify', { targets: ['lira'] }));
    expect(step.encounter.combatants.maren!.kit!.used).toEqual({ 'diamond-500': 1 });
  });

  it('M4: gems do not add up; dust, incense and ink do', () => {
    expect(have({ kind: 'diamond', gp: 1000 }, { 'diamond-500': 4 })).toBeUndefined();
    expect(have({ kind: 'diamond-dust', gp: 200 }, { 'diamond-dust-25': 4, 'diamond-dust-100': 1 })).toEqual({ 'diamond-dust-25': 4, 'diamond-dust-100': 1 });
    expect(have({ kind: 'incense', gp: 25 }, { 'incense-10': 3 })).toEqual({ 'incense-10': 3 });
    expect(have({ kind: 'incense', gp: 25 }, { 'incense-10': 2 })).toBeUndefined();
    expect(have({ kind: 'ink', gp: 10 }, { ink: 1, 'rare-ink': 1 })).toEqual({ ink: 1 });
    // Nothing more is taken than it needs: the small bags stay when the large one has to be opened anyway.
    expect(have({ kind: 'incense', gp: 100 }, { 'incense-10': 1, 'incense-250': 1 })).toEqual({ 'incense-250': 1 });
    // Any dust of a gem is gem dust, and no other way round.
    expect(have({ kind: 'gem-dust', gp: 5000 }, { 'gem-dust-1000': 4, 'ruby-dust-500': 2 })).toEqual({ 'gem-dust-1000': 4, 'ruby-dust-500': 2 });
    expect(have({ kind: 'ruby-dust', gp: 50 }, { 'gem-dust-1000': 1 })).toBeUndefined();
  });

  it('M5: the diamonds of True Resurrection add up', () => {
    const [part] = SPELL_MATERIALS['true-resurrection']!;
    expect(have(part!, { 'diamond-5000': 5 })).toEqual({ 'diamond-5000': 5 });
    expect(have(part!, { 'diamond-5000': 4 })).toBeUndefined();
  });

  it('M6: what is used up is one fewer, and the purse stays as it is', () => {
    const caster = maren({ index: 'diamond-300', count: 3 });
    const after = act(fight(caster), cast('maren', 'revivify', { targets: ['lira'] })).encounter.combatants.maren!;
    const back = applyCombatant(caster, after);
    expect(back.inventory).toEqual([{ index: 'amulet', count: 1 }, { index: 'diamond-300', count: 2 }]);
    expect(back.gp).toBe(10_000);
    // The last one leaves no empty line in the pack.
    const last = maren('diamond-300');
    expect(applyCombatant(last, act(fight(last), cast('maren', 'revivify', { targets: ['lira'] })).encounter.combatants.maren!).inventory).toEqual([{ index: 'amulet', count: 1 }]);
  });

  it('M7: what is not used up is there after ten castings', () => {
    let tavi = carrying(knowing(hero('tavi', 5), 'identify'), 'pearl', 'spellbook');
    for (let n = 0; n < 10; n += 1) tavi = applyCombatant(tavi, act(rest(tavi), cast('tavi', 'identify', { free: true })).encounter.combatants.tavi!);
    expect(tavi.inventory).toEqual([{ index: 'pearl', count: 1 }, { index: 'spellbook', count: 1 }]);
  });

  it('M8: of the materials of Clone and Legend Lore only the consumed one goes', () => {
    const used = (level: number, spell: string, ...items: Array<string | InventoryItem>) => act(rest(carrying(knowing(hero('tavi', level), spell), 'spellbook', ...items)), cast('tavi', spell)).encounter.combatants.tavi!.kit!.used;
    expect(used(15, 'clone', 'diamond-1000', 'sealable-vessel')).toEqual({ 'diamond-1000': 1 });
    expect(used(9, 'legend-lore', 'incense-250', { index: 'ivory-strip', count: 4 })).toEqual({ 'incense-250': 1 });
    expect(() => used(9, 'legend-lore', 'incense-250', { index: 'ivory-strip', count: 3 })).toThrow('4 x ivory-strip (50 GP)');
  });

  it('M9: Astral Projection and Create Undead ask for a material for each target', () => {
    const traveller = (count: number) => carrying(knowing(hero('tavi', 17), 'astral-projection'), 'spellbook', { index: 'jacinth', count }, { index: 'silver-bar', count });
    const go = (count: number) => act(rest(traveller(count), hero('lira', 5)), cast('tavi', 'astral-projection', { targets: ['lira'] }));
    expect(go(2).encounter.combatants.tavi!.kit!.used).toEqual({ jacinth: 2, 'silver-bar': 2 });
    expect(() => go(1)).toThrow('2 x jacinth');
    const [onyx] = SPELL_MATERIALS['create-undead']!;
    expect(have(onyx!, { 'black-onyx': 2 }, 3)).toBeUndefined();
    expect(have(onyx!, { 'black-onyx': 3 }, 3)).toEqual({ 'black-onyx': 3 });
  });

  it('M10: a refused command uses nothing up', () => {
    const enc = fight(maren('diamond-300'));
    const refused = (command: CombatCommand, at = enc) => { const before = JSON.stringify(at); const why = code(() => act(at, command)); expect(JSON.stringify(at)).toBe(before); return why; };
    expect(refused(cast('maren', 'revivify', { targets: ['g'] }))).toBeDefined();
    const spent = structuredClone(enc);
    spent.combatants.maren!.slots = [0, 0, 0];
    expect(refused(cast('maren', 'revivify', { targets: ['lira'] }), spent)).toBe('no-slot');
    const far = structuredClone(enc);
    far.combatants.lira!.at = { x: 18, y: 12 };
    expect(refused(cast('maren', 'revivify', { targets: ['lira'] }), far)).toBeDefined();
  });

  it('M11: a spell that is countered keeps its material', () => {
    const caster = pc(maren('diamond-300'));
    const foe = characterCombatant(knowing(hero('zehra', 5), 'counterspell'), content, 'near', 'enemy');
    const enc = arena([caster, pc(fallen()), foe]);
    enc.combatants.zehra!.settings = { ...enc.combatants.zehra!.settings, counterspell: 'auto' } as never;
    const step = act(enc, cast('maren', 'revivify', { targets: ['lira'] }), d20s([1, 1, 1]));
    expect(eventsOf(step.events, 'spell').map((event) => event.spell)).toContain('counterspell');
    expect(step.encounter.combatants.lira!.dead).toBe(true);
    expect(step.encounter.combatants.maren!.kit!.used).toBeUndefined();
  });

  it('M12: a Ritual asks for its material and uses it up', () => {
    const ritual = (...items: Array<string | InventoryItem>) => act(rest(carrying(knowing(hero('tavi', 3), 'find-familiar'), 'spellbook', ...items)), cast('tavi', 'find-familiar', { free: true, choice: 'cat' }));
    expect(ritual('incense-10').encounter.combatants.tavi!.kit!.used).toEqual({ 'incense-10': 1 });
    expect(() => ritual()).toThrow('incense (10 GP in all)');
  });

  it('M13: a spell at work asks for nothing again', () => {
    const yaren = bare(hero('yaren', 5));
    const c = alone(yaren);
    c.kit!.asks['call-lightning'] = 'VSM';
    const known = { source: 'class' as const, name: 'Moonbeam', index: 'call-lightning' };
    expect(castingBlocked(rest(yaren), c, known)?.code).toBe('no-focus');
    expect(castingBlocked(rest(yaren), c, { ...known, again: true })).toBeUndefined();
  });

  it('M14 and M15: what is handed over in a fight can be used in it, and what is used is gone after it', () => {
    const caster = maren();
    const enc = fight(caster);
    handIn(enc.combatants.maren!, [{ index: 'diamond-300', count: 2 }]);
    const given = { ...caster, inventory: [...caster.inventory, { index: 'diamond-300', count: 2 }] };
    const after = act(enc, cast('maren', 'revivify', { targets: ['lira'] })).encounter.combatants.maren!;
    expect(applyCombatant(given, after).inventory).toEqual([{ index: 'amulet', count: 1 }, { index: 'diamond-300', count: 1 }]);
  });

  it('M14: Holy Water is counted once, whether it is thrown or cast with', () => {
    const caster = maren({ index: 'holy-water', count: 2 });
    const cleric = knowing(caster, 'protection-from-evil-and-good');
    const after = act(fight(cleric), cast('maren', 'protection-from-evil-and-good', { targets: ['maren'] })).encounter.combatants.maren!;
    expect(applyCombatant(cleric, after).inventory).toContainEqual({ index: 'holy-water', count: 1 });
  });

  it('M2: Gentle Repose takes its two Copper Pieces from the purse', () => {
    const cleric = knowing(maren(), 'gentle-repose');
    const after = act(rest(cleric, fallen()), cast('maren', 'gentle-repose', { targets: ['lira'] })).encounter.combatants.maren!;
    expect(after.gp).toBe(9999.98);
    expect(() => act(rest(poor(cleric), fallen()), cast('maren', 'gentle-repose', { targets: ['lira'] }))).toThrow('coins');
  });
});

describe('the screens and the table without the rule', () => {
  it('U5: a thing in the bag says what it is good for, for the one who carries it', () => {
    const casting = (who: Character, index: string) => withComponentUses([characterView(who, content)], content)[0]!.inventory.find((item) => item.index === index)!.casting;
    const cleric = maren('crystal', 'diamond-300', 'component-pouch');
    expect(casting(cleric, 'amulet')).toEqual({ focus: true, spells: ['bless'], own: expect.any(Array) });
    expect(casting(cleric, 'crystal')).toBeUndefined();
    expect(casting(cleric, 'component-pouch')).toEqual({ focus: true });
    expect(casting(cleric, 'diamond-300')).toEqual({ spells: expect.arrayContaining(['revivify', 'chromatic-orb']), own: ['revivify'] });
    expect(casting(carrying(hero('lira', 5), 'crystal'), 'crystal')).toBeUndefined();
  });

  it('R3 and R14: without the rule a fight holds nothing of it, and with it a monster holds nothing either', () => {
    const off = arena([characterCombatant(maren('diamond-300'), content, 'near'), monster('mage', 'm', 'far')]);
    expect(Object.keys(off.combatants.maren!)).not.toContain('kit');
    expect(JSON.stringify(turnOptions(off, 'maren'))).not.toContain('lacking');
    const on = arena([pc(maren('diamond-300')), monster('mage', 'm', 'far')]);
    expect(on.combatants.m!.kit).toBeUndefined();
    expect(materialOf('rope')).toBeUndefined();
  });

  it('R5: without the rule a character with an empty pack casts every spell without a price', () => {
    for (const [id] of CASTERS) {
      const who = poor({ ...hero(id, 9), inventory: [] });
      const enc = partyAtRest([who], content);
      const c = enc.combatants[who.id]!;
      expect(c.sheet!.spells.filter((spell) => !spell.components && castingBlocked(enc, c, spell)).map((spell) => spell.index), id).toEqual([]);
    }
  });
});
