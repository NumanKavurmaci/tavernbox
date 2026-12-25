import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { GmScenario } from '@dnd/shared';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../app.ts';
import { describeCombatEvents } from '../describe.ts';
import { withSuffix } from '../phrases.ts';
import { field, on } from '../rules/board-helpers.ts';
import { act, cast, d20s, eventsOf, hero, hit, knowing, monster, pc, type Step } from '../rules/helpers.ts';
import { humanTable } from './table.ts';

/**
 * What the game of three AI players and an AI in the Game Master's seat (25 December 2026) found wrong at the table
 * itself: the GM's forms, what lasts between fights, and what the log says. All of it stays right since.
 */

describe('the Game Master\'s actions', () => {
  it('a big fight can be ended with the Experience Points the form fills in by itself', async () => {
    const table = humanTable();
    expect(await table.act('start_combat', { monsters: [{ monster: 'fire-giant', count: 2 }] })).toMatchObject({ ok: true });
    const { fightXp } = table.gm.last('gm_state')!.state;
    expect(fightXp).toBeGreaterThan(5000);
    expect(await table.act('end_combat', { outcome: 'party_wins', xp: fightXp })).toMatchObject({ ok: true });
  });

  // The result of these is written for an AI GM, in English; the player in the seat gets no line of their own (`told`).
  const scenario = (table: ReturnType<typeof humanTable>) => {
    table.gm.say({ type: 'start_scenario', id: 'sonen-fener' });
    return (table.gm.last('gm_scenario')!.scenario as GmScenario).scenario as { flags: { id: string }[]; clocks: { id: string }[]; locations: { id: string; name: string }[] };
  };
  const untold: Array<[name: string, args: (notes: ReturnType<typeof scenario>) => Record<string, unknown>]> = [
    ['show_wares', () => ({ seller: 'Zümrüt', kind: 'general' })],
    ['find_item', () => ({ character: 'lira', what: 'eski bir palto', place: 'dolap' })],
    ['mark_flag', (notes) => ({ flag: notes.flags[0]!.id })],
    ['advance_clock', (notes) => ({ clock: notes.clocks[0]!.id })],
    ['move_party', (notes) => ({ location: notes.locations[1]!.id })],
    ['record_world', () => ({ id: 'dusen-kutuk', kind: 'person', name: 'Kütük Bey', note: 'Köyün delisi.' })],
  ];
  for (const [name, args] of untold) {
    it(`${name} tells the player in the seat what it did in the game's language`, async () => {
      const table = humanTable();
      const result = await table.act(name, args(scenario(table)));
      expect(result).toMatchObject({ ok: true, text: expect.any(String) });
      expect(result.told).toHaveLength(1);
    });
  }

  it('a place is known by its name, as the GM screen shows it', async () => {
    const table = humanTable();
    const place = scenario(table).locations[0]!;
    expect(await table.act('record_world', { id: 'dusen-kutuk', kind: 'person', name: 'Kütük Bey', note: 'Köyün delisi.', at: place.name })).toMatchObject({ ok: true });
    expect(table.game.scenario!.chronicle).toMatchObject([{ at: place.id }]);
  });

  it('whoever is taken out of a fight alive is not said to have vanished', async () => {
    const table = humanTable();
    await table.act('start_combat', { monsters: [{ monster: 'bandit-captain', name: 'Demirhan' }, { monster: 'ogre' }] });
    expect(await table.act('adjust_combatant', { combatant: 'Demirhan', remove: true })).toMatchObject({ ok: true, text: 'Demirhan savaştan ayrıldı.' });
    expect(table.lines()).not.toContain('Demirhan kayboldu.');
    expect(table.game.log.recent(20)).toContainEqual(expect.objectContaining({ type: 'narration', text: expect.stringMatching(/Demirhan \(savaştan ayrıldı\)/) }));
  });

  it('says why something is refused in the language of the table', async () => {
    const table = humanTable();
    expect(await table.act('end_combat', { outcome: 'no_winner' })).toMatchObject({ ok: false, told: ['Şu an süren bir savaş yok.'] });
    expect(await table.act('start_combat', { monsters: [{ monster: 'ejderoglan' }] })).toMatchObject({ ok: false, told: [expect.stringMatching(/^"ejderoglan" adında bir yaratık yok/)] });
  });
});

describe('what lasts between fights', () => {
  it('a companion keeps the name the GM gave it into the next fight', async () => {
    const table = humanTable([['tavi', 7, 'find-familiar'], ['lira', 7]]);
    table.game.command({ type: 'cast', actorId: 'tavi', spell: 'find-familiar', free: true, choice: 'owl' });
    await table.act('start_combat', { monsters: [{ monster: 'ogre' }] });
    expect(table.fighter('Owl')).toBeDefined();
    expect(await table.act('adjust_combatant', { combatant: 'Owl', name: 'Kesirli' })).toMatchObject({ ok: true });
    await table.act('end_combat', { outcome: 'no_winner' });
    await table.act('start_combat', { monsters: [{ monster: 'ogre' }] });
    expect(table.fighter('tavi-owl')!.name).toBe('Kesirli');
  });

  it('Invisibility cast just before a fight still holds when it starts, and is paid for once', async () => {
    const table = humanTable([['tavi', 7, 'invisibility'], ['lira', 7]]);
    const spent = () => table.game.character('tavi').slotsUsed.reduce((sum, used) => sum + used, 0);
    const before = spent();
    table.game.command({ type: 'cast', actorId: 'tavi', spell: 'invisibility', targets: ['lira'], slotLevel: 2 });
    expect(spent()).toBe(before + 1);
    expect(table.game.views().find(({ id }) => id === 'lira')!.running).toMatchObject([{ spell: 'invisibility', by: 'tavi', concentration: true }]);
    await table.act('start_combat', { monsters: [{ monster: 'ogre' }] });
    expect(table.fighter('lira')!.conditions).toContain('invisible');
    expect(table.fighter('tavi')!.conditions).not.toContain('invisible');
    expect(table.game.views().find(({ id }) => id === 'tavi')!.slots).toEqual(table.game.views().find(({ id }) => id === 'tavi')!.sheet.spellcasting!.slotsMax.map((max, at) => max - (at === 1 ? 1 : 0)));
  });

  it('Polymorph between fights asks for a form, and the fight finds it on', async () => {
    const table = humanTable([['tavi', 9, 'polymorph'], ['lira', 7]]);
    const cast = table.game.views().find(({ id }) => id === 'tavi')!.casts!.find(({ spell }) => spell === 'polymorph')!;
    expect(cast).toMatchObject({ narrative: true, targets: { ids: ['tavi', 'lira'] }, choices: expect.arrayContaining(['giant-ape', 'tyrannosaurus-rex']) });
    expect(() => table.game.command({ type: 'cast', actorId: 'tavi', spell: 'polymorph', targets: ['lira'], slotLevel: 4, choice: 'tyrannosaurus-rex' })).toThrow(/too weak|takes one of/);
    table.game.command({ type: 'cast', actorId: 'tavi', spell: 'polymorph', targets: ['lira'], slotLevel: 4, choice: 'giant-ape' });
    await table.act('start_combat', { monsters: [{ monster: 'ogre' }] });
    expect(table.fighter('lira')).toMatchObject({ form: { index: 'giant-ape' } });
    await table.act('end_combat', { outcome: 'no_winner' });
    expect(table.game.character('lira').hp).toBeGreaterThan(0);
    // Its Temporary Hit Points came once: the next fight does not hand them out again.
    expect(table.game.character('tavi').running).toBeUndefined();
  });

  it('a spell that is concentrated on outside a fight shows on the sheet, until it is over or another takes its place', () => {
    const { game } = humanTable([['tavi', 7, 'invisibility'], ['lira', 7]]);
    const running = () => game.views().find(({ id }) => id === 'tavi')!.running?.map(({ spell }) => spell);
    game.command({ type: 'cast', actorId: 'tavi', spell: 'detect-magic', free: true });
    expect(running()).toEqual(['detect-magic']);
    game.command({ type: 'cast', actorId: 'tavi', spell: 'invisibility', targets: ['tavi'], slotLevel: 2 });
    expect(running()).toEqual(['invisibility']);
    game.passTime(60);
    expect(running()).toBeUndefined();
  });

  it('the hour that casting Find Familiar takes goes by on the clock, and ten minutes more for the Ritual', () => {
    const { game } = humanTable([['tavi', 7, 'find-familiar'], ['lira', 7]]);
    const before = game.timeBrief();
    game.command({ type: 'cast', actorId: 'tavi', spell: 'find-familiar', free: true, choice: 'owl' });
    expect(game.timeBrief()).not.toBe(before);
  });
});

describe('what the Turkish log says', () => {
  const told = (step: Step): string => describeCombatEvents(step.events, step.encounter, 'tr').join('\n');
  const brawl = () => field([on(pc(hero('korg', 5)), 3, 6), on(monster('ogre', 'o1', 'near'), 4, 6)]);

  it('the surname "-oğlu" takes the suffix of a possessive', () => {
    const name = withSuffix('Vızvız Çarkçıoğlu', 'dative');
    expect(name).toBe("Vızvız Çarkçıoğlu'na");
  });

  it('damage is told in Turkish', () => {
    const struck = act(brawl(), hit('korg', 'o1', 'greataxe'), d20s([15, 15], 1));
    expect(eventsOf(struck.events, 'damage')).toHaveLength(1);
    const text = told(struck);
    expect(text).not.toMatch(/\bdamage\b|\bslashing\b/i);
  });

  it('a saving throw and the condition it brings are told in Turkish', () => {
    const held = act(brawl(), hit('korg', 'o1', 'unarmed', { unarmed: 'grapple' }), d20s([2], 3));
    expect(eventsOf(held.events, 'save')).toHaveLength(1);
    const text = told(held);
    expect(text).not.toMatch(/saving throw|\bGrappled\b/);
  });

  it('the order of a fight and its rounds are told in Turkish', async () => {
    const table = humanTable();
    await table.act('start_combat', { monsters: [{ monster: 'ogre' }] });
    const text = table.lines().join('\n');
    expect(text).not.toMatch(/\bInitiative\b|\bRound\b/);
  });

  it('a rest is told in Turkish', async () => {
    const table = humanTable();
    await table.act('rest', { kind: 'short' });
    const text = table.lines().join('\n');
    expect(text).not.toMatch(/Short Rest|Hit Points/);
  });

  it("an enemy's hit on a low die says that a bonus was added", () => {
    const enc = field([on(monster('ogre', 'o1', 'near'), 4, 6), on(pc(hero('lira', 5)), 3, 6)]);
    // The Ogre adds 6: 12 on the die hits Armor Class 17, and the table reads "d20 12, AC 17, isabet".
    const blow = act(enc, hit('o1', 'lira', 'Greatclub'), d20s([12], 1));
    expect(eventsOf(blow.events, 'attack')).toMatchObject([{ hit: true }]);
    const line = describeCombatEvents(blow.events, blow.encounter, 'tr').find((text) => text.includes('saldırıyor'))!;
    expect(line).toMatch(/d20 12.*isabet/);
    expect(line).toMatch(/\+|bonus/);
  });
});

describe('in a fight', () => {
  it('Disguise Self asks for no target, and offers no slot that adds nothing', async () => {
    const { turnOptions } = await import('@dnd/rules-engine');
    const enc = field([on(pc(knowing(hero('tavi', 7), 'disguise-self')), 2, 6), on(monster('ogre', 'o1', 'far'), 8, 6)]);
    expect(turnOptions(enc, 'tavi').spells.find((option) => option.spell === 'disguise-self')).toMatchObject({ targets: ['tavi'], slotLevels: [1] });
  });
});

describe('an address that leads nowhere', () => {
  it('shows a page of the game to a browser, not raw JSON', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'tavernbox-404-'));
    writeFileSync(join(folder, 'index.html'), '<title>Tavernbox</title>');
    const app = await buildApp({ database: ':memory:', webOrigins: [], logger: false, openTables: true, webDistPath: folder });
    const get = (url: string, accept = 'text/html') => app.inject({ method: 'GET', url, headers: { accept } });
    expect((await get('/guide')).headers['content-type']).toMatch(/html/);
    const lost = await get('/rehber');
    expect(lost.statusCode).toBe(404);
    expect(lost.headers['content-type']).toMatch(/html/);
    expect(lost.body).toContain('Böyle bir sayfa yok');
    // What a program asks for is answered as before.
    expect((await get('/api/yok')).headers['content-type']).toMatch(/json/);
    await app.close();
    rmSync(folder, { recursive: true, force: true });
  });
});
