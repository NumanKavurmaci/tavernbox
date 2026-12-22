import type { CombatLogEvent, CombatView, SeenCharacter, TableView } from '@dnd/shared';
import { plainDamage, rollReason, SKILL_ABILITY, termName } from '../labels.ts';
import type { LandedRoll, PartyMember, RollRequest } from '../model.ts';

const ABILITY_ORDER = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;

function damageText(dice: string, modifier: number): string {
  return modifier === 0 ? dice : plainDamage(`${dice}${modifier > 0 ? '+' : '-'}${Math.abs(modifier)}`);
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
): PartyMember[] {
  return party.map((view) => {
    const owner = owners[view.id];
    const mine = owner === undefined || owner === me;
    const online = owner === undefined || members.some((member) => member.username === owner && member.online);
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
      species: termName(sheet.speciesId),
      level: sheet.level,
      // During a fight the combatant carries the live Hit Points; the sheet catches up when it ends.
      hp: {
        current: combatant?.hp ?? view.hp,
        max: combatant?.hpMax ?? view.hpMax,
        temp: combatant?.tempHp ?? view.tempHp,
      },
      armorClass: view.armorClass,
      speed: view.speed,
      // A connected player's characters are theirs alone, also the ones they do not speak for right now.
      player: claims[view.id] ?? (!mine && online ? owner : null),
      conditions: (combatant?.conditions ?? view.conditions?.map(({ id }) => id) ?? []).map(termName),
      lasting: view.conditions ?? [],
      dead: view.dead,
      mine,
      connected: online,
      submitted: false,
      isMe: view.id === myCharacterId,
      abilities: ABILITY_ORDER.map((key) => ({ key, score: sheet.abilities[key], modifier: sheet.abilityModifiers[key] })),
      skills,
      attacks: view.attacks.map((attack) => ({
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
      spellSlots: slots
        ? (sheet.spellcasting?.slotsMax ?? []).map((max, index) => ({ level: index + 1, left: slots[index] ?? 0, max })).filter((slot) => slot.max > 0)
        : [],
      spells: sheet.spells
        .map((spell) => ({
          key: spell.index,
          name: spell.name,
          level: spell.level,
          concentration: spell.concentration,
          ritual: spell.ritual,
        }))
        .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name)),
      resources: resources ? Object.entries(sheet.resourcesMax).map(([key, max]) => ({ key, left: resources[key] ?? 0, max })) : [],
      heroicInspiration: view.heroicInspiration,
      xp: { current: view.xp, next: view.xpForNextLevel ?? null },
      progress: {
        build: view.build,
        sheet,
        levelUpFields: view.canLevelUp ? (view.levelUpFields ?? []) : null,
        spellChange: view.spellChange ?? null,
        restChoices: view.restChoices ?? [],
        crafting: view.crafting?.options ?? [],
        portent: view.portent ?? [],
      },
      equipment: {
        gp: view.gp,
        items: view.inventory
          .filter((item) => item.count > 0)
          .map((item) => ({
            index: item.index,
            name: item.name,
            count: item.count,
            wear: item.wear ?? null,
            worn: item.wear === 'shield' ? view.equipped.shield : item.index === view.equipped.armor,
            armorClass: item.armorClass ?? null,
            use: item.use ?? null,
            drinkers: item.drinkers ?? null,
            note: item.note ?? null,
            gp: item.gp ?? null,
          })),
      },
      automatic: view.automatic,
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
      const { natural, successes, failures, result } = save;
      return { type: 'fight_roll', roll, ...who, mode: request.mode, rolls: [natural], natural, modifier: 0, total: natural, result, deathSaves: { successes, failures } };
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
