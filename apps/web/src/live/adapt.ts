import { classLine, diceOf, type CombatLogEvent, type CombatView, type SeenCharacter, type TableView } from '@dnd/shared';
import { SKILL_ABILITY, exhaustionName, plainDamage, rollReason, termName } from '../labels.ts';
import type { CastOption, LandedRoll, PartyMember, RollRequest, SpellItem, SpellStat } from '../model.ts';

const ABILITY_ORDER = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;

function damageText(dice: string, modifier: number): string {
  return modifier === 0 ? dice : plainDamage(`${dice}${modifier > 0 ? '+' : '-'}${Math.abs(modifier)}`);
}

/** A spell the server offers outside a fight. */
const castOption = (view: NonNullable<SeenCharacter['casts']>[number], casterId: string, spells: SeenCharacter['sheet']['spells']): CastOption => ({
  spell: view.spell,
  from: view.from ?? null,
  level: view.from?.level ?? spells.find((spell) => spell.index === view.spell)?.level ?? 0,
  slotLevels: view.slotLevels,
  fightOnly: view.fightOnly ?? false,
  ...(view.narrative ? { narrative: true } : {}),
  free: view.free ?? false,
  ritual: view.ritual ?? false,
  freeFor: view.freeSelf ? casterId : null,
  targets: view.targets ?? null,
  choices: view.choices ?? [],
  rolls: view.rolls ?? {},
});

const spellStat = (spell: SeenCharacter['sheet']['spells'][number]): SpellStat => ({
  key: spell.index,
  name: spell.name,
  level: spell.level,
  concentration: spell.concentration,
  ritual: spell.ritual,
  ritualOnly: spell.ritualOnly ?? false,
});

const byLevel = (a: SpellStat, b: SpellStat) => a.level - b.level || a.name.localeCompare(b.name);

/** The spells the character's magic items cast, item by item. */
function spellItems({ sheet, charges, resources }: SeenCharacter): SpellItem[] {
  const spells = sheet.gearSpells ?? [];
  return [...new Map(spells.map(({ from, item }) => [from, item]))].map(([key, name]) => ({
    key,
    name,
    charges: charges?.[key] ?? null,
    spells: spells
      .filter(({ from }) => from === key)
      .map((spell) => ({ ...spellStat(spell), level: spell.castLevel, ritual: false, spent: spell.pool !== undefined && (resources?.[spell.pool] ?? spell.cost) < spell.cost }))
      // A spell can wait in an item several times at one level.
      .filter((spell, at, list) => list.findIndex(({ key, level }) => key === spell.key && level === spell.level) === at)
      .sort(byLevel),
  }));
}

/** Who sits at the table and which character is whose, by username. */
export interface Seats {
  me: string;
  myCharacterId: string | null;
  /** Who speaks for which character. */
  claims: Readonly<Record<string, string>>;
  /** Whom each character belongs to. */
  owners: Readonly<Record<string, string>>;
  members: TableView['members'];
}

/**
 * Turns the server's character views into what the screens draw. Nothing is
 * worked out here: every number is copied from the rules engine's sheet.
 */
export function toPartyMembers(
  party: readonly SeenCharacter[],
  { me, myCharacterId, claims, owners, members }: Seats,
  combat: CombatView | null,
  /** The characters whose action of this round is in. */
  spoken: ReadonlySet<string> = new Set(),
): PartyMember[] {
  return party.map((view) => {
    const owner = owners[view.id];
    const mine = owner === undefined || owner === me;
    // A character nobody made is spoken for by whoever picked it.
    const seat = members.find((member) => member.username === (owner ?? claims[view.id]));
    const online = owner === undefined || seat?.online === true;
    // Left out by the server for another player's character: not known is not the same as used up, so nothing is drawn.
    const { sheet, slots, resources } = view;
    const combatant = combat?.combatants.find((entry) => entry.kind === 'character' && entry.ref === view.id);
    const skills = (Object.keys(sheet.skills) as Array<keyof typeof sheet.skills>).sort().map((key) => ({
      key,
      ability: SKILL_ABILITY[key] ?? '',
      modifier: sheet.skills[key],
      proficient: sheet.skillProficiencies.includes(key),
    }));
    return {
      id: view.id,
      name: sheet.name,
      className: sheet.className,
      ...(sheet.classes ? { classLine: classLine(sheet) } : {}),
      species: termName(sheet.speciesId),
      level: sheet.level,
      // During a fight the combatant carries the live Hit Points; the sheet catches up when it ends.
      hp: {
        current: combatant?.hp ?? view.hp,
        max: combatant?.hpMax ?? view.hpMax,
        temp: combatant?.tempHp ?? view.tempHp,
      },
      armorClass: view.armorClass,
      armorClassFrom: view.armorClassFrom,
      unarmored: view.unarmored ?? [],
      speed: view.speed,
      saves: ABILITY_ORDER.map((key) => ({ key, modifier: sheet.savingThrows[key] })),
      passivePerception: sheet.passivePerception,
      hitDice: { left: view.hitDiceLeft, sides: view.hitDice?.[0] ?? sheet.hitDie, ...(new Set(view.hitDice).size > 1 && view.hitDice ? { dice: diceOf(view.hitDice) } : {}) },
      // A connected player's characters are theirs alone, also the ones they do not speak for right now.
      player: claims[view.id] ?? (!mine && online ? owner : null),
      conditions: [...(combatant?.conditions ?? view.conditions?.map(({ id }) => id) ?? []).map(termName), ...(view.exhaustion ? [exhaustionName(view.exhaustion)] : [])],
      lasting: view.conditions ?? [],
      ...(view.exhaustion ? { exhaustion: view.exhaustion } : {}),
      ...(view.hunger ? { hunger: view.hunger } : {}),
      ...(view.curses?.length ? { curses: view.curses } : {}),
      ...(sheet.vulnerabilities?.length ? { vulnerabilities: sheet.vulnerabilities } : {}),
      ...(view.thirst ? { thirst: view.thirst } : {}),
      dead: view.dead,
      mine,
      // A player whose line dropped keeps the place for a while.
      connected: online && !seat?.away,
      submitted: spoken.has(view.id),
      isMe: view.id === myCharacterId,
      abilities: ABILITY_ORDER.map((key) => ({ key, score: sheet.abilities[key], modifier: sheet.abilityModifiers[key] })),
      skills,
      ...(view.longEffects?.length ? { longEffects: view.longEffects } : {}),
      ...(view.running?.length ? { running: view.running } : {}),
      ...(view.companions?.length ? { companions: view.companions } : {}),
      attacks: view.attacks.map((attack) => ({
        weapon: attack.weapon,
        name: attack.name,
        attackBonus: attack.attackBonus,
        damage: damageText(attack.damageDice, attack.damageModifier),
        damageType: termName(attack.damageType),
      })),
      spellcasting: sheet.spellcasting
        ? {
            ability: sheet.spellcasting.ability,
            saveDc: sheet.spellcasting.saveDc,
            attackBonus: sheet.spellcasting.attackBonus,
          }
        : null,
      ...((sheet.classes?.filter((part) => part.spellcasting).length ?? 0) > 1
        ? { casters: sheet.classes!.flatMap(({ className, spellcasting }) => (spellcasting ? [{ className, ability: spellcasting.ability, saveDc: spellcasting.saveDc, attackBonus: spellcasting.attackBonus }] : [])) }
        : {}),
      spellSlots: slots
        ? (sheet.spellcasting?.slotsMax ?? []).map((max, index) => ({ level: index + 1, left: slots[index] ?? 0, max })).filter((slot) => slot.max > 0)
        : [],
      spells: sheet.spells
        .map(spellStat)
        .sort(byLevel),
      spellItems: spellItems(view),
      ...((view.casts || view.itemCasts) && !combat
        ? { casts: [...(view.casts ?? []), ...(view.itemCasts ?? [])].map((cast) => castOption(cast, view.id, sheet.spells)) }
        : {}),
      ...(view.lacking && !combat ? { lacking: view.lacking } : {}),
      ...(view.itemPowers && !combat ? { itemPowers: view.itemPowers } : {}),
      ...(view.storing && !combat ? { storing: view.storing } : {}),
      resources: resources ? Object.entries(sheet.resourcesMax).map(([key, max]) => ({ key, left: resources[key] ?? 0, max, ...(view.waits?.[key] ? { waits: view.waits[key] } : {}) })) : [],
      heroicInspiration: view.heroicInspiration,
      xp: { current: view.xp, next: view.xpForNextLevel ?? null },
      progress: {
        build: view.build,
        sheet,
        levelUpFields: view.canLevelUp ? (view.levelUpFields ?? []) : null,
        ...(view.canLevelUp && view.levelUpClasses ? { levelUpClasses: view.levelUpClasses } : {}),
        ...(view.spellChanges ? { spellChanges: view.spellChanges } : {}),
        spellChange: view.spellChange ?? null,
        restChoices: view.restChoices ?? [],
        crafting: view.crafting?.options ?? [],
        portent: view.portent ?? [],
      },
      equipment: {
        gp: view.gp,
        ...(view.load ? { load: view.load } : {}),
        items: view.inventory
          .filter((item) => item.count > 0)
          .map((item) => ({
            key: item.key,
            index: item.index,
            name: item.name,
            count: item.count,
            wear: item.wear ?? null,
            worn: item.on ?? false,
            armorClass: item.armorClass ?? null,
            use: item.use ?? null,
            drinkers: item.drinkers ?? null,
            note: item.note ?? null,
            gp: item.gp ?? null,
            ...(item.casting ? { casting: item.casting } : {}),
            magic: item.magic ?? null,
            charges: view.charges?.[item.key] ?? null,
            stored: view.stored?.[item.key] ?? null,
            inTheWay: view.inventory.filter(({ key }) => item.inTheWay?.includes(key)).map(({ name }) => name),
          })),
        attunement: { taken: view.attunement.attuned.length + view.attunement.forming.length, limit: view.attunement.limit },
      },
      automatic: view.automatic,
      ...(view.emptyHand === undefined ? {} : { emptyHand: view.emptyHand }),
    };
  });
}

/**
 * The roll a player just made in a fight, taken out of the fight's report, so that the one who
 * rolled sees the die land. Null while the report has no such roll.
 */
export function rollInFight(event: CombatLogEvent, request: RollRequest): LandedRoll | null {
  const { characterId, characterName, roll } = request;
  const who = { characterId, characterName, reason: rollReason(request) };
  switch (roll) {
    case 'attack': {
      const attack = findEvent(event, 'attack', (entry) => entry.attackerId === characterId);
      if (!attack?.roll) return null;
      return { type: 'fight_roll', roll, ...who, ...attack.roll, result: attack.critical ? 'critical' : attack.hit ? 'hit' : 'miss' };
    }
    case 'death': {
      const save = findEvent(event, 'death_save', (entry) => entry.combatantId === characterId);
      if (!save) return null;
      const { natural, modifier: added = 0, successes, failures, result } = save;
      // The report says only what the bonuses come to: past the fixed ones the rest is what a single die, such as Bless, showed.
      const dice = request.bonuses.filter((bonus) => bonus.dice);
      const fixed = request.bonuses.reduce((sum, { value = 0 }) => sum + value, 0);
      const [die] = dice.length === 1 && added !== fixed ? dice : [];
      const modifier = die ? fixed : added;
      return { type: 'fight_roll', roll, ...who, mode: request.mode, rolls: [natural], natural, modifier, ...(die ? { extra: [{ label: die.label, value: added - fixed }] } : {}), total: natural + added, result, deathSaves: { successes, failures } };
    }
    case 'initiative': {
      const place = findEvent(event, 'combat_start', () => true)?.order.find((entry) => entry.id === characterId);
      if (!place) return null;
      const { natural, initiative } = place;
      return { type: 'fight_roll', roll, ...who, mode: request.mode, rolls: [natural], natural, modifier: initiative - natural, total: initiative, result: null };
    }
    case 'save': {
      const save = findEvent(event, 'save', (entry) => entry.combatantId === characterId);
      if (!save?.roll) return null;
      // An enemy keeps its DC to itself; 0 shows none.
      return { seq: event.seq, at: event.at, type: 'saving_throw', ...who, ...save.roll, ability: save.ability, dc: save.dc ?? 0, success: save.success };
    }
    case 'check': {
      const check = findEvent(event, 'check', (entry) => entry.combatantId === characterId);
      if (!check?.roll) return null;
      const { ability = '', skill } = request;
      return { seq: event.seq, at: event.at, type: 'ability_check', ...who, ...check.roll, ability, ...(skill ? { skill } : {}), dc: check.dc ?? 0, success: check.success };
    }
  }
}

type FightEvent = CombatLogEvent['events'][number];

/** The last entry of this type in the fight's report that fits. */
function findEvent<T extends FightEvent['type']>(event: CombatLogEvent, type: T, fits: (entry: Extract<FightEvent, { type: T }>) => boolean) {
  return event.events.findLast((entry): entry is Extract<FightEvent, { type: T }> => entry.type === type && fits(entry as Extract<FightEvent, { type: T }>));
}
