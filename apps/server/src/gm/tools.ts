import { createSdkMcpServer, tool } from '@anthropic-ai/claude-agent-sdk';
import { ABILITIES, CHECK_GIVENS, CONDITIONS, DAMAGE_TYPES, GLOOMS, LASTING_CONDITIONS, SKILLS, type ConditionId, type Skill } from '@dnd/rules-engine';
import { CHRONICLE_KINDS, SCENE_TAGS } from '@dnd/scenarios';
import { allPoisons, findPoison } from '@dnd/srd-data';
import { SHOP_KINDS, SHOP_PRICES, type AbilityCheckEvent, type DiceRollEvent, type SavingThrowEvent } from '@dnd/shared';
import { z } from 'zod';
import { GameError, type CombatReport, type Game } from '../game.ts';

export const GM_SERVER_NAME = 'game';

const signed = (n: number): string => (n >= 0 ? `+${n}` : `${n}`);

function describeD20(event: AbilityCheckEvent | SavingThrowEvent, what: string): string {
  const dice = event.rolls.length > 1 ? `d20 ${event.rolls.join(' and ')}, kept ${event.natural}` : `d20 ${event.natural}`;
  const extra = (event.extra ?? []).map((entry) => `, ${entry.label} ${signed(entry.value)}`).join('');
  const why = [...(event.advantage ?? []).map((reason) => `Advantage: ${reason}`), ...(event.disadvantage ?? []).map((reason) => `Disadvantage: ${reason}`)];
  return `${event.characterName} ${what}, ${event.mode}${why.length > 0 ? ` (${why.join('; ')})` : ''}: ${dice}, modifier ${signed(event.modifier)}${extra}, total ${event.total} against DC ${event.dc}: ${event.success ? 'SUCCESS' : 'FAILURE'}`;
}

const title = (text: string): string => text.replace(/\b\w/g, (letter) => letter.toUpperCase());

const CONDITION_ENDS = {
  short: 'until the party finishes a Short Rest or a Long Rest',
  long: 'until the party finishes a Long Rest',
  cure: 'until a spell, a potion or your end_condition cures it',
} as const;

/** What the save's consequence did, for the GM to narrate. */
function describeOutcome(event: SavingThrowEvent): string[] {
  const { damage, condition, also = [], played, exhaustion } = event.outcome ?? {};
  const name = event.characterName;
  const lines: string[] = [];
  if (exhaustion) {
    lines.push(
      exhaustion.dead
        ? `${name} reaches Exhaustion ${exhaustion.level} and dies of it.`
        : `${name} now has Exhaustion ${exhaustion.level}: ${-2 * exhaustion.level} on every d20 Test and ${-5 * exhaustion.level} feet of Speed, which the rules engine applies. A Long Rest takes one level off; the sixth level kills.`,
    );
  }
  if (damage) {
    const halved = [...(event.success ? ['halved by the save'] : []), ...(damage.resisted ? ['halved by Resistance'] : [])].map((why) => `, ${why}`).join('');
    const state = damage.dead ? 'is dead' : damage.down ? 'drops to 0 Hit Points, unconscious but stable' : `has ${damage.hp} Hit Points left`;
    lines.push(`${name} takes ${damage.taken}${damage.type ? ` ${title(damage.type)}` : ''} damage (rolled ${damage.rolled}${halved}) and ${state}.`);
  }
  if (condition) {
    const id = title(condition.id);
    lines.push(
      condition.applied
        ? `${name} now has the ${id} condition ${condition.hours ? `for ${condition.hours} hours, which in the game is ` : ''}${CONDITION_ENDS[condition.ends]}. The rules engine applies it from here on.`
        : condition.immune
          ? `${name} is immune to the ${id} condition.`
          : `${name} already has the ${id} condition.`,
    );
  }
  if (also.length > 0) {
    lines.push(`While it lasts ${name} is also ${also.map(title).join(' and ')}. The rules engine ends that together with the first condition and wakes a sleeper who takes damage; call end_condition when the story ends it sooner, such as someone shaking the sleeper awake.`);
  }
  if (played) {
    const state = played.dead ? 'is dead' : played.down ? 'is at 0 Hit Points, unconscious but stable' : `has ${played.hp} Hit Points left`;
    const held = played.conditions.map(title).join(' and ');
    lines.push(
      `The saves it repeats turn by turn were played out at once: over ${played.rounds} ${played.rounds === 1 ? 'round' : 'rounds'} (${played.rounds * 6} seconds) ${name} ${[held && `was ${held}`, played.damage > 0 && `took ${played.damage} more damage`].filter(Boolean).join(' and ') || 'fought it off'}. It is over now: ${name} ${state} and carries no condition from it. Narrate those seconds.`,
    );
  }
  return lines;
}

function describeRoll(event: DiceRollEvent): string {
  const dice = event.result.terms.map((term) => `${term.count}d${term.sides} [${term.rolls.join(', ')}]`).join(' ');
  return `${event.result.expression}: ${dice} = ${event.result.total}`;
}

function describeFight(report: CombatReport, game: Game): string {
  const spared = report.over?.spared;
  const state = report.over
    ? `The fight is over. Narrate how it ended.${spared ? ` Knocked out and left alive: ${spared.join(', ')}. They lie Unconscious at 1 Hit Point and come to after a Short Rest, or sooner if healed.` : ''}`
    : `The fight goes on. The players now take their turns through the game's own controls, and the rules engine plays the enemies; do not roll or decide attacks yourself.\n${game.combatBrief() ?? ''}`;
  return `${report.lines.join('\n')}\n\n${state}`;
}

/** A fight that was just started, described once the players have rolled Initiative. */
async function begun(report: CombatReport, game: Game): Promise<string> {
  await game.fightBegun();
  return describeFight(report, game);
}

const ok = (text: string) => ({ content: [{ type: 'text' as const, text }] });
const failed = (error: unknown) => ({
  content: [{ type: 'text' as const, text: error instanceof Error ? error.message : String(error) }],
  isError: true,
});

/** Runs a tool body and turns a refusal by the game into an error result the GM can read and act on. */
const attempt = (run: () => string | Promise<string>) => async () => {
  try {
    return ok(await run());
  } catch (error) {
    return failed(error);
  }
};

const character = z.string().describe('Character id or name, as listed in the party');
const mode = z.enum(['normal', 'advantage', 'disadvantage']).optional().describe('Advantage or Disadvantage for the circumstances; the sheet adds its own');
const dc = z.number().int().min(5).max(30).describe('DC: 5 very easy, 10 easy, 15 medium, 20 hard, 25 very hard');
const reason = z.string().max(80).describe('What it is for, shown to the players');
/** Time of the story for the game's clock: at most a week at once. */
const minutes = z.number().int().min(1).max(7 * 24 * 60).optional();
const side = z.enum(['party', 'enemy']).optional().describe('Side caught off guard');
const always = { alwaysLoad: true } as const;
/** One thing that changes hands at a seller's counter. */
const traded = z.object({
  index: z.string().max(130).describe('The ware or the pack entry by its index or its English name: dagger, potion-of-healing, weapon-1:longsword'),
  count: z.number().int().min(1).max(99).optional().describe('1 without it; for a ware sold in bundles, how many bundles'),
  base: z.string().max(60).optional().describe('For a magic item made from a plain weapon or armor, when the index does not say it: which one, as longsword'),
});
const asTraded = (item: z.infer<typeof traded>): { index: string; count?: number; base?: string } => ({
  index: item.index,
  ...(item.count !== undefined ? { count: item.count } : {}),
  ...(item.base !== undefined ? { base: item.base } : {}),
});
/** The poisons of the rules, by name. */
const POISONS = allPoisons()
  .map((poison) => poison.name)
  .join(', ');

/**
 * The GM's only way to affect the game. Each tool hands the request to the
 * rules engine, which rolls the dice and writes the outcome to the log.
 */
export function buildGmTools(game: Game) {
  const core = [
    tool(
      'ability_check',
      'An ability check for a player character when the outcome of an action is uncertain. The character\'s player rolls it on their own screen, so the answer can take a moment; the rules engine compares the roll with the DC. Narrate the result it returns.',
      {
        character,
        skill: z.enum(SKILLS as [Skill, ...Skill[]]).optional(),
        ability: z.enum(ABILITIES).optional().describe('Required without a skill; with one it overrides the usual ability'),
        tool: z.string().max(40).optional().describe('The tool the character works with, such as thieves-tools; proficiency with it counts'),
        dc,
        mode,
        given: z.enum(CHECK_GIVENS).optional().describe('A rule for the circumstances, applied by the engine: how the creature being influenced regards the character, or the pace the party travels at'),
        reason,
      },
      (args) =>
        attempt(async () => {
          if (!args.skill && !args.ability) throw new Error('Give a skill, an ability or both');
          const event = await game.askAbilityCheck({
            characterId: args.character,
            dc: args.dc,
            reason: args.reason,
            ...(args.skill ? { skill: args.skill } : {}),
            ...(args.ability ? { ability: args.ability } : {}),
            ...(args.tool ? { tool: args.tool } : {}),
            ...(args.mode ? { mode: args.mode } : {}),
            ...(args.given ? { given: args.given } : {}),
          });
          return describeD20(event, `${event.skill ? `${event.skill} (${event.ability})` : event.ability} check${event.tool ? ` with ${event.tool}` : ''}`);
        })(),
      always,
    ),
    tool(
      'saving_throw',
      'A saving throw for a player character outside a fight: a trap, a poison, a hazard. The character\'s player rolls it on their own screen. Say in on_fail what a failure does: the rules engine applies it with the roll, so do not call deal_damage for it. Inside a fight the rules engine asks for saves itself.',
      {
        character,
        ability: z.enum(ABILITIES).optional().describe('Required unless poison is set'),
        dc: dc.optional(),
        mode,
        on_fail: z
          .object({
            damage: z.string().max(20).optional().describe('Dice such as "2d10"'),
            damage_type: z.enum(DAMAGE_TYPES).optional(),
            half: z.boolean().optional().describe('A success still takes half the damage'),
            condition: z.enum(LASTING_CONDITIONS as unknown as [ConditionId, ...ConditionId[]]).optional(),
            hours: z.number().int().min(1).max(720).optional().describe('How long the condition lasts; 1 without it'),
            exhaustion: z.number().int().min(1).max(5).optional().describe('Levels of Exhaustion'),
          })
          .optional()
          .describe('What a failure does'),
        poison: z.string().max(40).optional().describe(`A poison of the rules in place of ability, dc and on_fail: ${POISONS}`),
        against: z.array(z.enum(CONDITIONS as unknown as [ConditionId, ...ConditionId[]])).max(3).optional().describe('Conditions a failure would impose; some species have Advantage against them'),
        foreseen: z.boolean().optional().describe('The character saw it coming and has a moment to get ready'),
        reason,
      },
      (args) =>
        attempt(async () => {
          const fail = args.on_fail;
          const onFail = fail && {
            ...(fail.damage ? { damage: { dice: fail.damage, ...(fail.damage_type ? { type: fail.damage_type } : {}), ...(fail.half ? { half: true } : {}) } } : {}),
            ...(fail.condition ? { condition: fail.condition, ...(fail.hours ? { hours: fail.hours } : {}) } : {}),
            ...(fail.exhaustion ? { exhaustion: fail.exhaustion } : {}),
          };
          // A poison that waits for midnight: nothing is rolled, and the players are told nothing.
          const waits = args.poison ? game.poisonThatWaits(args.character, args.poison) : undefined;
          if (waits) {
            return waits.taken
              ? `${waits.poison.name} is in ${waits.characterName}'s blood. Nothing is rolled and nothing is felt now, so tell the players nothing of it. The rules engine asks for the save when midnight comes on the game's clock. Until then, anything that ends the Poisoned condition (a spell, a potion, your end_condition) undoes it.\nThe poison as the rules give it: ${waits.poison.text}`
              : `${waits.characterName} is immune to poison: ${waits.poison.name} does nothing.`;
          }
          const event = await game.askSavingThrow({
            characterId: args.character,
            reason: args.reason,
            ...(args.ability ? { ability: args.ability } : {}),
            ...(args.dc !== undefined ? { dc: args.dc } : {}),
            ...(args.mode ? { mode: args.mode } : {}),
            ...(args.against ? { against: args.against } : {}),
            ...(args.foreseen ? { foreseen: true } : {}),
            ...(args.poison ? { poison: args.poison } : onFail ? { onFail } : {}),
          });
          const rule = args.poison ? findPoison(args.poison)?.text : undefined;
          return [describeD20(event, `${event.ability} saving throw`), ...describeOutcome(event), ...(rule ? [`The poison as the rules give it: ${rule}`] : [])].join('\n');
        })(),
      always,
    ),
    tool(
      'roll_dice',
      'Roll dice that are not an ability check or a saving throw, such as hazard damage or a random table. Returns every die and the total.',
      { expression: z.string().max(60).describe('Dice expression such as "2d6+3" or "1d8"'), reason },
      (args) => attempt(() => describeRoll(game.rollDice('GM', args.expression, args.reason)))(),
      always,
    ),
    tool(
      'grant_inspiration',
      'Give a player character Heroic Inspiration as a reward: its player may later spend it to roll a failed d20 again. A character that already holds its limit cannot take more; the tool says so.',
      { character, reason: reason.describe('What earned it, shown to the players') },
      (args) => attempt(() => game.grantInspiration(args.character, args.reason))(),
      always,
    ),
    tool(
      'start_combat',
      'Start a fight with SRD 5.2.1 monsters when one breaks out, then narrate its opening from what this returns. The rules engine runs the fight from there. The monsters\' total XP must fit the party\'s fight budget.',
      {
        monsters: z
          .array(
            z.object({
              monster: z.string().max(60).describe('SRD monster index or English name: goblin-warrior, skeleton, wolf, bandit, zombie, ogre'),
              count: z.number().int().min(1).max(8).optional(),
              zone: z.number().int().min(0).max(4).optional().describe('Index of the starting zone; the last by default'),
              name: z.string().max(40).optional().describe('Name in the story, when it differs from the stat block'),
            }),
          )
          .min(1)
          .max(6),
        zones: z.array(z.string().max(40)).min(1).max(5).optional().describe('Areas of the scene in a row, the party\'s first, about 30 feet apart'),
        can_hide: z.boolean().optional().describe('Whether the scene has cover to hide behind'),
        light: z.enum(GLOOMS).optional().describe('Dim Light or Darkness at the scene; leave out in Bright Light'),
        underwater: z.boolean().optional().describe('True for a fight under water'),
        lair: z.boolean().optional().describe('True when a legendary monster fights in its own lair'),
        surprised: side,
        deadly: z.boolean().optional().describe('Allow a fight above the high budget, for an enemy the party is not meant to beat head-on'),
      },
      (args) =>
        attempt(async () => {
          const { xp, budget } = game.rateFight(args.monsters, args.lair);
          const figures = `low ${budget.low}, moderate ${budget.moderate}, high ${budget.high}`;
          if (xp > budget.high && !args.deadly) {
            throw new GameError(`These monsters are worth ${xp} XP, above this party's fight budget (${figures}). Send fewer or weaker monsters, or set deadly if the party is meant to flee, trick or bargain rather than win.`);
          }
          const fight = await begun(
            game.startCombat({
              monsters: args.monsters.map((entry) => ({
                monster: entry.monster,
                ...(entry.count !== undefined ? { count: entry.count } : {}),
                ...(entry.zone !== undefined ? { zone: entry.zone } : {}),
                ...(entry.name !== undefined ? { name: entry.name } : {}),
              })),
              ...(args.zones ? { zones: args.zones } : {}),
              ...(args.can_hide !== undefined ? { canHide: args.can_hide } : {}),
              ...(args.light ? { light: args.light } : {}),
              ...(args.underwater ? { underwater: true } : {}),
              ...(args.lair ? { lair: true } : {}),
              ...(args.surprised ? { surprised: args.surprised } : {}),
            }),
            game,
          );
          return `${fight}\n\nThe monsters are worth ${xp} XP against a fight budget of ${figures}.`;
        })(),
      always,
    ),
    tool(
      'end_combat',
      'End the fight early when it stops being a fight. A fight fought to the end stops by itself.',
      {
        outcome: z.enum(['party_wins', 'no_winner', 'party_defeated']).describe('party_wins: enemies flee or surrender. no_winner: both sides break off. party_defeated: the party yields'),
        xp: z.number().int().min(0).max(5000).optional().describe('Total Experience Points for the party when it wins this way'),
      },
      (args) =>
        attempt(() => describeFight(game.endCombat(args.outcome === 'party_wins' ? 'party' : args.outcome === 'party_defeated' ? 'enemy' : 'none', args.xp ?? 0), game))(),
      always,
    ),
    tool(
      'deal_damage',
      'A player character takes damage outside a fight: a trap, a fall, a hazard. Roll the amount with roll_dice first unless it is fixed.',
      { character, amount: z.number().int().min(0).max(200), reason },
      (args) => attempt(() => game.damage(args.character, args.amount, args.reason))(),
      always,
    ),
    tool(
      'heal',
      'A player character regains Hit Points outside a fight from something in the story, such as a potion. The players cast their own spells.',
      { character, amount: z.number().int().min(1).max(200), reason },
      (args) => attempt(() => game.heal(args.character, args.amount, args.reason))(),
      always,
    ),
    tool(
      'end_condition',
      'End a condition a player character carries outside a fight when the story cures it: an antidote, a healer, time. Rests, spells and potions end conditions by themselves. "curse" lifts every curse on the character and its bond with a cursed item.',
      { character, condition: z.enum([...LASTING_CONDITIONS, 'curse'] as unknown as [ConditionId | 'curse', ...Array<ConditionId | 'curse'>]), reason },
      (args) => attempt(() => game.endCondition(args.character, args.condition, args.reason))(),
      always,
    ),
    tool(
      'rest',
      'The whole party finishes a Short Rest (1 hour) or a Long Rest (8 hours; 16 hours lie between two). Call it only when the story lets the rest finish undisturbed.',
      { kind: z.enum(['short', 'long']), minutes: minutes.describe('Time that went by in the story before the rest and is not on the clock yet') },
      (args) => attempt(() => (args.kind === 'short' ? game.shortRest(args.minutes) : game.longRest(args.minutes)).join('\n'))(),
      always,
    ),
    tool(
      'award_xp',
      'Give the party Experience Points for a problem solved or a goal reached. Fights fought to the end award their own. The total is split evenly.',
      { amount: z.number().int().min(1).max(10000).describe('Total for the party'), reason },
      (args) => attempt(() => game.awardXp(args.amount, args.reason))(),
      always,
    ),
    tool(
      'give_items',
      'A player character receives equipment or coins: loot, a gift, a payment. Use a negative gp for coins spent on what is no seller\'s ware: a room, a toll, a bribe, a ransom, or a thing the GM notes put up at a price of their own. Other goods are bought and sold through show_wares and trade, which know the prices. When another player character hands them over, name that character in "from": they leave its pack. To hand over what find_item found, give only "find" with name, note or index as find_item said.',
      {
        character,
        from: character.optional().describe('The player character who hands it over'),
        find: z.string().max(8).optional().describe('The id of a waiting find, such as "f3"'),
        name: z.string().max(40).optional().describe('With find: the name you give the thing'),
        note: z.string().max(120).optional().describe('With find: its small, harmless property'),
        index: z.string().max(60).optional().describe('With find: the SRD index of the equipment or magic item'),
        items: z.array(z.object({ index: z.string().max(60).describe('SRD equipment index: dagger, rope, potion-of-healing'), count: z.number().int().min(1).max(99), base: z.string().max(60).optional().describe('For a magic item made from a plain weapon or armor (weapon-1, armor-1): which one, as longsword') })).max(8).optional(),
        gp: z.number().int().min(-10000).max(10000).optional(),
      },
      (args) =>
        attempt(() => {
          if (args.find === undefined) return game.giveItems(args.character, args.items ?? [], args.gp ?? 0, args.from);
          if (args.items?.length || args.gp || args.from) throw new GameError('With "find", give nothing else but name, note or index');
          return game.takeFind(args.character, args.find, { ...(args.name ? { name: args.name } : {}), ...(args.note ? { note: args.note } : {}), ...(args.index ? { index: args.index } : {}) });
        })(),
      always,
    ),
    tool(
      'find_item',
      'A player says their character finds or picks up something the scene did not offer: "I open the wardrobe and find an old coat". The rules roll whether there is anything to it and what it is worth; you only name and describe it. Nothing is given yet: follow what the result says.',
      {
        character,
        what: z.string().max(80).describe('What the player says the character finds, in a few words'),
        place: z.string().max(40).describe('Where, as a short name: "wardrobe", "riverbank"'),
      },
      (args) => attempt(() => game.findItem(args.character, args.what, args.place))(),
      always,
    ),
    tool(
      'show_wares',
      'A seller lays out wares. Call it when a player asks what someone sells or what a thing costs, wants to buy or sell, or looks over a shop or a stall, and only where the story has someone who trades. The rules engine stocks the seller for this party\'s level and sets every price; the players see the list on their screens and buy and sell there themselves. The result tells you what stands out. Name no ware and no price it did not list.',
      {
        seller: z.string().min(1).max(40).describe('The seller\'s name in the story; the same name brings the same wares back'),
        kind: z.enum(SHOP_KINDS).optional().describe('Required for a new seller. general: gear, tools, simple weapons. smith: weapons and armor. alchemist: potions, poisons, flasks. magic: magic items and what casters need. temple: healing and holy things. peddler: a handful of everything'),
        prices: z.enum(SHOP_PRICES).optional().describe('fair without it. low once the party has earned a better price (a Persuasion check that succeeded, a favour done), high where goods are scarce or the seller is wary'),
        closed: z.boolean().optional().describe('True when the party leaves the seller or the seller stops trading'),
      },
      (args) =>
        attempt(() =>
          game.showWares(args.seller, { ...(args.kind ? { kind: args.kind } : {}), ...(args.prices ? { prices: args.prices } : {}), ...(args.closed ? { closed: true } : {}) }),
        )(),
      always,
    ),
    tool(
      'trade',
      'A player buys or sells in words instead of on the screen, at the seller whose wares show_wares has laid out. The rules engine takes the listed price for what is bought and pays half the rulebook\'s price for what is sold, so give no price; it refuses what the seller does not have or the character cannot pay.',
      {
        character,
        buys: z.array(traded).max(6).optional().describe('What the character buys from the seller'),
        sells: z.array(traded).max(6).optional().describe('What the character sells out of its pack'),
      },
      (args) => attempt(() => game.trade(args.character, (args.buys ?? []).map(asTraded), (args.sells ?? []).map(asTraded)))(),
      always,
    ),
  ];
  const scenario = [
    tool(
      'start_encounter',
      'Start a fight from the scenario notes by its encounter id. The creature counts are set for this party, and the zones come from the scenario.',
      { encounter: z.string().max(60).describe('Encounter id from the scenario notes'), can_hide: z.boolean().optional(), surprised: side },
      (args) =>
        attempt(() =>
          begun(
            game.startScenarioEncounter(args.encounter, {
              ...(args.can_hide !== undefined ? { canHide: args.can_hide } : {}),
              ...(args.surprised ? { surprised: args.surprised } : {}),
            }),
            game,
          ),
        )(),
      always,
    ),
    tool(
      'move_party',
      'Record that the party has moved to another location of the scenario, or to a place you recorded with record_world. The notes for the new place reach you on your next turn.',
      { location: z.string().max(60).describe('Location id from the scenario notes, or the id of a place you recorded'), minutes: minutes.describe('How long the way took, when it took more than moments. The same location again lets time pass where the party is') },
      (args) => attempt(() => game.moveParty(args.location, args.minutes))(),
      always,
    ),
    tool(
      'record_world',
      'Write down a place, person, group or open thread you have added to the world, so it stays true in later scenes: it comes back to you every turn. Recording under an id already in use replaces that entry.',
      {
        id: z.string().max(60).describe('Lower-case slug of your choosing: glass-island'),
        kind: z.enum(CHRONICLE_KINDS),
        name: z.string().max(80),
        note: z.string().max(600).describe('What must stay true. A place: its law, people and trouble. A person: want, voice, secret. A thread: what is owed, or, with closed set, what the party has brought about.'),
        scene: z.enum(SCENE_TAGS).optional().describe('Places only, required for them: the background image'),
        at: z.string().max(60).optional().describe('Where it is: a location id or the id of a place you recorded'),
        closed: z.boolean().optional().describe('True once it is settled or gone'),
      },
      (args) => attempt(() => game.recordWorld(args))(),
      always,
    ),
    tool(
      'mark_flag',
      'Record that one of the scenario\'s flags has become true, so later scenes and scenarios can build on it.',
      { flag: z.string().max(60).describe('Flag id from the scenario notes') },
      (args) => attempt(() => game.markFlag(args.flag))(),
      always,
    ),
    tool(
      'advance_clock',
      'Move one of the scenario\'s clocks forward when what advances it has happened. Returns what the new step brings.',
      { clock: z.string().max(60).describe('Clock id from the scenario notes'), steps: z.number().int().min(1).max(3).optional() },
      (args) => attempt(() => game.advanceClock(args.clock, args.steps ?? 1))(),
      always,
    ),
    tool(
      'grant_reward',
      'Hand out one of the scenario\'s rewards when its condition is met. Each reward can be given once.',
      { reward: z.string().max(60).describe('Reward id from the scenario notes'), character: character.optional().describe('Who carries the items and coins. Defaults to the first character') },
      (args) => attempt(() => game.grantReward(args.reward, args.character))(),
      always,
    ),
  ];
  // Offered only while a dead character waits for the story to bring it back: on every other turn it would be dead weight.
  const raising = [
    tool(
      'revive_character',
      'A dead player character returns to life with 1 Hit Point because the story brought it back and the price is paid: a temple\'s rite, a debt taken on, a task done. Never for free and never in a fight. The players cast their own spells.',
      { character, reason },
      (args) => attempt(() => game.revive(args.character, args.reason))(),
      always,
    ),
  ];
  return [...core, ...(game.raisable.length > 0 ? raising : []), ...(game.scenario === null ? [] : scenario)];
}

const CORE_TOOLS = [
  'ability_check',
  'saving_throw',
  'roll_dice',
  'grant_inspiration',
  'start_combat',
  'end_combat',
  'deal_damage',
  'heal',
  'end_condition',
  'rest',
  'award_xp',
  'give_items',
  'find_item',
  'show_wares',
  'trade',
] as const;
/** Offered only while the story may bring a dead character back. */
const RAISING_TOOLS = ['revive_character'] as const;
/** Offered only while a scenario is loaded; without one they would be dead weight in every prompt. */
const SCENARIO_TOOLS = ['start_encounter', 'move_party', 'record_world', 'mark_flag', 'advance_clock', 'grant_reward'] as const;

const qualified = (names: readonly string[]): string[] => names.map((name) => `mcp__${GM_SERVER_NAME}__${name}`);

/** Every tool the GM can ever hold, fully qualified. */
export const GM_TOOL_NAMES = qualified([...CORE_TOOLS, ...RAISING_TOOLS, ...SCENARIO_TOOLS]);

/** The tools of this turn, fully qualified as the Agent SDK expects them in allowedTools. */
export function gmToolNames(game: Game): string[] {
  return qualified([...CORE_TOOLS, ...(game.raisable.length > 0 ? RAISING_TOOLS : []), ...(game.scenario === null ? [] : SCENARIO_TOOLS)]);
}

export function createGmToolServer(game: Game) {
  const tools = buildGmTools(game);
  const expected = gmToolNames(game);
  if (tools.length !== expected.length || tools.some((entry, index) => qualified([entry.name])[0] !== expected[index])) {
    throw new Error('GM tool list and tool names are out of step');
  }
  return createSdkMcpServer({ name: GM_SERVER_NAME, version: '0.1.0', tools });
}
