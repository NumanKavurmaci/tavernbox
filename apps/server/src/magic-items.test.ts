import { fixedRng, seededRng, type Rng } from '@dnd/rules-engine';
import { asOthersSee, CombatCommandSchema, DEFAULT_TABLE_SETTINGS, type GameEvent, type TableSettings } from '@dnd/shared';
import { describe, expect, it } from 'vitest';
import { EventLog } from './event-log.ts';
import { Game } from './game.ts';
import { buildSystemPrompt } from './gm/prompt.ts';
import { unsavedParty } from './party-save.ts';
import { hero, type HeroId } from './rules/helpers.ts';
import { GameStore } from './store.ts';
import { loadSrd, srdContent } from '@dnd/srd-data';

/**
 * Magic items at the table: how the GM hands them out, how a player puts
 * them on and attunes to them, and what the table's rule for Attunement
 * changes. The rules themselves are in rules/magic-items.test.ts.
 */

function table(heroes: Array<[HeroId, number]>, settings: Partial<TableSettings> = {}, rng: Rng = seededRng(2)) {
  const save = unsavedParty();
  const log = new EventLog(save);
  const game = new Game({ log, rng, store: new GameStore(save), language: 'en' });
  game.changeSettings({ ...DEFAULT_TABLE_SETTINGS, ...settings });
  const events: GameEvent[] = [];
  log.subscribe((event) => events.push(event));
  for (const [id, level] of heroes) game.createCharacter(hero(id, level).build);
  const lines = () => events.flatMap((event) => (event.type === 'character' ? [event.text] : []));
  const view = (id: string) => game.views().find((entry) => entry.id === id)!;
  const bagged = (id: string, key: string) => view(id).inventory.find((item) => item.key === key)!;
  const checks = () => events.filter((event) => event.type === 'ability_check');
  return { game, lines, view, bagged, events: checks };
}

describe('magic items at the table', () => {
  it('reach a character as the piece they are made from: named by the GM, or the kind the character fights in', () => {
    const { game, bagged, lines } = table([['aldric', 5], ['tavi', 5]]);
    expect(game.giveItems('aldric', [{ index: 'weapon-1', count: 1, base: 'warhammer' }])).toBe('Aldric received: 1 x Warhammer +1.');
    // Left to the rules, it is a weapon Aldric already carries.
    game.giveItems('aldric', [{ index: 'weapon-2', count: 1 }, { index: 'armor-1', count: 1 }, { index: 'cloak-of-protection', count: 1 }]);
    expect(bagged('aldric', 'weapon-2:longsword')).toMatchObject({ name: 'Longsword +2', magic: { summary: ['Attack and damage rolls +2'] } });
    expect(bagged('aldric', 'armor-1:chain-mail')).toMatchObject({ name: 'Chain Mail +1', wear: 'armor' });
    expect(lines().at(-1)).toBe('Aldric received: 1 x Longsword +2, 1 x Chain Mail +1, 1 x Cloak of Protection.');
    expect(() => game.giveItems('aldric', [{ index: 'flame-tongue', count: 1, base: 'longbow' }])).toThrow('Flame Tongue cannot be made from "longbow": choose one of');
    expect(() => game.giveItems('aldric', [{ index: 'cloak-of-protection', count: 1, base: 'longsword' }])).toThrow('"cloak-of-protection" is not made from another piece');
    // Tavi wears no armor: the rules cannot guess what suit that would be.
    expect(() => game.giveItems('tavi', [{ index: 'armor-1', count: 1 }])).toThrow('Armor +1 is made from a plain piece: say which in "base" (breastplate, chain-mail');
  });

  it('come one kind at a time when an item is a family of them: the GM names the kind, and a find offers one', () => {
    // d20 20 and then 2: an uncommon find. Three families are drawn (the 1st, 2nd and 3rd of what is left), then a kind for each that has several, and a last die that is no 1 leaves the Spell Scroll out.
    const { game } = table([['aldric', 5]], {}, fixedRng([20, 2, 1, 2, 3, 1, 2]));
    expect(() => game.giveItems('aldric', [{ index: 'ring-of-resistance', count: 1 }])).toThrow('"ring-of-resistance" comes in several kinds: give one of ring-of-resistance-acid, ring-of-resistance-cold, ');
    expect(game.giveItems('aldric', [{ index: 'ring-of-resistance-fire', count: 1 }])).toBe('Aldric received: 1 x Ring of Fire Resistance.');
    // The plain Shield shares its index with the family of magic shields, and is a shield still.
    expect(game.giveItems('aldric', [{ index: 'shield', count: 1 }])).toBe('Aldric received: 1 x Shield.');
    game.findItem('aldric', 'a ring', 'the cellar');
    const offers = game.pendingFinds[0]!.offers!;
    expect(offers).toHaveLength(3);
    // Every offer is an item of that rarity, and no family is offered twice.
    const family = (index: string): string => loadSrd('magic-items').find((entry) => (entry.variants as Array<{ index: string }>).some((kind) => kind.index === index))?.index ?? index;
    expect(offers.map((index) => srdContent().magicItem!(index)?.rarity)).toEqual(['uncommon', 'uncommon', 'uncommon']);
    expect(new Set(offers.map(family)).size).toBe(3);
    expect(offers).toEqual(['adamantine-armor', 'amulet-of-proof-against-detection-and-location', 'bag-of-tricks-gray']);
    // Armor that is found is a suit the finder can use: Aldric wears Chain Mail.
    expect(game.takeFind('aldric', game.pendingFinds[0]!.id, { index: 'adamantine-armor' })).toBe('Aldric received: 1 x Adamantine Armor (Chain Mail).');
  });

  it('never give a reward by halves: armor whose make the scenario leaves open is the kind a companion wears, or the first there is', () => {
    const xp = (game: Game, id: string) => game.character(id).xp;
    // Tavi wears no armor and keeps the reward; Aldric beside her wears Chain Mail.
    const pair = table([['tavi', 9], ['aldric', 9]]);
    pair.game.startScenario('price-of-iron');
    const before = xp(pair.game, 'tavi');
    expect(pair.game.grantReward('kor-meselesi')).toContain('Tavi received: 1 x Chain Mail of Fire Resistance.');
    expect(xp(pair.game, 'tavi')).toBe(before + 7000);
    expect(pair.game.grantReward('kor-meselesi')).toMatch(/already given/);
    expect(xp(pair.game, 'tavi')).toBe(before + 7000);
    // Alone, nobody's kit says anything: the reward is still given, once.
    const alone = table([['tavi', 9]]);
    alone.game.startScenario('price-of-iron');
    const start = xp(alone.game, 'tavi');
    alone.game.grantReward('kor-meselesi');
    expect(alone.view('tavi').inventory.some((item) => item.index === 'armor-of-resistance-fire' && item.base !== undefined)).toBe(true);
    expect(xp(alone.game, 'tavi')).toBe(start + 7000);
  });

  it('are put on and attuned to by the player, and the bond forms over the next Short Rest', () => {
    const { game, view, bagged, lines } = table([['maren', 5]]);
    game.giveItems('maren', [{ index: 'cloak-of-protection', count: 1 }, { index: 'shield-1', count: 1 }]);
    const plain = view('maren').armorClass;
    game.equip('maren', { item: 'shield-1', on: true });
    expect(view('maren')).toMatchObject({ armorClass: plain + 1, equipped: { shield: true, worn: ['shield-1'] } });
    expect(lines().at(-1)).toBe(`Maren changed equipment: AC ${plain + 1}.`);
    game.equip('maren', { item: 'cloak-of-protection', on: true });
    game.attune('maren', 'cloak-of-protection', true);
    expect(lines().at(-1)).toBe('Maren began to attune to Cloak of Protection: the next Short Rest completes it.');
    expect(view('maren')).toMatchObject({ armorClass: plain + 1, attunement: { attuned: [], forming: ['cloak-of-protection'] } });
    expect(buildSystemPrompt(game)).toContain('  Magic items in use: Shield +1.');
    const rest = game.shortRest();
    expect(rest[0]).toContain('attuned to: Cloak of Protection');
    expect(view('maren')).toMatchObject({ armorClass: plain + 2, attunement: { attuned: ['cloak-of-protection'], forming: [] } });
    expect(bagged('maren', 'cloak-of-protection')).toMatchObject({ on: true, magic: { attunement: 'attuned', active: true } });
    expect(buildSystemPrompt(game)).toContain('  Magic items in use: Cloak of Protection, Shield +1.');
    game.attune('maren', 'cloak-of-protection', false);
    expect(lines().at(-1)).toBe('Maren ended the Attunement to Cloak of Protection.');
    expect(view('maren').armorClass).toBe(plain + 1);
    game.equip('maren', { item: 'shield-1', on: false });
    game.equip('maren', { item: 'cloak-of-protection', on: false });
    expect(buildSystemPrompt(game)).not.toContain('Magic items in use');
  });

  it('bind at once at a table that plays Attunement so, and never in a fight', () => {
    const { game, view, lines } = table([['maren', 5]], { attunement: 'anytime' });
    game.giveItems('maren', [{ index: 'stone-of-good-luck-luckstone', count: 1 }, { index: 'ring-of-protection', count: 1 }]);
    game.attune('maren', 'stone-of-good-luck-luckstone', true);
    expect(lines().at(-1)).toBe('Maren is now attuned to Stone of Good Luck (Luckstone).');
    expect(view('maren').attunement).toMatchObject({ attuned: ['stone-of-good-luck-luckstone'], forming: [] });
    const fight = game.startCombat({ monsters: [{ monster: 'goblin-warrior', count: 1 }] });
    expect(() => game.attune('maren', 'ring-of-protection', true)).toThrow('Attunement');
    expect(() => game.equip('maren', { item: 'ring-of-protection', on: true })).toThrow('Changing armor');
    expect(fight.lines.length).toBeGreaterThan(0);
  });

  it('change hands with the piece they are made from, and the bond stays behind', () => {
    const { game, view } = table([['aldric', 5], ['lira', 5]], { attunement: 'anytime' });
    game.giveItems('aldric', [{ index: 'weapon-1', count: 1, base: 'greatsword' }, { index: 'cloak-of-protection', count: 1 }]);
    game.equip('aldric', { item: 'cloak-of-protection', on: true });
    game.attune('aldric', 'cloak-of-protection', true);
    // The GM names the item; whose pack it leaves says what it is made from.
    expect(game.giveItems('lira', [{ index: 'weapon-1', count: 1 }, { index: 'cloak-of-protection', count: 1 }], 0, 'aldric')).toBe('Aldric handed Lira: 1 x Greatsword +1, 1 x Cloak of Protection.');
    expect(view('lira').inventory.map((item) => item.key)).toEqual(expect.arrayContaining(['weapon-1:greatsword', 'cloak-of-protection']));
    expect(view('aldric')).toMatchObject({ equipped: { worn: [] }, attunement: { attuned: [] } });
    expect(view('lira').attunement.attuned).toEqual([]);
  });

  it('cast their spells for the one who holds them, with the charges told to that player alone', () => {
    const { game, view, lines } = table([['maren', 5], ['lira', 5]], { attunement: 'anytime' }, fixedRng(Array<number>(12).fill(1)));
    game.giveItems('maren', [{ index: 'staff-of-healing', count: 1 }]);
    game.attune('maren', 'staff-of-healing', true);
    game.damage('lira', 9, 'a fall');
    const slots = view('maren').slots;
    expect(view('maren').itemCasts![0]).toMatchObject({ spell: 'cure-wounds', slotLevels: [1, 2, 3, 4], targets: { useful: ['lira'] }, from: { key: 'staff-of-healing', name: 'Staff of Healing', charges: { left: 10, cost: 1 } } });
    // Unaimed, it goes to the one who needs it, as the caster's own spell would.
    const report = game.command({ type: 'cast', actorId: 'maren', spell: 'cure-wounds', from: 'staff-of-healing', slotLevel: 3 });
    expect(report.lines.join(' ')).toMatch(/^Maren casts Cure Wounds from Staff of Healing \(level 3, 3 charges\)\. Target: Lira\..*Lira regains/);
    expect(view('maren').slots).toEqual(slots);
    expect(view('maren').charges).toEqual({ 'staff-of-healing': { left: 7, max: 10 } });
    // The others at the table are not shown what it has left.
    const seen = asOthersSee(view('maren'));
    expect(seen).not.toHaveProperty('charges');
    expect(seen).not.toHaveProperty('itemCasts');
    expect(() => game.command({ type: 'cast', actorId: 'lira', spell: 'cure-wounds', from: 'staff-of-healing', targets: ['lira'] })).toThrow();
    // The dawn brings back 1d6 + 4 of what was spent, here all three, and the rest says so.
    expect(game.longRest().join(' ')).toContain('charges back: Staff of Healing +3');
    expect(view('maren').charges).toEqual({ 'staff-of-healing': { left: 10, max: 10 } });
    expect(lines().some((line) => line.includes('charges back: Staff of Healing +3'))).toBe(true);
  });

  it('show what is left while the fight is still on: slots, charges, and a word to the players when either changes', () => {
    const { game, view } = table([['tavi', 5]], { attunement: 'anytime', playerRolls: 'none' });
    game.giveItems('tavi', [{ index: 'wand-of-fireballs', count: 1 }]);
    game.attune('tavi', 'wand-of-fireballs', true);
    const changes: string[] = [];
    game.subscribe((change) => changes.push(change));
    game.startCombat({ monsters: [{ monster: 'hill-giant' }] });
    const myTurn = () => {
      for (let steps = 0; steps < 20 && game.inCombat && game.combatView()!.currentId !== 'tavi'; steps += 1) game.command({ type: 'end_turn', actorId: game.combatView()!.currentId });
      expect(game.combatView()?.currentId).toBe('tavi');
    };
    myTurn();
    const giant = game.combatView()!.combatants.find((entry) => entry.side === 'enemy')!.id;
    const slots = view('tavi').slots!;
    expect(slots).toEqual([4, 3, 2]);
    const told = () => changes.filter((change) => change === 'party').length;
    let before = told();
    game.command({ type: 'cast', actorId: 'tavi', spell: 'fireball', from: 'wand-of-fireballs', slotLevel: 5, targets: [giant] });
    expect(view('tavi').charges).toEqual({ 'wand-of-fireballs': { left: 4, max: 7 } });
    expect(view('tavi').slots).toEqual(slots);
    expect(told()).toBe(before + 1);
    // The giant's turn is shown as it goes; the sheets are sent again only if it cost Tavi something (a Shield, say).
    before = told();
    const left = () => JSON.stringify([view('tavi').slots, view('tavi').resources]);
    const had = left();
    game.command({ type: 'end_turn', actorId: 'tavi' });
    myTurn();
    expect(told() - before).toBe(left() === had ? 0 : 1);
    game.command({ type: 'cast', actorId: 'tavi', spell: 'scorching-ray', slotLevel: 2, targets: [giant, giant, giant] });
    expect(view('tavi').slots![1]).toBe(JSON.parse(had)[0][1] - 1);
    // The record itself is written when the fight ends, as before.
    expect(game.character('tavi').slotsUsed[1] ?? 0).toBe(0);
    game.endCombat('party');
    expect(game.character('tavi').slotsUsed[1]).toBe(1);
    expect(view('tavi').charges).toEqual({ 'wand-of-fireballs': { left: 4, max: 7 } });
  });

  it('do what else they do for the one who uses them: a slot from a Pearl of Power on the road, a ray from a wand in a fight', () => {
    const { game, view } = table([['tavi', 5]], { attunement: 'anytime', playerRolls: 'none' });
    game.giveItems('tavi', [{ index: 'pearl-of-power', count: 1 }, { index: 'wand-of-paralysis', count: 1 }]);
    game.attune('tavi', 'pearl-of-power', true);
    game.attune('tavi', 'wand-of-paralysis', true);
    // With every slot there, the pearl has nothing to give back.
    expect(view('tavi').itemPowers).toBeUndefined();
    const slots = view('tavi').slots!;
    const spell = view('tavi').casts!.find((cast) => cast.slotLevels.includes(3) && !cast.targets)!.spell;
    game.command({ type: 'cast', actorId: 'tavi', spell, slotLevel: 3 });
    expect(view('tavi').slots![2]).toBe(slots[2]! - 1);
    expect(view('tavi').itemPowers).toEqual([{ item: 'pearl-of-power', power: 'regain', name: 'Pearl of Power', cost: 'action', daily: { left: 1 } }]);
    expect(asOthersSee(view('tavi'))).not.toHaveProperty('itemPowers');
    const report = game.command({ type: 'item', actorId: 'tavi', item: 'pearl-of-power' });
    expect(report.lines).toEqual(['Tavi uses Pearl of Power. (Level 3 Spell Slot)']);
    expect(report.story).toBeUndefined();
    expect(view('tavi').slots).toEqual(slots);
    expect(view('tavi').itemPowers).toBeUndefined();
    expect(() => game.command({ type: 'item', actorId: 'tavi', item: 'pearl-of-power' })).toThrow();
    // In a fight the wand is among what the turn offers, and its ray is told like any other deed.
    game.startCombat({ monsters: [{ monster: 'hill-giant' }] });
    for (let steps = 0; steps < 20 && game.combatView()!.currentId !== 'tavi'; steps += 1) game.command({ type: 'end_turn', actorId: game.combatView()!.currentId });
    const giant = game.combatView()!.combatants.find((entry) => entry.side === 'enemy')!.id;
    expect(game.combatView()!.options!.powers).toMatchObject([{ item: 'wand-of-paralysis', name: 'Wand of Paralysis', charges: { left: 7, cost: 1 }, targets: [giant], rolls: { save: { ability: 'con', dc: 15 } } }]);
    const ray = game.command({ type: 'item', actorId: 'tavi', item: 'wand-of-paralysis', targets: [giant] });
    expect(ray.lines[0]).toBe('Tavi uses Wand of Paralysis. Target: Hill Giant.');
    expect(view('tavi').charges).toEqual({ 'wand-of-paralysis': { left: 6, max: 7 } });
    // The dawn brings charges back. Wings unfolded on the road are the Game Master's to tell of.
    game.endCombat('party');
    game.longRest();
    expect(view('tavi').charges!['wand-of-paralysis']!.left).toBeGreaterThan(6);
    game.giveItems('tavi', [{ index: 'wings-of-flying', count: 1 }]);
    game.equip('tavi', { item: 'wings-of-flying', on: true });
    game.attune('tavi', 'wings-of-flying', true);
    expect(game.command({ type: 'item', actorId: 'tavi', item: 'wings-of-flying' })).toMatchObject({ lines: ['Tavi uses Wings of Flying.', 'Tavi: Fly begins.'], story: true });
  });

  it('hold a spell a friend casts into them, for their wearer alone to cast: the table is told, and nobody else sees what waits there', () => {
    const { game, view } = table([['maren', 5], ['korg', 5]], { attunement: 'anytime', playerRolls: 'none' });
    game.giveItems('korg', [{ index: 'ring-of-spell-storing', count: 1 }]);
    game.equip('korg', { item: 'ring-of-spell-storing', on: true });
    game.attune('korg', 'ring-of-spell-storing', true);
    expect(view('maren').storing).toEqual([{ holder: 'korg', key: 'ring-of-spell-storing', name: 'Ring of Spell Storing', room: 5, levels: [1, 2, 3] }]);
    const command = CombatCommandSchema.parse({ type: 'cast', actorId: 'maren', spell: 'cure-wounds', slotLevel: 2, into: { key: 'ring-of-spell-storing', holder: 'korg' } });
    // Nobody is hurt: cast into the ring, the spell asks for no one to heal.
    const report = game.command(command);
    expect(report.lines).toEqual(['Maren casts Cure Wounds into the Ring of Spell Storing Korg carries (level 2 spell slot): it waits there.']);
    expect(report.story).toBeUndefined();
    expect(view('maren').slots![1]).toBe(view('maren').sheet.spellcasting!.slotsMax[1]! - 1);
    expect(view('korg').stored).toEqual({ 'ring-of-spell-storing': { name: 'Ring of Spell Storing', max: 5, room: 3, spells: [{ spell: 'cure-wounds', name: 'Cure Wounds', level: 2 }] } });
    expect(view('korg').itemCasts).toMatchObject([{ spell: 'cure-wounds', from: { key: 'ring-of-spell-storing', level: 2, stored: true } }]);
    expect(asOthersSee(view('korg'))).not.toHaveProperty('stored');
    expect(asOthersSee(view('maren'))).not.toHaveProperty('storing');
    // In a fight the Barbarian heals himself with it, and his own screen sees it gone at once.
    game.startCombat({ monsters: [{ monster: 'goblin-warrior' }] });
    for (let steps = 0; steps < 20 && game.combatView()!.currentId !== 'korg'; steps += 1) game.command({ type: 'end_turn', actorId: game.combatView()!.currentId });
    expect(game.combatView()!.options!.itemSpells).toMatchObject([{ spell: 'cure-wounds', level: 2, from: { stored: true } }]);
    const healed = game.command({ type: 'cast', actorId: 'korg', spell: 'cure-wounds', from: 'ring-of-spell-storing', slotLevel: 2, targets: ['korg'] });
    expect(healed.lines[0]).toBe('Korg casts Cure Wounds from Ring of Spell Storing (level 2). Target: Korg.');
    expect(view('korg').stored!['ring-of-spell-storing']).toMatchObject({ room: 5, spells: [] });
    game.endCombat('party');
    expect(game.character('korg').stored).toBeUndefined();
    // What waits in the ring goes with it.
    game.command({ type: 'cast', actorId: 'maren', spell: 'bless', into: { key: 'ring-of-spell-storing', holder: 'korg' } });
    game.giveItems('maren', [{ index: 'ring-of-spell-storing', count: 1 }], 0, 'korg');
    expect(view('korg').stored).toBeUndefined();
    expect(view('maren').stored!['ring-of-spell-storing']!.spells).toEqual([{ spell: 'bless', name: 'Bless', level: 1 }]);
  });

  it('are the Game Master\'s to tell where the rules have nothing to apply: a potion is drunk and gone, a wand spends its charge', () => {
    const { game, view, bagged } = table([['korg', 5]], { attunement: 'anytime', playerRolls: 'none' });
    game.giveItems('korg', [{ index: 'potion-of-climbing', count: 1 }, { index: 'wand-of-secrets', count: 1 }, { index: 'ring-of-mind-shielding', count: 1 }]);
    expect(bagged('korg', 'ring-of-mind-shielding').magic).toMatchObject({ narrative: true, summary: [] });
    expect(bagged('korg', 'potion-of-climbing')).toMatchObject({ use: 'drink', drinkers: ['korg'], magic: { narrative: true } });
    expect(game.command({ type: 'item', actorId: 'korg', item: 'potion-of-climbing' })).toEqual({ lines: ['Korg uses Potion of Climbing.'], story: true });
    expect(view('korg').inventory.some((item) => item.index === 'potion-of-climbing')).toBe(false);
    expect(view('korg').itemPowers).toMatchObject([{ item: 'wand-of-secrets', power: 'seek', charges: { left: 3, cost: 1 } }]);
    expect(game.command({ type: 'item', actorId: 'korg', item: 'wand-of-secrets' })).toEqual({ lines: ['Korg uses Wand of Secrets.'], story: true });
    expect(view('korg').charges).toEqual({ 'wand-of-secrets': { left: 2, max: 3 } });
  });

  it('keep what they have spent when they change hands', () => {
    const { game, view } = table([['maren', 5], ['yaren', 5]], { attunement: 'anytime' });
    game.giveItems('maren', [{ index: 'staff-of-healing', count: 1 }]);
    game.attune('maren', 'staff-of-healing', true);
    game.command({ type: 'cast', actorId: 'maren', spell: 'lesser-restoration', from: 'staff-of-healing', targets: ['maren'] });
    expect(view('maren').charges).toEqual({ 'staff-of-healing': { left: 8, max: 10 } });
    game.giveItems('yaren', [{ index: 'staff-of-healing', count: 1 }], 0, 'maren');
    expect(view('maren').charges).toBeUndefined();
    expect(view('maren').itemCasts).toBeUndefined();
    // The staff casts nothing for Yaren before the bond, and has the charges it came with.
    expect(view('yaren').itemCasts).toBeUndefined();
    expect(view('yaren').charges).toEqual({ 'staff-of-healing': { left: 8, max: 10 } });
    game.attune('yaren', 'staff-of-healing', true);
    expect(view('yaren').itemCasts![0]).toMatchObject({ spell: 'cure-wounds', from: { charges: { left: 8, cost: 1 } } });
  });
});

describe('Spell Scrolls at the table', () => {
  const SCROLL = 'spell-scroll:fly';

  it('are given with their spell, and never without one', () => {
    const { game, bagged } = table([['tavi', 5]]);
    expect(game.giveItems('tavi', [{ index: 'spell-scroll', count: 2, base: 'fly' }])).toBe('Tavi received: 2 x Spell Scroll (Fly).');
    expect(bagged('tavi', SCROLL)).toMatchObject({ count: 2, name: 'Spell Scroll (Fly)', magic: { rarity: 'uncommon', scroll: { spell: 'fly', level: 3, reads: true } } });
    expect(() => game.giveItems('tavi', [{ index: 'spell-scroll', count: 1 }])).toThrow('base');
    expect(() => game.giveItems('tavi', [{ index: 'spell-scroll', count: 1, base: 'longsword' }])).toThrow();
    expect(() => game.giveItems('tavi', [{ index: 'spell-scroll-level-1', count: 1 }])).toThrow('A Spell Scroll bears one spell: give "spell-scroll" with the index of the spell in "base"');
  });

  it('are copied into a Wizard\'s spellbook on an Arcana check its player rolls: gold, hours and the scroll go either way', async () => {
    for (const [faces, success] of [[[20], true], [[1], false]] as const) {
      const { game, view, lines, events } = table([['tavi', 5]], {}, fixedRng([...faces]));
      const known = game.character('tavi').build.spellbook!;
      const spell = ['fly', 'haste', 'slow', 'blink'].find((index) => !known.includes(index))!;
      const key = `spell-scroll:${spell}`;
      game.giveItems('tavi', [{ index: 'spell-scroll', count: 1, base: spell }]);
      game.giveItems('tavi', [], 200);
      const gold = game.character('tavi').gp;
      const hour = (): number => (game.timeView().day - 1) * 24 + game.timeView().hour;
      const before = hour();
      const copying = game.copyScroll('tavi', key);
      // Nobody sits at this table: the game rolls the check itself.
      const after = await copying;
      expect(events().at(-1)).toMatchObject({ type: 'ability_check', skill: 'arcana', dc: 13, success });
      expect(after.gp).toBe(gold - 150);
      expect(after.inventory.some((item) => item.index === 'spell-scroll')).toBe(false);
      expect(after.build.copiedSpells ?? []).toEqual(success ? [spell] : []);
      expect(view('tavi').sheet.spellbook.includes(spell)).toBe(success);
      expect(hour() - before).toBe(6);
      expect(lines().at(-1)).toContain(success ? 'copied' : 'could not get the spell into the spellbook');
    }
  });

  it('are not copied by others, in a fight, or without the gold', async () => {
    const { game } = table([['tavi', 5], ['maren', 5]]);
    game.giveItems('maren', [{ index: 'spell-scroll', count: 1, base: 'cure-wounds' }]);
    await expect(game.copyScroll('maren', 'spell-scroll:cure-wounds')).rejects.toThrow('Only a Wizard copies spells into a spellbook');
    const known = game.character('tavi').build.spellbook!;
    const spell = ['fly', 'haste', 'slow', 'blink'].find((index) => !known.includes(index))!;
    game.giveItems('tavi', [{ index: 'spell-scroll', count: 1, base: spell }]);
    game.takeItems('tavi', [], game.character('tavi').gp - 10);
    await expect(game.copyScroll('tavi', `spell-scroll:${spell}`)).rejects.toThrow('costs 150 GP');
    await expect(game.copyScroll('tavi', 'spell-scroll:wish')).rejects.toThrow('carries no Spell Scroll');
    expect(game.rollRequest()).toBeNull();
  });

  it('are read between fights like any spell from an item, and the scroll is gone', () => {
    const { game, view, bagged } = table([['tavi', 5]]);
    game.giveItems('tavi', [{ index: 'spell-scroll', count: 1, base: 'fly' }]);
    expect(view('tavi').itemCasts?.map((entry) => entry.spell)).toContain('fly');
    const slots = structuredClone(view('tavi').slots);
    game.command(CombatCommandSchema.parse({ type: 'cast', actorId: 'tavi', spell: 'fly', from: SCROLL, targets: ['tavi'] }));
    expect(bagged('tavi', SCROLL)).toBeUndefined();
    expect(view('tavi').slots).toEqual(slots);
  });

  it('turn up among what is found: one find in four offers one, with its spell', () => {
    // d20 20 and then 2: an uncommon find. Three families, a kind for the one that has several, then the 1 in 4 and the spell.
    const { game, bagged } = table([['tavi', 5]], {}, fixedRng([20, 2, 1, 2, 3, 1, 1, 5]));
    game.findItem('tavi', 'something odd', 'the cellar');
    const offers = game.pendingFinds[0]!.offers!;
    expect(offers).toHaveLength(3);
    expect(offers[2]).toMatch(/^spell-scroll:[a-z-]+$/);
    expect(offers.slice(0, 2).some((offer) => offer.startsWith('spell-scroll'))).toBe(false);
    expect(game.takeFind('tavi', game.pendingFinds[0]!.id, { index: offers[2]! })).toContain('Spell Scroll (');
    expect([2, 3]).toContain(bagged('tavi', offers[2]!).magic!.scroll!.level);
  });
});
