import { ABILITY_NAMES, TOLD_ITEMS, itemIndex, itemUse, parseDice } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { findArmor, findWeapon } from './equipment.ts';
import { ruleText } from './language.ts';
import { MAGIC_ITEMS, findMagicItem } from './magic-items.ts';
import { allMonsters } from './monsters.ts';
import { findSrd, loadSrd, type SrdEntry } from './raw.ts';
import { findSpell } from './spells.ts';

const entries = loadSrd('magic-items');
const typeOf = (entry: SrdEntry): string => String((entry.desc as string[])[0]);

describe('magic items for the rules engine', () => {
  it('reads every item of the rule data, and none of the entries that only gather variants', () => {
    const parents = entries.filter((entry) => (entry.variants as unknown[]).length > 0).map((entry) => entry.index);
    expect(parents).toEqual(expect.arrayContaining(['ammunition', 'armor', 'horn-of-valhalla', 'shield', 'wand-of-the-war-mage', 'weapon', 'ring-of-resistance', 'ioun-stone']));
    expect(parents).toHaveLength(6 + 13);
    for (const entry of entries) expect(findMagicItem(entry.index) === undefined, entry.index).toBe(parents.includes(entry.index));
    expect(findMagicItem('longsword')).toBeUndefined();
  });

  it('knows what plain weapon or armor each magic one is made from', () => {
    for (const entry of entries) {
      const item = findMagicItem(entry.index);
      if (!item || !/^(Weapon|Armor) /.test(typeOf(entry)) || /Ammunition|\((Rare|Uncommon|Very Rare)\)/.test(typeOf(entry))) continue;
      expect(item.bases?.length, entry.index).toBeGreaterThan(0);
      const plain = item.slot === 'weapon' ? findWeapon : findArmor;
      for (const base of item.bases!) expect(plain(base), `${entry.index}: ${base}`).toBeDefined();
      // Every name in the brackets was found.
      const listed = /\(([^)]*)\)/.exec(typeOf(entry))![1]!;
      if (!listed.startsWith('Any')) expect(item.bases!.length, entry.index).toBe(listed.split(/,\s*(?:or\s+)?|\s+or\s+/).length);
    }
    expect(findMagicItem('weapon-1')!.bases).toContain('longbow');
    expect(findMagicItem('flame-tongue')!.bases).not.toContain('longbow');
    expect(findMagicItem('adamantine-armor')!.bases).toEqual(expect.not.arrayContaining(['hide-armor', 'leather-armor']));
    expect(findMagicItem('trident-of-fish-command')!.bases).toEqual(['trident']);
    expect(findMagicItem('staff-of-striking')).toMatchObject({ slot: 'held', bases: ['quarterstaff'] });
  });

  it('knows where each item sits', () => {
    const slot = (index: string) => findMagicItem(index)!.slot;
    expect(['shield-1', 'armor-1', 'weapon-1', 'ring-of-protection', 'wand-of-magic-missiles'].map(slot)).toEqual(['shield', 'armor', 'weapon', 'ring', 'held']);
    expect(['cloak-of-protection', 'wings-of-flying', 'robe-of-stars', 'winged-boots', 'boots-of-elvenkind'].map(slot)).toEqual(['cloak', 'cloak', 'body', 'boots', 'boots']);
    expect(['headband-of-intellect', 'goggles-of-night', 'bracers-of-archery', 'periapt-of-wound-closure', 'belt-of-dwarvenkind'].map(slot)).toEqual(['head', 'head', 'hands', 'neck', 'waist']);
    expect(['bag-of-holding', 'stone-of-good-luck-luckstone', 'bag-of-beans', 'ammunition-1'].map(slot)).toEqual(['none', 'none', 'none', 'none']);
  });

  it('splits an item that comes in several kinds into one entry for each', () => {
    const variants = entries.filter((entry) => entry.variant === true);
    expect(new Set(entries.map((entry) => entry.index)).size).toBe(entries.length);
    expect(new Set(variants.map((entry) => entry.name)).size).toBe(variants.length);
    for (const entry of variants) {
      expect(JSON.stringify(entry), entry.index).not.toMatch(/undefined|[{]\w+[}]/);
      expect((entry.rarity as { name: string }).name, entry.index).toMatch(/^(Uncommon|Rare|Very Rare|Legendary)( \(\+\d\))?$/);
    }
    const entry = (index: string) => findSrd('magic-items', index)!;
    expect(entry('belt-of-giant-strength-hill')).toMatchObject({ name: 'Belt of Hill Giant Strength', rarity: { name: 'Rare' }, attunement: true });
    expect(String(entry('belt-of-giant-strength-storm').desc)).toContain('your Strength is 29');
    expect(String(entry('dragon-scale-mail-white').desc)).toContain('Resistance to Cold damage');
    expect(findMagicItem('armor-of-resistance-fire')).toMatchObject({ slot: 'armor', rarity: 'rare', attunement: true });
    expect(findMagicItem('armor-of-resistance-fire')!.bases).toContain('chain-mail');
    expect(findMagicItem('ioun-stone-greater-absorption')).toMatchObject({ rarity: 'legendary', attunement: true });
    expect((entry('dragon-scale-mail').variants as unknown[]).length).toBe(10);
  });

  it('reads who an item binds to, and what a staff or a rod is wielded as', () => {
    const bond = (index: string) => findMagicItem(index)!.attunement;
    expect(bond('holy-avenger')).toEqual({ classes: ['paladin'] });
    expect(bond('staff-of-fire')).toEqual({ classes: ['wizard', 'druid', 'sorcerer', 'warlock'] });
    expect(bond('wand-of-fireballs')).toEqual({ caster: true });
    expect(bond('ring-of-protection')).toBe(true);
    expect(bond('boots-of-elvenkind')).toBeUndefined();
    expect(findMagicItem('staff-of-striking')).toMatchObject({ slot: 'held', bases: ['quarterstaff'], weapon: { bonus: 3 } });
    expect(findMagicItem('rod-of-lordly-might')).toMatchObject({ slot: 'held', bases: ['mace'], weapon: { bonus: 3 } });
    expect(findMagicItem('staff-of-healing')!.bases).toBeUndefined();
  });

  it('gives a magic weapon riders the engine can read, and reads the bond a species opens', () => {
    const types = new Set(allMonsters().map((monster) => monster.type));
    for (const [index, { weapon }] of Object.entries(MAGIC_ITEMS)) {
      if (!weapon) continue;
      // What is written for a weapon belongs to an item that is one.
      expect(findMagicItem(index)!.bases?.length, index).toBeGreaterThan(0);
      for (const rider of weapon.riders ?? []) {
        expect(rider.extra ?? rider.damage ?? rider.conditions ?? rider.marks ?? rider.slays, `${index} does something`).toBeDefined();
        for (const roll of [...(rider.extra ? [rider.extra] : []), ...(rider.damage ?? [])]) expect(() => parseDice(roll.dice), `${index}: ${roll.dice}`).not.toThrow();
        // "Frightened on a success" needs a save to succeed on, and so does a mark that a later save ends.
        if (rider.saved || rider.marks?.some((mark) => mark.repeat)) expect(rider.save, index).toBeDefined();
      }
      const named = [...(weapon.versus?.types ?? []), ...(weapon.riders ?? []).flatMap((rider) => [...(rider.types ?? []), ...(rider.notTypes ?? [])])];
      for (const type of named) expect(types.has(type), `${index}: ${type}`).toBe(true);
      if (weapon.properties?.includes('thrown')) expect(weapon.range, index).toBeDefined();
    }
    expect(findMagicItem('dwarven-thrower')!.attunement).toEqual({ species: ['dwarf'], orWith: 'belt-of-dwarvenkind' });
    expect(findMagicItem('belt-of-dwarvenkind')).toBeDefined();
  });

  it('gives an item the charges and the spells its text gives it', () => {
    const textOf = (index: string): string => (findSrd('magic-items', index)!.desc as string[]).join(' ').replace(/[*_]/g, '');
    // Where the text counts in words, or in something other than charges.
    const worded: Readonly<Record<string, RegExp>> = {
      'robe-of-stars': /Six stars.*1d6 removed stars reappear/,
      'ring-of-three-wishes': /1 of its 3 charges/,
      'necklace-of-fireballs': /1d6 \+ 3 beads.*maximum 12d6/,
      'gem-of-brightness': /has 50 charges.*all of the gem's charges are expended/,
      'nine-lives-stealer': /has 1d8 \+ 1 charges.*loses 1 charge if the creature is slain/,
      'chime-of-opening': /can be used 10 times.*After the tenth time, it cracks/,
      ...Object.fromEntries(['air', 'earth', 'fire', 'water'].map((element) => [`elemental-gem-${element}`, /break this gem.*the gem ceases to be magical/])),
    };
    let casting = 0;
    for (const [index, { charges, casts, powers, weapon }] of Object.entries(MAGIC_ITEMS)) {
      const riders = (weapon?.riders ?? []).filter((rider) => rider.paid || rider.spends);
      if (!charges && !casts && riders.length === 0) continue;
      if (casts) casting += 1;
      // Charges are there to be spent on something: a spell, a power, or what a weapon does on a hit.
      expect((casts ?? []).some((cast) => cast.charges) || (powers ?? []).some((power) => power.charges) || riders.length > 0, index).toBe(charges !== undefined);
      for (const { paid, extra } of riders) {
        if (!paid) continue;
        expect(paid.most % paid.each, index).toBe(0);
        expect(charges!.max, index).toBeGreaterThanOrEqual(paid.most);
        expect(textOf(index), index).toContain(`${extra!.dice} ${extra!.type!.charAt(0).toUpperCase()}${extra!.type!.slice(1)} damage`);
      }
      const text = textOf(index);
      if (charges) {
        if (worded[index]) expect(text, index).toMatch(worded[index]!);
        else {
          expect(text, index).toMatch(new RegExp(`\\b${charges.max} charges`));
          const regain = charges.regain === undefined ? 'all' : charges.regain.replace('+', ' \\+ ');
          expect(text, index).toMatch(new RegExp(`regains? ${regain} expended charges?`));
        }
        if (charges.regain && charges.regain !== '0') expect(() => parseDice(charges.regain!), index).not.toThrow();
      }
      for (const cast of casts ?? []) {
        const spell = findSpell(cast.spell);
        expect(spell, `${index}: ${cast.spell}`).toBeDefined();
        expect(text, `${index}: ${cast.spell}`).toContain(spell!.name);
        if (cast.dc !== undefined) expect(text, `${index}: DC`).toMatch(new RegExp(`DC ${cast.dc}\\b`));
        // A casting is paid with charges the item has, or counted by the day: never both.
        if (cast.charges) expect(charges?.max ?? 0, index).toBeGreaterThanOrEqual(cast.upTo ?? cast.charges);
        if (cast.upTo !== undefined) expect(cast.upTo, index).toBeGreaterThan(cast.charges ?? 0);
        if (cast.daily !== undefined) expect(cast.charges, index).toBeUndefined();
        if (cast.level !== undefined) expect(cast.level, index).toBeGreaterThanOrEqual(spell!.level);
      }
    }
    expect(casting).toBeGreaterThanOrEqual(40);
  });

  it('lets an item hold as many levels of spells as its text says', () => {
    const textOf = (index: string): string => (findSrd('magic-items', index)!.desc as string[]).join(' ');
    const storing = Object.entries(MAGIC_ITEMS).filter(([, def]) => def.stores !== undefined);
    expect(storing.map(([index]) => index).sort()).toEqual(['ioun-stone-reserve', 'ring-of-spell-storing']);
    for (const [index, def] of storing) expect(textOf(index), index).toMatch(new RegExp(`stores? up to ${def.stores} levels`));
  });

  it('gives an item the powers its text gives it: the save, the damage, and what they cost', () => {
    const textOf = (index: string): string => (findSrd('magic-items', index)!.desc as string[]).join(' ').replace(/[*_]/g, '');
    const named = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);
    let powered = 0;
    for (const [index, { charges, powers }] of Object.entries(MAGIC_ITEMS)) {
      if (!powers) continue;
      powered += 1;
      const text = textOf(index);
      expect(new Set(powers.map((power) => power.id)).size, index).toBe(powers.length);
      for (const power of powers) {
        // Paid with charges the item has, or counted by the day: never both.
        if (power.charges) expect(charges?.max ?? 0, index).toBeGreaterThanOrEqual(power.charges);
        if (power.daily !== undefined) expect(power.charges, index).toBeUndefined();
        expect(power.when !== undefined, index).toBe(power.time === 'reaction');
        expect(power.action !== undefined || power.self !== undefined || power.when !== undefined, index).toBe(true);
        const { action, self } = power;
        if (action?.save) expect(text, index).toMatch(new RegExp(`DC ${action.save.dc} ${ABILITY_NAMES[action.save.ability]} saving throw`));
        for (const roll of action?.damage ?? []) expect(text, index).toContain(`${roll.dice} ${named(roll.type)} damage`);
        for (const effect of action?.effects ?? []) for (const condition of effect.conditions ?? []) expect(text, index).toContain(`${named(condition.id)} condition`);
        if (action?.target.shape) expect(text, index).toMatch(new RegExp(`${action.target.shape.feet}[- ]f(?:oo|ee)t`));
        else if (action) expect(text, index).toContain(`within ${action.target.range} feet`);
        if (self?.fly !== undefined) expect(text, index).toContain(`Fly Speed of ${self.fly} feet`);
        if (self?.invisible) expect(text, index).toContain('Invisible condition');
        if (self?.slot !== undefined) expect(text, index).toContain(`level ${self.slot} or lower`);
      }
    }
    expect(powered).toBeGreaterThanOrEqual(13);
  });

  it('writes mechanics only for items the rule data has', () => {
    for (const index of Object.keys(MAGIC_ITEMS)) expect(findMagicItem(index), index).toBeDefined();
  });

  it('leaves no magic item unmarked: each has rules in the table, is used up like a potion, or is told in the story', () => {
    const items = entries.map((entry) => String(entry.index)).filter((index) => findMagicItem(index));
    expect(items.length).toBeGreaterThanOrEqual(349);
    const unmarked = items.filter((index) => !MAGIC_ITEMS[index] && !itemUse(itemIndex(index)));
    expect(unmarked).toEqual([]);
    // What is told in the story says so, and has nothing else in its entry unless the rules play a part of it.
    const partly = Object.entries(MAGIC_ITEMS).filter(([, def]) => def.narrative && Object.keys(def).length > 1).map(([index]) => index);
    expect(partly.sort()).toEqual(['dancing-sword', 'oathbow', 'ring-of-spell-turning', 'shield-of-missile-attraction']);
    // A potion the rules use up and leave to the story is marked on both sides.
    for (const index of TOLD_ITEMS) expect(MAGIC_ITEMS[index]?.narrative, index).toBe(true);
    // Every item has its text in both languages, so that nothing told in the story is told from nothing.
    for (const index of items) {
      expect(ruleText('magic-items', index, 'en'), index).toBeTruthy();
      expect(ruleText('magic-items', index, 'tr'), index).toBeTruthy();
    }
  });

  it('counts what a use costs for the powers the story tells of', () => {
    const told = Object.entries(MAGIC_ITEMS).flatMap(([index, def]) => (def.powers ?? []).filter((power) => power.self?.told).map((power) => [index, def, power] as const));
    expect(told.length).toBeGreaterThanOrEqual(8);
    // A power with nothing to count is no more than saying so at the table: those items are told outright.
    for (const [index, , power] of told) expect(power.charges !== undefined || power.daily !== undefined, index).toBe(true);
  });
});
