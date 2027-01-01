import { levelIn, sheetClasses } from '../class-parts.ts';
import type { Character, CharacterSettings, CharacterSheet, CharacterView, InventoryView, KnownSpell } from '../character.ts';
import type { InventoryItem } from '../classes.ts';
import { weaponKind, type Content } from '../content.ts';
import { itemKey, itemRef, weaponOf } from '../gear.ts';
import { COMPONENT_POUCH, SPELLBOOK, SPELL_MATERIALS, focusKinds, focusOf, forCasting, materialOf, missingMaterial, pickMaterial, spellsServed, type MaterialPart, type MissingMaterial, type FocusKind } from '../spell-components.ts';
import { RuleError, type CastingKit, type Combatant } from './types.ts';

/**
 * The spell components rule in play. A combatant has a `kit` only at a table
 * that plays with the rule, and then only a character: a monster casts
 * without components, and so does everybody at every other table, exactly as
 * before the rule was there.
 */

/** What the character casts with: the things in its pack that are good for it, and what each of its spells asks for. */
export function castingKit(character: Pick<Character, 'inventory'>, spells: readonly KnownSpell[], content: Content): CastingKit {
  const bag: Record<string, number> = {};
  for (const item of character.inventory) if (item.count > 0 && forCasting(item)) bag[itemKey(item)] = (bag[itemKey(item)] ?? 0) + item.count;
  return { bag, asks: Object.fromEntries(spells.map(({ index, waives }) => [index, (content.spell(index)?.components ?? []).filter((letter) => !waives?.includes(letter)).join('')])) };
}

/** Something was put into the character's hands in the middle of a fight: from now on it casts with that too. */
export function intoKit(c: Combatant, items: ReadonlyArray<Pick<InventoryItem, 'index' | 'base' | 'count'>>): void {
  if (!c.kit) return;
  for (const item of items) if (forCasting(item)) c.kit.bag[itemKey(item)] = (c.kit.bag[itemKey(item)] ?? 0) + item.count;
}

const has = (c: Combatant, feature: string): boolean => (c.sheet?.features as readonly string[] | undefined)?.includes(feature) === true;

/** Spells a feature lets its owner cast without their Material components: Dragon Companion, Fey Reinforcements. */
const WAIVED: Readonly<Record<string, string>> = { 'summon-dragon': 'dragon-companion', 'summon-fey': 'fey-reinforcements' };

/** What of a spell's components matters here: the ones the kit knows, less what waives them. */
export interface Asked {
  spell: string;
  name: string;
  /** Gestures. */
  somatic: boolean;
  /** A Material component without a price that is not used up: a focus or a pouch stands in for it. */
  plain: boolean;
  parts: readonly MaterialPart[];
}

/** How a casting is made, where that changes what it asks for. */
export interface CastingWay {
  /** Subtle Spell and Psionic Sorcery: no words, no gestures, and no Material components but those with a price or used up. */
  subtle?: boolean;
  /** For how many targets; a component that is asked for each of them is there as often. */
  targets?: number;
}

/** What casting the spell asks of a character at a table with the rule; undefined where it asks for nothing. */
export function asked(c: Combatant, spell: Pick<KnownSpell, 'source' | 'name'> & { index?: string; again?: true }, way: CastingWay = {}): Asked | undefined {
  // A magic item's spell has no components, one granted by a prayer or a Wish names none here, and one at work asks for nothing again.
  if (!c.kit || !spell.index || spell.source === 'item' || spell.again) return undefined;
  const letters = c.kit.asks[spell.index] ?? '';
  const waived = WAIVED[spell.index];
  const material = letters.includes('M') && !(waived && has(c, waived));
  const parts = material ? (SPELL_MATERIALS[spell.index] ?? []) : [];
  // In a Beast's form the gear is part of the body: what lets the Druid cast there (Beast Spells, Circle Forms) does without the rest.
  const shaped = c.form !== undefined;
  return {
    spell: spell.index,
    name: spell.name,
    somatic: letters.includes('S') && !way.subtle && !shaped,
    plain: material && parts.length === 0 && !way.subtle && !shaped,
    parts,
  };
}

/** The kinds of Spellcasting Focus the character can use. One that casts with several classes may use the focus of each. */
export const fociKinds = (sheet: CharacterSheet): FocusKind[] => sheetClasses(sheet).flatMap((part) => focusOf(part) ?? []);

/** The Spellcasting Focuses the character has at hand, by the key of the bag entry; '' for one a feature gives it, which is always there. */
export function fociOf(c: Combatant): string[] {
  const { kit, sheet } = c;
  if (!kit || !sheet) return [];
  const kinds = fociKinds(sheet);
  const carried = Object.entries(kit.bag).flatMap(([key, count]) => {
    const item = itemRef(key);
    return count > 0 && (focusKinds(item).some((kind) => kinds.includes(kind)) || (levelIn(sheet, 'wizard') > 0 && item.index === SPELLBOOK)) ? [key] : [];
  });
  // Pact of the Blade: the pact weapon. College of Valor: any Simple or Martial weapon.
  const weapons = (c.weapons ?? []).filter(({ def }) => (sheet.pactWeapon !== undefined && weaponKind(def) === sheet.pactWeapon) || has(c, 'combat-inspiration')).map(({ def }) => def.index);
  // Pact of the Tome: the Book of Shadows. Circle of the Stars: the Star Map.
  const given = sheet.invocations.some((entry) => entry.id === 'pact-of-the-tome') || has(c, 'star-map') ? [''] : [];
  return [...new Set([...carried, ...weapons, ...given])];
}

export const hasPouch = (c: Combatant): boolean => (c.kit?.bag[COMPONENT_POUCH] ?? 0) > 0;

/** How many of a thing in the kit are left. What can be thrown or drunk in a fight as well (Holy Water) is counted with that. */
const left = (c: Combatant, key: string): number => (c.items && key in c.items ? c.items[key]! : (c.kit?.bag[key] ?? 0));

/** The priced components in the kit that are left, by index. */
const stock = (c: Combatant): Record<string, number> => Object.fromEntries(Object.keys(c.kit?.bag ?? {}).filter((key) => materialOf(key)).map((key) => [key, left(c, key)]));

function holds(c: Combatant, part: MaterialPart, targets: number): boolean {
  if (part.kind === 'coins') return (c.gp ?? 0) >= part.gp * (part.each ? targets : 1);
  if (part.kind === 'weapon' || part.kind === 'melee-weapon') return (c.weapons ?? []).some(({ def }) => def.index !== 'psychic-blade' && (part.kind === 'weapon' || !def.ranged));
  return pickMaterial(part, stock(c), targets) !== undefined;
}

/** The priced components the character lacks for a casting. */
export const lacking = (c: Combatant, need: Asked, way: CastingWay = {}): MissingMaterial[] => need.parts.filter((part) => !holds(c, part, way.targets ?? 1)).map((part) => missingMaterial(part, way.targets));

/** "diamond (300 GP)", "4 x ivory-strip (50 GP)", "ruby-dust (1500 GP in all)": how a refusal names what is missing. */
const worded = ({ kind, gp, count, total }: MissingMaterial): string => (total ? `${kind} (${gp} GP in all)` : count > 1 ? `${count} x ${kind} (${gp} GP)` : `${kind} (${gp} GP)`);

/** Why the character lacks the components of the spell, if it does. */
export function componentsMissing(c: Combatant, spell: Parameters<typeof asked>[1], way: CastingWay = {}): RuleError | undefined {
  const need = asked(c, spell, way);
  if (!need) return undefined;
  const missing = lacking(c, need, way);
  if (missing.length > 0) return new RuleError('no-material', `${need.name} needs Material components ${c.name} does not carry: ${missing.map(worded).join(', ')}`);
  if (need.plain && !hasPouch(c) && fociOf(c).length === 0) return new RuleError('no-focus', `${need.name} needs a Spellcasting Focus or a Component Pouch, and ${c.name} has neither`);
  return undefined;
}

/** Takes out of the pack what the casting uses up. What has only to be there stays. */
export function useUp(c: Combatant, spell: Parameters<typeof asked>[1], way: CastingWay = {}): void {
  const need = asked(c, spell, way);
  if (!c.kit || !need) return;
  for (const part of need.parts) {
    if (!part.spent) continue;
    if (part.kind === 'coins') {
      if (c.gp !== undefined) c.gp = Math.round((c.gp - part.gp) * 100) / 100;
      continue;
    }
    for (const [key, count] of Object.entries(pickMaterial(part, stock(c), way.targets) ?? {})) {
      if (c.items && key in c.items) c.items[key]! -= count;
      else {
        c.kit.bag[key]! -= count;
        c.kit.used = { ...c.kit.used, [key]: (c.kit.used?.[key] ?? 0) + count };
      }
    }
  }
}

/** The classes that fight with spells first. */
export const CASTERS: readonly string[] = ['druid', 'sorcerer', 'warlock', 'wizard'];

/** Whether the turn ends with a hand empty: as the player chose, and until then for the classes that fight with spells first. */
export const keepsHandEmpty = (sheet: Pick<CharacterSheet, 'classId' | 'classes'>, settings: Pick<CharacterSettings, 'emptyHand'> | undefined): boolean => settings?.emptyHand ?? castsFirst(sheet);

/** Whether the character fights with spells first: of several classes, when most of its levels are in those that do. */
export function castsFirst(sheet: Pick<CharacterSheet, 'classId' | 'classes'>): boolean {
  if (!sheet.classes) return CASTERS.includes(sheet.classId);
  const levels = (casters: boolean): number => sheet.classes!.reduce((total, part) => total + (CASTERS.includes(part.classId) === casters ? part.level : 0), 0);
  return levels(true) > levels(false);
}

/** At a table with the rule: the characters' bags with what each thing is good for when its bearer casts. */
export function withComponentUses(views: readonly CharacterView[], content: Content): CharacterView[] {
  return views.map((view) => {
    const { sheet } = view;
    const kinds = fociKinds(sheet);
    const casts = sheet.spells.some((spell) => spell.source !== 'item');
    const knows = new Set(sheet.spells.map((spell) => spell.index));
    return {
      ...view,
      ...(casts ? { emptyHand: keepsHandEmpty(sheet, view.settings) } : {}),
      inventory: view.inventory.map((item): InventoryView => {
        const weapon = weaponOf(item, content);
        const armed = weapon !== undefined && (weaponKind(weapon) === sheet.pactWeapon || sheet.features.includes('combat-inspiration'));
        const focus = casts && (armed || focusKinds(item).some((kind) => kinds.includes(kind)) || item.index === COMPONENT_POUCH || (levelIn(sheet, 'wizard') > 0 && item.index === SPELLBOOK));
        const spells = spellsServed(item.index);
        const own = spells.filter((spell) => knows.has(spell));
        return focus || spells.length > 0 ? { ...item, casting: { ...(focus ? { focus: true as const } : {}), ...(spells.length > 0 ? { spells } : {}), ...(own.length > 0 ? { own } : {}) } } : item;
      }),
    };
  });
}

/** The characters who know a spell that needs a focus or a pouch, and carry neither: whom a table that turns the rule on has to tell. */
export function withoutFocus(party: readonly Combatant[]): Combatant[] {
  return party.filter((c) => c.kit && !hasPouch(c) && fociOf(c).length === 0 && (c.sheet?.spells ?? []).some((known) => asked(c, known)?.plain));
}
