import { ABILITIES, CHECK_GIVENS, CONDITIONS, DAMAGE_TYPES, GLOOMS, LASTING_CONDITIONS, SKILLS, type ConditionId, type Skill } from '@dnd/rules-engine';
import { CHRONICLE_KINDS, SCENE_TAGS } from '@dnd/scenarios';
import { allPoisons, findPoison } from '@dnd/srd-data';
import { SHOP_KINDS, SHOP_PRICES, type AbilityCheckEvent, type DiceRollEvent, type SavingThrowEvent } from '@dnd/shared';
import { z } from 'zod';
import { FIGHT_MAPS, fightMap, type FightMapId } from '../fight-maps.ts';
import { GameError, type CombatReport, type Game } from '../game.ts';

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

/** One thing a GM can do: `run` throws where the game refuses. */
export interface GmAction {
  name: string;
  /** What it is for, as the AI is told. */
  description: string;
  /** Its fields, as zod reads them. */
  schema: z.ZodRawShape;
  run(args: never): string | Promise<string>;
}

function action<Shape extends z.ZodRawShape>(name: string, description: string, schema: Shape, run: (args: z.infer<z.ZodObject<Shape>>) => string | Promise<string>): GmAction {
  return { name, description, schema, run };
}

const character = z.string().describe('Character id or name, as listed in the party');
const mode = z.enum(['normal', 'advantage', 'disadvantage']).optional().describe('Advantage or Disadvantage for the circumstances; the sheet adds its own');
const dc = z.number().int().min(5).max(30).describe('DC: 5 very easy, 10 easy, 15 medium, 20 hard, 25 very hard');
const reason = z.string().max(80).describe('What it is for, shown to the players');
/** Time of the story for the game's clock: at most a week at once. */
const minutes = z.number().int().min(1).max(7 * 24 * 60).optional();
const side = z.enum(['party', 'enemy']).optional().describe('Side caught off guard');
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

/** Whether the AI may take things from a character: at a table with the spell components rule. */
export const takesItems = (game: Game): boolean => game.settingsView().current.spellComponents;

/**
 * What a GM can do to the game, whoever the GM is: the AI calls these as its tools, and a player in the GM's seat
 * sends them from the GM screen. Each one hands the request to the rules engine, which rolls the dice and writes the
 * outcome to the log, and returns what the GM is told of it. The names, the descriptions and the fields are what
 * the AI reads: changing one changes its prompt.
 */
export function gmActions(game: Game, seat: 'ai' | 'player' = 'ai', every = false): GmAction[] {
  /** Coins: whole GP, and tenths of them where the table counts silver. */
  const sum = (least: number, most: number) => (game.settingsView().current.silver ? z.number().min(least).max(most) : z.number().int().min(least).max(most));
  const core = [
    action(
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
      async (args) => {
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
      },
    ),
    action(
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
      async (args) => {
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
        // In a fight the consequence goes in by the GM's own hand, as "set right" does: for a player in the seat alone.
        const byHand = seat === 'player' && game.inCombat && fail !== undefined && !args.poison;
        if (byHand && (fail.exhaustion || fail.hours)) throw new Error('In a fight a failed save can deal damage and give a condition; Exhaustion and a condition that lasts hours wait until the fight is over');
        const event = await game.askSavingThrow({
          characterId: args.character,
          reason: args.reason,
          ...(args.ability ? { ability: args.ability } : {}),
          ...(args.dc !== undefined ? { dc: args.dc } : {}),
          ...(args.mode ? { mode: args.mode } : {}),
          ...(args.against ? { against: args.against } : {}),
          ...(args.foreseen ? { foreseen: true } : {}),
          ...(args.poison ? { poison: args.poison } : onFail && !byHand ? { onFail } : {}),
        });
        if (byHand) {
          const rolled = fail.damage && (!event.success || fail.half) ? game.rollDice('GM', fail.damage, args.reason).result.total : 0;
          const damage = event.success ? Math.floor(rolled / 2) : rolled;
          const condition = event.success ? undefined : fail.condition;
          const after = damage > 0 || condition ? game.gmHarm(args.character, damage, condition) : undefined;
          return [describeD20(event, `${event.ability} saving throw`), ...(after ? [after] : [])].join('\n');
        }
        const rule = args.poison ? findPoison(args.poison)?.text : undefined;
        return [describeD20(event, `${event.ability} saving throw`), ...describeOutcome(event), ...(rule ? [`The poison as the rules give it: ${rule}`] : [])].join('\n');
      },
    ),
    action(
      'group_roll',
      'Outside a fight, the same ability check or saving throw for the whole party at once: stealth as a group, everyone caught in the same hazard, who notices something. One call asks every character: each player rolls their own die, each with its own numbers, and the result lists them all. take says which roll decides for the group: "lowest" when the weakest link gives the party away, "highest" when one success is enough, "each" when everyone stands or falls alone.',
      {
        kind: z.enum(['check', 'save']),
        skill: z.enum(SKILLS as [Skill, ...Skill[]]).optional().describe('For a check'),
        ability: z.enum(ABILITIES).optional().describe('Required for a save, and for a check without a skill'),
        dc,
        take: z.enum(['each', 'lowest', 'highest']).optional().describe('"each" without it'),
        mode,
        reason,
      },
      async (args) => {
        if (args.kind === 'save' && !args.ability) throw new Error('A saving throw needs an ability');
        if (args.kind === 'check' && !args.skill && !args.ability) throw new Error('Give a skill, an ability or both');
        const shared = { dc: args.dc, reason: args.reason, ...(args.mode ? { mode: args.mode } : {}) };
        const { rolls, taken } = await game.groupRoll(
          args.kind === 'save' ? { kind: 'save', ability: args.ability!, ...shared } : { kind: 'check', ...(args.skill ? { skill: args.skill } : {}), ...(args.ability ? { ability: args.ability } : {}), ...shared },
          args.take ?? 'each',
        );
        const what = (event: (typeof rolls)[number]): string => (event.type === 'saving_throw' ? `${event.ability} saving throw` : `${event.skill ? `${event.skill} (${event.ability})` : event.ability} check`);
        return [...rolls.map((event) => describeD20(event, what(event))), ...(taken ? [`For the party the ${args.take} roll counts: ${taken.characterName} with ${taken.total}, ${taken.success ? 'SUCCESS' : 'FAILURE'}. Narrate one outcome for the whole group.`] : [])].join('\n');
      },
    ),
    action(
      'roll_dice',
      'Roll dice that are not an ability check or a saving throw, such as hazard damage or a random table. Returns every die and the total.',
      { expression: z.string().max(60).describe('Dice expression such as "2d6+3" or "1d8"'), reason },
      (args) => describeRoll(game.rollDice('GM', args.expression, args.reason)),
    ),
    action(
      'grant_inspiration',
      'Give a player character Heroic Inspiration as a reward: its player may later spend it to roll a failed d20 again. A character that already holds its limit cannot take more; the tool says so.',
      { character, reason: reason.describe('What earned it, shown to the players') },
      (args) => game.grantInspiration(args.character, args.reason),
    ),
    action(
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
        // A person picks the ground from small pictures; the AI names the zones, and the ground follows.
        ...(seat === 'player' ? { map: z.enum(FIGHT_MAPS).optional() } : {}),
        deadly: z.boolean().optional().describe('Allow a fight above the high budget, for an enemy the party is not meant to beat head-on'),
      },
      async (args) => {
        const { xp, budget } = game.rateFight(args.monsters, args.lair);
        const figures = `low ${budget.low}, moderate ${budget.moderate}, high ${budget.high}`;
        if (xp > budget.high && !args.deadly && !game.waives) {
          throw new GameError(`These monsters are worth ${xp} XP, above this party's fight budget (${figures}). Send fewer or weaker monsters, or set deadly if the party is meant to flee, trick or bargain rather than win.`, 'waivable');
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
            ...(args.map ? { map: fightMap(args.map as FightMapId) } : {}),
            ...(args.can_hide !== undefined ? { canHide: args.can_hide } : {}),
            ...(args.light ? { light: args.light } : {}),
            ...(args.underwater ? { underwater: true } : {}),
            ...(args.lair ? { lair: true } : {}),
            ...(args.surprised ? { surprised: args.surprised } : {}),
          }),
          game,
        );
        return `${fight}\n\nThe monsters are worth ${xp} XP against a fight budget of ${figures}.`;
      },
    ),
    action(
      'end_combat',
      'End the fight early when it stops being a fight. A fight fought to the end stops by itself.',
      {
        outcome: z.enum(['party_wins', 'no_winner', 'party_defeated']).describe('party_wins: enemies flee or surrender. no_winner: both sides break off. party_defeated: the party yields'),
        // The form of a player's seat fills in what the fight is worth, which at high levels is more than an AI may hand out by itself.
        xp: z.number().int().min(0).max(seat === 'player' ? 1_000_000 : 5000).optional().describe('Total Experience Points for the party when it wins this way'),
      },
      (args) => describeFight(game.endCombat(args.outcome === 'party_wins' ? 'party' : args.outcome === 'party_defeated' ? 'enemy' : 'none', args.xp ?? 0), game),
    ),
    seat === 'player'
      ? action(
          'deal_damage',
          'A player character takes damage outside a fight: dice the game rolls, or a fixed amount.',
          { character, damage: z.string().trim().max(40).optional(), amount: z.number().int().min(0).max(200).optional(), damage_type: z.enum(DAMAGE_TYPES).optional(), reason },
          (args) => {
            if (!args.damage && args.amount === undefined) throw new GameError('Give the damage as dice or as a number');
            // Whoever cannot be hurt now is said to be so before any die is thrown.
            game.outsideCombat('Damage outside the turn order');
            const amount = args.damage ? Math.max(0, /d/i.test(args.damage) ? game.rollDice('GM', args.damage, args.reason).result.total : Number(args.damage)) : args.amount!;
            if (!Number.isInteger(amount)) throw new GameError(`"${args.damage}" has no dice in it; give an expression such as "2d6+3"`);
            return game.damage(args.character, amount, args.reason, args.damage_type);
          },
        )
      : action(
          'deal_damage',
          'A player character takes damage outside a fight: a trap, a fall, a hazard. Roll the amount with roll_dice first unless it is fixed.',
          { character, amount: z.number().int().min(0).max(200), reason },
          (args) => game.damage(args.character, args.amount, args.reason),
        ),
    action(
      'heal',
      'A player character regains Hit Points outside a fight from something in the story, such as a potion. The players cast their own spells.',
      { character, amount: z.number().int().min(1).max(200), reason },
      (args) => game.heal(args.character, args.amount, args.reason),
    ),
    action(
      'end_condition',
      'End a condition a player character carries outside a fight when the story cures it: an antidote, a healer, time. Rests, spells and potions end conditions by themselves. "curse" lifts every curse on the character and its bond with a cursed item.',
      { character, condition: z.enum([...LASTING_CONDITIONS, 'curse'] as unknown as [ConditionId | 'curse', ...Array<ConditionId | 'curse'>]), reason },
      (args) => (seat === 'player' && game.inCombat && args.condition !== 'curse' ? game.gmAdjust(args.character, { endCondition: args.condition }) : game.endCondition(args.character, args.condition, args.reason)),
    ),
    action(
      'rest',
      'The whole party finishes a Short Rest (1 hour) or a Long Rest (8 hours; 16 hours lie between two). Call it only when the story lets the rest finish undisturbed.',
      { kind: z.enum(['short', 'long']), minutes: minutes.describe('Time that went by in the story before the rest and is not on the clock yet') },
      async (args) => (args.kind === 'long' ? game.longRest(args.minutes) : seat === 'player' ? await game.askShortRest(args.minutes) : game.shortRest(args.minutes)).join('\n'),
    ),
    action(
      'award_xp',
      'Give the party Experience Points for a problem solved or a goal reached. Fights fought to the end award their own. The total is split evenly.',
      { amount: z.number().int().min(1).max(seat === 'player' ? 1_000_000 : 10000).describe('Total for the party'), reason },
      (args) => game.awardXp(args.amount, args.reason),
    ),
    action(
      'give_items',
      'A player character receives equipment or coins: loot, a gift, a payment. Use a negative gp for coins spent on what is no seller\'s ware: a room, a toll, a bribe, a ransom, or a thing the GM notes put up at a price of their own. Other goods are bought and sold through show_wares and trade, which know the prices. When another player character hands them over, name that character in "from": they leave its pack. To hand over what find_item found, give only "find" with name, note or index as find_item said.',
      {
        character,
        from: character.optional().describe('The player character who hands it over'),
        find: z.string().max(8).optional().describe('The id of a waiting find, such as "f3"'),
        name: z.string().max(40).optional().describe('With find: the name you give the thing'),
        note: z.string().max(120).optional().describe('With find: its small, harmless property'),
        index: z.string().max(60).optional().describe('With find: the SRD index of the equipment or magic item'),
        items: z.array(z.object({ index: z.string().max(60).describe('SRD equipment index: dagger, rope, potion-of-healing'), count: z.number().int().min(1).max(99), base: z.string().max(60).optional().describe('For a magic item made from a plain weapon or armor (weapon-1, armor-1): which one, as longsword. For spell-scroll: the spell on it, as fireball') })).max(8).optional(),
        gp: sum(-10000, 10000).optional(),
      },
      (args) => {
        if (args.find === undefined) return game.giveItems(args.character, args.items ?? [], args.gp ?? 0, args.from);
        if (args.items?.length || args.gp || args.from) throw new GameError('With "find", give nothing else but name, note or index');
        return game.takeFind(args.character, args.find, { ...(args.name ? { name: args.name } : {}), ...(args.note ? { note: args.note } : {}), ...(args.index ? { index: args.index } : {}) });
      },
    ),
    action(
      'find_item',
      'A player says their character finds or picks up something the scene did not offer: "I open the wardrobe and find an old coat". The rules roll whether there is anything to it and what it is worth; you only name and describe it. Nothing is given yet: follow what the result says.',
      {
        character,
        what: z.string().max(80).describe('What the player says the character finds, in a few words'),
        place: z.string().max(40).describe('Where, as a short name: "wardrobe", "riverbank"'),
      },
      (args) => game.findItem(args.character, args.what, args.place),
    ),
    action(
      'show_wares',
      'A seller lays out wares. Call it when a player asks what someone sells or what a thing costs, wants to buy or sell, or looks over a shop or a stall, and only where the story has someone who trades. The rules engine stocks the seller for this party\'s level and sets every price; the players see the list on their screens and buy and sell there themselves. The result tells you what stands out. Name no ware and no price it did not list.',
      {
        seller: z.string().min(1).max(40).describe('The seller\'s name in the story; the same name brings the same wares back'),
        kind: z.enum(SHOP_KINDS).optional().describe('Required for a new seller. general: gear, tools, simple weapons. smith: weapons and armor. alchemist: potions, poisons, flasks. magic: magic items and what casters need. temple: healing and holy things. peddler: a handful of everything'),
        prices: z.enum(SHOP_PRICES).optional().describe('fair without it. low once the party has earned a better price (a Persuasion check that succeeded, a favour done), high where goods are scarce or the seller is wary'),
        closed: z.boolean().optional().describe('True when the party leaves the seller or the seller stops trading'),
      },
      (args) => game.showWares(args.seller, { ...(args.kind ? { kind: args.kind } : {}), ...(args.prices ? { prices: args.prices } : {}), ...(args.closed ? { closed: true } : {}) }),
    ),
    action(
      'trade',
      'A player buys or sells in words instead of on the screen, at the seller whose wares show_wares has laid out. The rules engine takes the listed price for what is bought and pays half the rulebook\'s price for what is sold, so give no price; it refuses what the seller does not have or the character cannot pay.',
      {
        character,
        buys: z.array(traded).max(6).optional().describe('What the character buys from the seller'),
        sells: z.array(traded).max(6).optional().describe('What the character sells out of its pack'),
      },
      (args) => game.trade(args.character, (args.buys ?? []).map(asTraded), (args.sells ?? []).map(asTraded)),
    ),
  ];
  const scenario = [
    action(
      'start_encounter',
      'Start a fight from the scenario notes by its encounter id. The creature counts are set for this party, and the zones come from the scenario.',
      { encounter: z.string().max(60).describe('Encounter id from the scenario notes'), can_hide: z.boolean().optional(), surprised: side },
      (args) =>
        begun(
          game.startScenarioEncounter(args.encounter, {
            ...(args.can_hide !== undefined ? { canHide: args.can_hide } : {}),
            ...(args.surprised ? { surprised: args.surprised } : {}),
          }),
          game,
        ),
    ),
    action(
      'move_party',
      'Record that the party has moved to another location of the scenario, or to a place you recorded with record_world. The notes for the new place reach you on your next turn.',
      { location: z.string().max(60).describe('Location id from the scenario notes, or the id of a place you recorded'), minutes: minutes.describe('How long the way took, when it took more than moments. The same location again lets time pass where the party is') },
      (args) => game.moveParty(args.location, args.minutes),
    ),
    action(
      'record_world',
      'Write down a place, person, group or open thread you have added to the world, so it stays true in later scenes: it comes back to you every turn. Recording under an id already in use replaces that entry.',
      {
        id: z.string().max(60).describe('Lower-case slug of your choosing: glass-island'),
        kind: z.enum(CHRONICLE_KINDS),
        name: z.string().max(80),
        told: z.string().max(200).optional().describe('What the players know of it, one line in the language of the story: it stands in their journal. Only what the story has already shown them, never a secret. Give it for a person they have met and a matter that is open to them'),
        note: z.string().max(600).describe('What must stay true; only you read it. A place: its law, people and trouble. A person: want, voice, secret. A thread: what is owed, or, with closed set, what the party has brought about.'),
        scene: z.enum(SCENE_TAGS).optional().describe('Places only, required for them: the background image'),
        at: z.string().max(60).optional().describe('Where it is: a location id or the id of a place you recorded'),
        closed: z.boolean().optional().describe('True once it is settled or gone'),
      },
      (args) => game.recordWorld(args),
    ),
    action(
      'mark_flag',
      'Record that one of the scenario\'s flags has become true, so later scenes and scenarios can build on it, or that the characters have found one of its clues, which the players then keep in their journal.',
      { flag: z.string().max(60).describe('Id of the flag or the clue from the scenario notes') },
      (args) => game.markFlag(args.flag),
    ),
    action(
      'advance_clock',
      'Move one of the scenario\'s clocks forward when what advances it has happened. Returns what the new step brings.',
      { clock: z.string().max(60).describe('Clock id from the scenario notes'), steps: z.number().int().min(1).max(3).optional() },
      (args) => game.advanceClock(args.clock, args.steps ?? 1),
    ),
    action(
      'grant_reward',
      'Hand out one of the scenario\'s rewards when its condition is met. Each reward can be given once.',
      { reward: z.string().max(60).describe('Reward id from the scenario notes'), character: character.optional().describe('Who carries the items and coins. Defaults to the first character') },
      (args) => game.grantReward(args.reward, args.character),
    ),
  ];
  // Offered only while a dead character waits for the story to bring it back: on every other turn it would be dead weight.
  const raising = [
    action(
      'revive_character',
      'A dead player character returns to life with 1 Hit Point because the story brought it back and the price is paid: a temple\'s rite, a debt taken on, a task done. Never for free and never in a fight. The players cast their own spells.',
      { character, reason },
      (args) => game.revive(args.character, args.reason),
    ),
  ];
  const taken = {
    character,
    items: z.array(z.object({ index: z.string().max(130), count: z.number().int().min(1).max(99), base: z.string().max(60).optional() })).max(8).optional(),
    gp: sum(0, 100000).optional(),
  };
  const asTaken = (item: { index: string; count: number; base?: string | undefined }) => ({ index: item.index, count: item.count, ...(item.base !== undefined ? { base: item.base } : {}) });
  // For the AI, and only where casting asks for things in the pack: there it matters that the story can take them away.
  const taking = [
    action(
      'take_items',
      'Outside a fight, the story takes equipment or coins from a player character: a thief, a guard who disarms the party, a captor who empties their packs, a thing used up or left behind. Name each item by its index in the party list. What the party pays goes through give_items, and what it sells through trade.',
      taken,
      (args) => game.takeItems(args.character, (args.items ?? []).map(asTaken), args.gp ?? 0),
    ),
  ];
  // For a player in the GM's seat alone: setting right what a wrong click did. The AI is not offered them.
  const amending = [
    action(
      'grant',
      'Outside a fight, give a player character something by the Game Master\'s word: every spell slot back, every use of its class features back, or the next level.',
      { character, spell_slots: z.boolean().optional(), class_points: z.boolean().optional(), next_level: z.boolean().optional() },
      (args) => game.gmGrant(args.character, { ...(args.spell_slots ? { slots: true } : {}), ...(args.class_points ? { points: true } : {}), ...(args.next_level ? { level: true } : {}) }),
    ),
    action('secret_roll', 'Roll dice behind the screen: the players see neither the roll nor its result.', { expression: z.string().min(1).max(60) }, (args) => game.secretRoll(args.expression)),
    action(
      'take_items',
      'Take back equipment or coins a player character should not have.',
      {
        ...taken,
        xp: z.number().int().min(1).max(400000).optional(),
      },
      (args) =>
        [
          ...(args.items?.length || args.gp ? [game.takeItems(args.character, (args.items ?? []).map(asTaken), args.gp ?? 0)] : []),
          ...(args.xp ? [game.takeXp(args.character, args.xp)] : []),
        ].join(' ') || game.takeItems(args.character, [], 0),
    ),
    action(
      'stock_shop',
      'Rearrange the counter of the seller whose wares are laid out: put a ware on it, take one off it, or ask another price. Without a count a plain ware never runs out.',
      { index: z.string().trim().min(1).max(130), price: sum(0, 1_000_000).optional(), count: z.number().int().min(1).max(99).optional(), remove: z.boolean().optional() },
      (args) => game.stockShop(args.index, { ...(args.price !== undefined ? { price: args.price } : {}), ...(args.count !== undefined ? { count: args.count } : {}), ...(args.remove ? { remove: true } : {}) }),
    ),
    action('story_item', 'Give a player character a thing of the story with no rules of its own: a letter, a key, a keepsake. It has a name and a note.', { character, name: z.string().trim().min(1).max(60), note: z.string().trim().max(200).optional() }, (args) =>
      game.giveStoryItem(args.character, args.name, args.note),
    ),
    action(
      'npc_roll',
      'Roll a d20 for somebody of the story who has no sheet, openly or in secret, and with versus have a player character try to reach the total with an ability check.',
      {
        name: z.string().trim().min(1).max(60),
        bonus: z.number().int().min(-10).max(30).optional(),
        dc: z.number().int().min(1).max(40).optional(),
        secret: z.boolean().optional(),
        versus: character.optional(),
        skill: z.enum(SKILLS as [Skill, ...Skill[]]).optional(),
        ability: z.enum(ABILITIES).optional(),
        reason: z.string().trim().max(80).optional(),
      },
      (args) =>
        game.gmNpcRoll({
          name: args.name,
          bonus: args.bonus ?? 0,
          ...(args.dc !== undefined ? { dc: args.dc } : {}),
          ...(args.secret ? { secret: true } : {}),
          ...(args.reason ? { reason: args.reason } : {}),
          ...(args.versus ? { against: { characterId: args.versus, ...(args.skill ? { skill: args.skill } : {}), ...(args.ability ? { ability: args.ability } : {}) } } : {}),
        }),
    ),
    action(
      'area_damage',
      'One danger for several creatures at once, in a fight or outside one: everyone named makes the saving throw and takes the damage, rolled once, or the condition. Without names it is the whole party.',
      {
        reason,
        targets: z.array(z.string().min(1).max(80)).max(40).optional(),
        ability: z.enum(ABILITIES),
        dc: z.number().int().min(1).max(40),
        damage: z.string().trim().min(1).max(40).optional(),
        damage_type: z.enum(DAMAGE_TYPES).optional(),
        half: z.boolean().optional(),
        condition: z.enum(LASTING_CONDITIONS as unknown as [ConditionId, ...ConditionId[]]).optional(),
      },
      (args) =>
        game.gmHazard({
          source: args.reason,
          ability: args.ability,
          dc: args.dc,
          ...(args.targets ? { who: args.targets } : {}),
          ...(args.damage ? { damage: { dice: args.damage, type: args.damage_type ?? 'bludgeoning', ...(args.half ? { half: true } : {}) } } : {}),
          ...(args.condition ? { condition: args.condition } : {}),
        }),
    ),
    action(
      'give_condition',
      'Give a player character a condition with no roll about it. hours says how long it lasts: up to 1 ends with any rest, up to 8 with a Long Rest, more lasts until it is cured.',
      { character, condition: z.enum(LASTING_CONDITIONS as unknown as [ConditionId, ...ConditionId[]]), hours: z.number().int().min(1).max(720).optional(), reason },
      (args) => game.giveCondition(args.character, args.condition, args.hours ?? 1, args.reason),
    ),
    action('end_rest', 'Do not wait any longer for the players who have not chosen what to do with the Short Rest: the game chooses for them.', {}, () => game.gmEndRest()),
    action('withdraw_roll', 'Take back a check or a saving throw that still waits for its player.', {}, () => game.gmWithdrawRoll()),
  ];
  const amendingScenario = [
    action(
      'amend_scenario',
      'Set right what was recorded by mistake: a flag, a clue, the step of a clock, whether a reward was given. Only the record changes.',
      {
        flag: z.object({ id: z.string().max(60), on: z.boolean() }).optional(),
        clock: z.object({ id: z.string().max(60), step: z.number().int().min(0).max(8) }).optional(),
        reward: z.object({ id: z.string().max(60), given: z.boolean() }).optional(),
        clue: z.object({ id: z.string().max(60), on: z.boolean() }).optional(),
      },
      (args) => game.amendScenario({ ...(args.flag ? { flag: args.flag } : {}), ...(args.clock ? { clock: args.clock } : {}), ...(args.reward ? { reward: args.reward } : {}), ...(args.clue ? { clue: args.clue } : {}) }),
    ),
  ];
  // In a fight, for a player in the GM's seat: what the rules would not do by themselves, and one step back.
  const inFight = [
    action(
      'adjust_combatant',
      'In a fight, set a creature right by hand: its Hit Points, temporary Hit Points, a condition on or off, for a monster a name, Hit Point maximum (hp_max) and Armor Class (ac) of its own, the square it stands on (x and y), which Legendary Action it takes first (legendary: a name, "none" or "choose"), whose side a monster is on, knocked out or dead, an Action spent on what it did in words, or take it out of the fight.',
      {
        combatant: z.string().min(1).max(80),
        hp: z.number().int().min(0).max(2000).optional(),
        temp_hp: z.number().int().min(0).max(500).optional(),
        add_condition: z.enum(CONDITIONS).optional(),
        end_condition: z.enum(CONDITIONS).optional(),
        side: z.enum(['party', 'enemy', 'neutral']).optional(),
        state: z.enum(['unconscious', 'dead']).optional(),
        spend: z.enum(['action', 'bonus']).optional(),
        remove: z.boolean().optional(),
        x: z.number().int().min(0).max(200).optional(),
        y: z.number().int().min(0).max(200).optional(),
        legendary: z.string().max(80).optional(),
        name: z.string().trim().min(1).max(60).optional(),
        hp_max: z.number().int().min(1).max(2000).optional(),
        ac: z.number().int().min(1).max(40).optional(),
      },
      (args) =>
        game.gmAdjust(args.combatant, {
          ...(args.hp !== undefined ? { hp: args.hp } : {}),
          ...(args.temp_hp !== undefined ? { tempHp: args.temp_hp } : {}),
          ...(args.add_condition ? { addCondition: args.add_condition } : {}),
          ...(args.end_condition ? { endCondition: args.end_condition } : {}),
          ...(args.side ? { side: args.side } : {}),
          ...(args.state ? { state: args.state } : {}),
          ...(args.spend ? { spend: args.spend } : {}),
          ...(args.remove ? { remove: true as const } : {}),
          ...(args.name ? { name: args.name } : {}),
          ...(args.hp_max !== undefined ? { hpMax: args.hp_max } : {}),
          ...(args.ac !== undefined ? { ac: args.ac } : {}),
          ...(args.x !== undefined && args.y !== undefined ? { at: { x: args.x, y: args.y } } : {}),
          // 'choose' gives the choice back to the game, 'none' holds its Legendary Actions back, anything else is the one to take first.
          ...(args.legendary !== undefined ? { legendary: args.legendary === 'choose' ? null : args.legendary === 'none' ? '' : args.legendary } : {}),
        }),
    ),
    action(
      'add_monsters',
      'In a fight, bring more creatures in, against the party or to its help. They appear beside one of their side that is already there.',
      {
        monsters: z
          .array(z.object({ monster: z.string().min(1).max(80), count: z.number().int().min(1).max(12).optional(), name: z.string().max(60).optional(), hp_max: z.number().int().min(1).max(2000).optional(), ac: z.number().int().min(1).max(40).optional() }))
          .min(1)
          .max(6),
        side: z.enum(['enemy', 'party']).optional(),
      },
      (args) =>
        game.gmReinforce(
          args.monsters.map((entry) => ({
            monster: entry.monster,
            ...(entry.count !== undefined ? { count: entry.count } : {}),
            ...(entry.name ? { name: entry.name } : {}),
            ...(entry.hp_max !== undefined ? { hpMax: entry.hp_max } : {}),
            ...(entry.ac !== undefined ? { ac: entry.ac } : {}),
          })),
          args.side,
        ),
    ),
    action('monster_spell', 'In a fight, have the enemy whose turn it is cast one of its spells. The game aims it unless a target is named.', { spell: z.string().min(1).max(80), target: z.string().max(80).optional() }, (args) => game.gmCast(args.spell, args.target || undefined)),
    action('undo_move', 'In a fight, take the last move back: Hit Points, the turn order and what was spent are as before it.', {}, () => game.gmUndo()),
  ];
  // `every`: all of them, whatever the game offers right now, for a screen that draws their forms once.
  const offered = [...core, ...(every || game.raisable.length > 0 ? raising : []), ...(every || game.scenario !== null ? scenario : [])];
  return seat === 'ai' ? [...offered, ...(takesItems(game) ? taking : [])] : [...offered, ...amending, ...(every || game.scenario !== null ? amendingScenario : []), ...(every || game.combatView() !== null ? inFight : [])];
}

