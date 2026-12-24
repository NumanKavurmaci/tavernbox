import type { AddressInfo } from 'node:net';
import { CLASS_IDS, fixedRng } from '@dnd/rules-engine';
import type { ServerMessage } from '@dnd/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp, isAllowedOrigin, type AppOptions } from './app.ts';
import { client, joinParty, newParty, newPlayer } from './test-client.ts';

let close: (() => Promise<void>) | undefined;
afterEach(async () => {
  await close?.();
  close = undefined;
});

async function start(options: Partial<AppOptions> = {}) {
  const app = await buildApp({ database: ':memory:', webOrigins: ['https://masa.example'], logger: false, seedParty: true, ...options });
  await app.listen({ host: '127.0.0.1', port: 0 });
  close = () => app.close();
  const { port } = app.server.address() as AddressInfo;
  return { app, url: `ws://127.0.0.1:${port}/ws` };
}

/** A server where Ada sits at the table of a new party. */
async function adasTable(options: Partial<AppOptions> = {}, characterId?: string) {
  const { app, url } = await start(options);
  const adaPlayer = await newPlayer(app, 'Ada');
  const partyId = await newParty(adaPlayer);
  const ada = await adaPlayer.sit(url, partyId, characterId);
  /** Bora joins the party and sits down; Ada hears of it. */
  const addBora = async () => {
    const boraPlayer = await newPlayer(app, 'Bora');
    await joinParty(adaPlayer, boraPlayer, partyId);
    const bora = await boraPlayer.sit(url, partyId);
    await ada.until('party');
    return bora;
  };
  return { app, url, partyId, adaPlayer, ada, addBora };
}

describe('isAllowedOrigin', () => {
  it('accepts listed origins, the server\'s own page and non-browser clients', () => {
    expect(isAllowedOrigin('https://masa.example', 'x.ts.net', ['https://masa.example'])).toBe(true);
    expect(isAllowedOrigin('https://x.ts.net', 'x.ts.net', [])).toBe(true);
    expect(isAllowedOrigin(undefined, 'x.ts.net', [])).toBe(true);
  });

  it('rejects other websites', () => {
    expect(isAllowedOrigin('https://evil.example', 'x.ts.net', ['https://masa.example'])).toBe(false);
    expect(isAllowedOrigin('not a url', 'x.ts.net', [])).toBe(false);
  });
});

describe('game server', () => {
  it('refuses a WebSocket from an unknown origin', async () => {
    const { url } = await start();
    const stranger = client(url, { origin: 'https://evil.example' });
    await expect(stranger.opened).rejects.toThrow(/403/);
  });

  it('rolls dice on the server and sends the result to every player', async () => {
    const { ada, addBora } = await adasTable({ rng: fixedRng([4, 5]) });
    const bora = await addBora();
    expect(ada.welcome).toMatchObject({ name: 'Ada', history: [] });
    expect(bora.welcome).toMatchObject({ name: 'Bora' });

    ada.send({ type: 'roll', expression: '2d6+3' });
    for (const player of [ada, bora]) {
      expect(await player.next()).toMatchObject({
        type: 'event',
        event: { type: 'dice_roll', actor: 'Ada', result: { expression: '2d6+3', total: 12 } },
      });
    }

    ada.send({ type: 'roll', expression: 'yirmilik' });
    expect(await ada.next()).toMatchObject({ type: 'error' });
    ada.socket.close();
    bora.socket.close();
  });

  it('runs a GM turn for a player action and logs the narration', async () => {
    const { ada } = await adasTable({
      rng: fixedRng([12]),
      gmTurn: async (game, onDelta) => {
        const check = game.abilityCheck({ characterId: 'lira', skill: 'athletics', dc: 15 });
        onDelta?.('Kapı ');
        return {
          narration: `Kapı ${check.success ? 'açıldı' : 'direndi'}.`,
          suggestions: [],
          durationMs: 1,
          costUsd: 0,
          modelCalls: 2,
          inputTokens: 0,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
          outputTokens: 0,
          sessionTools: [],
          sessionMcpServers: [],
        };
      },
    });

    ada.send({ type: 'action', text: 'Kapıyı omuzluyorum' });
    const seen: ServerMessage[] = [];
    while (!(seen.at(-1)?.type === 'gm_status' && seen.length > 2)) seen.push(await ada.next());

    expect(seen.map((m) => (m.type === 'event' ? m.event.type : m.type))).toEqual([
      'player_action',
      'gm_status',
      'ability_check',
      'narration_delta',
      'narration',
      'gm_status',
    ]);
    // Lira: STR 16 (+3) with Athletics proficiency (+2) and a 12 on the die.
    expect(seen[2]).toMatchObject({ event: { total: 17, success: true } });
    expect(seen[4]).toMatchObject({ event: { text: 'Kapı açıldı.' } });
    ada.socket.close();
  });

  it('keeps the log across connections', async () => {
    const { url, partyId, ada, adaPlayer } = await adasTable({ rng: fixedRng([20]) });
    ada.send({ type: 'roll', expression: 'd20' });
    await ada.next();
    ada.socket.close();

    const again = await adaPlayer.sit(url, partyId);
    expect(again.welcome).toMatchObject({ history: [{ type: 'dice_roll', actor: 'Ada' }] });
    again.socket.close();
  });
});

describe('characters and fights over the socket', () => {
  it('welcomes a player with the party and lets them pick a character', async () => {
    const { ada, addBora } = await adasTable({}, 'lira');
    expect(ada.welcome).toMatchObject({ protocol: 3, characterId: 'lira', claims: { lira: 'Ada' }, combat: null, scenario: null, suggestions: [] });
    expect(ada.welcome.party.map((view) => view.id)).toEqual(['lira', 'doran', 'maren', 'tavi']);

    const bora = await addBora();
    expect(bora.welcome).toMatchObject({ characterId: null, claims: { lira: 'Ada' } });
    bora.send({ type: 'claim', characterId: 'lira' });
    expect(await bora.next()).toMatchObject({ type: 'error', code: 'not-your-character' });
    bora.send({ type: 'equip', characterId: 'lira', armor: null });
    expect(await bora.next()).toMatchObject({ type: 'error', code: 'not-your-character' });
    ada.socket.close();
    bora.socket.close();
  });

  it('answers a broken build with what is wrong and a rule-breaking command with the reason', async () => {
    const { app, ada } = await adasTable({ seedParty: false });
    expect(ada.welcome.party).toEqual([]);

    const creation = await app.inject({ method: 'GET', url: '/api/creation' });
    const options = creation.json();
    expect(Object.keys(options.classes)).toEqual([...CLASS_IDS]);
    // The nine standard languages a new character picks two of; Common is not among them.
    expect(options.languages).toEqual(expect.arrayContaining(['common-sign-language', 'elvish', 'orc']));
    expect(options.languages).toHaveLength(9);
    expect(Object.keys(options.spells)).toEqual(['cleric', 'wizard', 'paladin', 'ranger', 'bard', 'druid', 'sorcerer', 'warlock']);
    // Up to level 20. A Warlock's slots stop at level 5, but its Mystic Arcanum reaches a level 9 spell by then.
    const highest = (classId: string): number => Math.max(...options.spells[classId].map((spell: { level: number }) => spell.level));
    expect([highest('warlock'), highest('wizard'), highest('paladin')]).toEqual([9, 9, 5]);
    expect(options.items).toMatchObject({ 'scholars-pack': "Scholar's Pack", greataxe: 'Greataxe', lute: 'Lute' });
    // What a kit holds, as real items: armor with its numbers, a pack with its contents, a tool a class lets the player pick.
    expect(options.itemDetails['chain-mail']).toMatchObject({ kind: 'armor', costGp: 75, armor: { category: 'heavy', baseAc: 16, stealthDisadvantage: true } });
    expect(options.itemDetails['explorers-pack'].contents.length).toBeGreaterThan(3);
    expect(options.itemDetails.lute).toMatchObject({ kind: 'tool' });
    expect(options.classes.bard.toolChoices).toMatchObject({ choose: 3 });
    expect(options.classes.monk.kits[0]).toMatchObject({ chosenTool: true });
    // The choices of the four newest classes.
    expect(options.metamagic).toMatchObject({ 'quickened-spell': 2, 'twinned-spell': 1 });
    expect(options.invocations['thirsting-blade']).toMatchObject({ minLevel: 5, requires: 'pact-of-the-blade' });
    expect(options.choices.landType.polar).toMatchObject({ ward: 'cold' });
    expect(options.wildShapeForms.find((form: { index: string }) => form.index === 'wolf')).toMatchObject({ minLevel: 2, challenge: '1/4' });
    expect(options.wildShapeForms.find((form: { index: string }) => form.index === 'giant-bat')).toMatchObject({ minLevel: 8 });
    expect(options.wildShapeForms.some((form: { index: string }) => form.index === 'giant-ape')).toBe(false);
    expect(options.spells.wizard.find((spell: { index: string }) => spell.index === 'fire-bolt')).toMatchObject({ supported: true });
    expect(options.pregens.length).toBeGreaterThan(0);
    const build = options.samples.maren;

    const preview = await app.inject({ method: 'POST', url: '/api/characters/preview', payload: { classId: 'wizard', speciesId: 'elf', backgroundId: 'sage' } });
    expect(preview.json().sheet.className).toBe('Wizard');
    expect(preview.json().issues.length).toBeGreaterThan(0);
    expect((await app.inject({ method: 'POST', url: '/api/characters/preview', payload: { classId: 'artificer', speciesId: 'human', backgroundId: 'sage' } })).statusCode).toBe(400);
    const scenarios = (await app.inject({ method: 'GET', url: '/api/scenarios' })).json().scenarios as Array<{ scene: string }>;
    expect(scenarios.length).toBeGreaterThanOrEqual(3);
    // Each scenario names the scene of the place it opens at, for its picture.
    for (const scenario of scenarios) expect(scenario.scene).toMatch(/^[a-z-]+$/);

    ada.send({ type: 'create_character', build: { ...build, divineOrder: undefined } });
    const refused = await ada.next();
    expect(refused).toMatchObject({ type: 'error', code: 'invalid-build' });
    expect(refused.type === 'error' && refused.issues?.map((issue) => issue.code)).toContain('divine-order');

    ada.send({ type: 'create_character', build });
    expect(await ada.next()).toMatchObject({ type: 'event', event: { type: 'character', kind: 'created', characterId: 'maren' } });
    expect(await ada.next()).toMatchObject({ type: 'party', party: [{ id: 'maren' }] });
    expect(await ada.next()).toMatchObject({ type: 'party', claims: { maren: 'Ada' } });

    ada.send({ type: 'command', command: { type: 'end_turn', actorId: 'maren' } });
    expect(await ada.next()).toMatchObject({ type: 'error', code: 'rule' });
    ada.send({ type: 'command', command: { type: 'cast', actorId: 'maren', spell: 'cure-wounds', targets: ['maren'] } });
    expect(await ada.next()).toMatchObject({ type: 'event', event: { type: 'combat', lines: [expect.stringMatching(/Maren Cure Wounds büyüsünü yapıyor/), expect.any(String)] } });
    expect(await ada.next()).toMatchObject({ type: 'party', party: [{ slots: [1] }] });
    ada.socket.close();
  });

  it('starts a scenario and has the GM open it', async () => {
    let prompts = 0;
    const { ada } = await adasTable({
      gmTurn: async (game) => {
        prompts += 1;
        return { narration: `Açılış: ${game.scenarioView()?.locationName}`, suggestions: ['Limana in', 'Hancıyla konuş'], durationMs: 1, costUsd: 0, modelCalls: 1, inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0, sessionTools: [], sessionMcpServers: [] };
      },
    });
    ada.send({ type: 'start_scenario', id: 'sonen-fener' });
    const seen: ServerMessage[] = [];
    while (!(seen.at(-1)?.type === 'gm_status' && seen.length > 2)) seen.push(await ada.next());
    expect(seen[0]).toMatchObject({ type: 'scenario', scenario: { id: 'sonen-fener', locationId: 'martidere' } });
    expect(seen.find((m) => m.type === 'event')).toMatchObject({ event: { type: 'narration', text: 'Açılış: Martıdere köyü' } });
    expect(seen.find((m) => m.type === 'suggestions')).toMatchObject({ actions: ['Limana in', 'Hancıyla konuş'] });
    expect(prompts).toBe(1);
    ada.socket.close();
  });
});
