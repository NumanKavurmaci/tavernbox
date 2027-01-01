import { inHand } from './hands.ts';
import { SIZES, type AreaShape, type Size } from '../content.ts';
import { aimOf, canLand, coverFromPoint, cubeSide, feetToPoint, shapeCells, shapeOrigin, type Leap } from './areas.ts';
import {
  CELL_FEET,
  canStand,
  cellsOf,
  coverBetween,
  feetBetween,
  footprint,
  highGround,
  isIn,
  middleOf,
  pathTo,
  reachable,
  regionAt,
  slide,
  type Board,
  type Cell,
  type Ground,
  type Cover,
  type MoveRules,
  type Passage,
  type Point,
  type Step,
} from './grid.ts';
import { INCAPACITATING, currentId, type Aim, type Barrier, type Combatant, type EffectId, type Encounter, type Hazard, type LightSource, type Veil } from './types.ts';
import { traitOf } from '../modifiers.ts';
import { modsOf } from './bonuses.ts';

/**
 * Where creatures stand. Every question the rules ask about position goes
 * through this file, and so does every change of position: nothing else reads
 * or writes a combatant's zone, its square or its list of melee partners.
 *
 * A fight answers from its map: every creature stands on a square, and
 * distance, reach and the way from one square to another are measured there.
 * Its zone is the region of the map it stands in.
 *
 * Outside a fight (an encounter without turns, see `freeEncounter`) there is no
 * map and nobody stands anywhere: everyone is a step from everyone else, and
 * nobody walks.
 */

/** Stands for the cone, cube or emanation that starts from its caster, where a spell has no shape of its own. */
export const OWN_AREA_FEET = 15;

/** A region of the battle map, by its id: the name the story gives to that part of the ground. */
export type Place = string;

/* ------------------------------ the board ------------------------------ */

/** Feet a creature reaches with a melee attack, unless the weapon or the limb is longer. */
export const REACH = 5;
/** Feet a weapon with the Reach property reaches. */
const LONG_REACH = 10;

/** Feet a melee weapon reaches. */
export const weaponReach = (properties: readonly string[] | undefined): number => (properties?.includes('reach') ? LONG_REACH : REACH);

/**
 * Feet a creature threatens around itself: the longest reach among the melee
 * attacks it can make, a Reach weapon in hand or a monster's long limb.
 * Leaving that reach draws its Opportunity Attack.
 */
export function reachOf(c: Combatant): number {
  if (c.attacks) return Math.max(REACH, ...c.attacks.filter((attack) => attack.kind === 'melee').map((attack) => attack.reach ?? REACH));
  const held = (c.weapons ?? []).filter((carried) => carried.count > 0 && !carried.def.ranged && inHand(c, carried.def) && !(carried.def.properties.includes('two-handed') && c.hasShield));
  return Math.max(REACH, ...held.map((carried) => weaponReach(carried.def.properties)));
}

/** The same square of the board. */
export const sameSquare = (a: Cell, b: Cell): boolean => a.x === b.x && a.y === b.y;

/** What has a creature in its own space and takes it along: the mount it rides, or the creature that swallowed it. */
const borne = (c: Combatant): { on: string; size: Size } | undefined => c.riding ?? c.inside;

/** Squares along one side of the space a creature takes up: its mount's while it rides, and that of whatever swallowed it. */
const side = (c: Combatant): number => footprint(borne(c)?.size ?? c.size);

/** Whoever's legs carry a creature across the board: its mount's while it rides, its own otherwise. */
export const legsOf = (enc: Encounter, c: Combatant): Combatant => (c.riding ? enc.combatants[c.riding.on] : undefined) ?? c;

/** A rider and the mount under it, a creature and what it swallowed: they are in the same space. */
const paired = (a: Combatant, b: Combatant): boolean => (borne(a)?.on ?? a.id) === (borne(b)?.on ?? b.id);

/** Total Cover lies between a swallowed creature and everything outside the creature that swallowed it. */
export const sealed = (a: Combatant, b: Combatant): boolean =>
  (a.inside !== undefined || b.inside !== undefined) && a.id !== b.id && (a.inside?.on ?? a.id) !== (b.inside?.on ?? b.id);

/** The creatures inside this one, the dead among them too. */
export const swallowedBy = (enc: Encounter, c: Combatant): Combatant[] => Object.values(enc.combatants).filter((other) => other.inside?.on === c.id);

/** Who rides this creature, if anyone does. */
export const riderOf = (enc: Encounter, mount: Combatant): Combatant | undefined => Object.values(enc.combatants).find((c) => c.riding?.on === mount.id && !c.dead);

/* ------------------------------- the map ------------------------------- */

/** What asks about the map: whoever walks and whatever takes effect (`way`), the eye (`sight`), or what is shot or thrown (`missile`). */
export type Passing = 'way' | 'sight' | 'missile';

/** What each kind of wall stops. */
const STOPS: Readonly<Record<Barrier['kind'], readonly Passing[]>> = { solid: ['way', 'sight', 'missile'], force: ['way', 'missile'], wind: ['missile'], globe: [], prismatic: ['sight', 'missile'] };

/** What a raised wall is to the map. */
const WALL: Ground = '#';

const walled = new WeakMap<readonly Barrier[], Partial<Record<Passing, Board>>>();

/**
 * The battle map as it is right now: the walls spells raised on it
 * (`Encounter.barriers`) are walls of the map for what they stop. Everything
 * in this file reads the map from here, so a wall is one thing to walking,
 * cover, areas and sight alike.
 */
function mapOf(enc: Encounter, passing: Passing = 'way'): Board | undefined {
  const { board, barriers } = enc;
  if (!board || !barriers?.length) return board;
  const made = walled.get(barriers) ?? {};
  walled.set(barriers, made);
  return (made[passing] ??= raised(board, barriers.filter((barrier) => STOPS[barrier.kind].includes(passing))));
}

function raised(board: Board, barriers: readonly Barrier[]): Board {
  if (barriers.length === 0) return board;
  const ground = board.ground.map((row) => [...row]);
  for (const { x, y } of barriers.flatMap((barrier) => barrier.cells)) if (ground[y]?.[x] !== undefined) ground[y]![x] = WALL;
  return { ...board, ground: ground.map((row) => row.join('')) };
}

/** The squares a wall would take, cut short where it would part the map in two: nobody is ever walled off from the fight. */
export function wallCells(enc: Encounter, cells: readonly Cell[]): Cell[] {
  const board = mapOf(enc);
  if (!board) return [];
  const open = (map: Board): number => {
    for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) if (canStand(map, { x, y })) return reachable(map, { x, y }, 1, Infinity).length + 1;
    return 0;
  };
  const free = cells.filter((cell) => canStand(board, cell));
  const before = open(board);
  for (let length = free.length; length > 0; length--) {
    const wall = free.slice(0, length);
    if (open(raised(board, [{ spell: '', castLevel: 0, name: '', casterId: '', kind: 'solid', cells: wall }])) === before - wall.length) return wall;
  }
  return [];
}

/** The squares a creature stands on. */
export const squaresOf = (c: Combatant): Cell[] => (c.at ? cellsOf(c.at, side(c)) : []);

/** How far an Antimagic Field reaches from the creature that carries it. */
export const ANTIMAGIC_FEET = 10;

/** The creatures that carry an Antimagic Field. */
export const fieldBearers = (enc: Encounter): Combatant[] => Object.values(enc.combatants).filter((c) => !c.dead && c.at !== undefined && c.effects.some((state) => state.id === 'antimagic-field'));

/** In the way on the board: the dead are not, nor is a creature that a spell sent elsewhere. */
/** On another plane for now: banished, or blinked to the Ethereal Plane. Nothing here reaches the creature, and it holds no square. */
export const elsewhere = (c: Pick<Combatant, 'effects'>): boolean => c.effects.some((state) => state.id === 'banished' || state.id === 'ethereal' || state.id === 'possessing');

/** On opposite sides of the fight. A neutral creature is hostile to nobody. */
export const hostile = (a: Pick<Combatant, 'side'>, b: Pick<Combatant, 'side'>): boolean => a.side !== b.side && a.side !== 'neutral' && b.side !== 'neutral';

const present = (c: Combatant): boolean => c.at !== undefined && !c.dead && !elsewhere(c);

/** Cannot act: such a creature lets others squeeze past and threatens nobody. */
const helpless = (c: Combatant): boolean => c.hp <= 0 || c.conditions.some((state) => INCAPACITATING.includes(state.id));

/** The effects that hold a creature in the air where it is: it does not move from there, and `value` feet are between it and the ground. */
export const HELD_ALOFT: readonly EffectId[] = ['levitate', 'reverse-gravity'];

/** Feet a spell holds a creature above the ground it is over: Levitate, Reverse Gravity. */
const aloft = (c: Combatant): number => c.effects.find((state) => HELD_ALOFT.includes(state.id))?.value ?? 0;

/**
 * Feet of height between two creatures that the map does not show. Wings
 * carry their bearer to any height, so whoever flies is level with everyone.
 */
const lift = (a: Combatant, b: Combatant): number => (flying(a) || flying(b) ? 0 : Math.abs(aloft(a) - aloft(b)));

/** Feet between two creatures. Outside a fight, with no map, everyone is a step from everyone else. */
const apart = (enc: Encounter, a: Combatant, b: Combatant): number =>
  a.id === b.id ? 0 : sealed(a, b) ? Infinity : mapOf(enc) && a.at && b.at ? Math.max(feetBetween(mapOf(enc)!, a.at, side(a), b.at, side(b)), lift(a, b)) : REACH;

/** Whether a creature is there to be next to: on the map, or anyone at all where there is none. */
const about = (enc: Encounter, c: Combatant): boolean => !mapOf(enc) || present(c);

/** Feet from a square a creature might stand on to another creature. */
const feetFrom = (enc: Encounter, c: Combatant, at: Cell, other: Combatant): number =>
  Math.max(feetBetween(mapOf(enc)!, at, side(c), other.at!, side(other)), lift(c, other));

/** Stands a creature on a square of the board. Nothing else writes where a creature is on the map. */
export function put(enc: Encounter, c: Combatant, at: Cell): void {
  if (!mapOf(enc)) throw new Error('This fight has no board to stand on');
  // A rider set down anywhere but where its mount stands is no longer in the saddle, and a swallowed creature set down elsewhere is out.
  const bearer = enc.combatants[borne(c)?.on ?? ''];
  if (borne(c) && !(bearer?.at && sameSquare(bearer.at, at))) {
    delete c.riding;
    delete c.inside;
  }
  c.at = { x: at.x, y: at.y };
  c.zone = regionAt(mapOf(enc)!, at, side(c)).id;
  // Whoever rides the creature goes where it goes, and so does what it swallowed.
  for (const other of Object.values(enc.combatants)) {
    if (borne(other)?.on !== c.id) continue;
    other.at = { x: at.x, y: at.y };
    other.zone = c.zone;
  }
}

/** Enemies that could strike a creature if it stood on this square: it is within the reach of each. */
const foesAt = (enc: Encounter, c: Combatant, at: Cell): Combatant[] =>
  Object.values(enc.combatants).filter(
    (other) => hostile(other, c) && present(other) && !helpless(other) && feetFrom(enc, c, at, other) <= reachOf(other) && coverAt(enc, other, other.at, c, at) !== 'total',
  );

/** Enemies whose reach a creature leaves with a step: each may make an Opportunity Attack before it is taken. */
export const leavers = (enc: Encounter, mover: Combatant, from: Cell, to: Cell): Combatant[] =>
  foesAt(enc, mover, from).filter((foe) => feetFrom(enc, mover, to, foe) > reachOf(foe));

/** Enemies whose reach a creature comes into with a step. */
export function comers(enc: Encounter, mover: Combatant, from: Cell, to: Cell): Combatant[] {
  const before = foesAt(enc, mover, from);
  return foesAt(enc, mover, to).filter((foe) => !before.includes(foe));
}

/* ------------------------- sight, cover and height ------------------------- */

/** The squares other creatures take up: each can give Half Cover to whoever stands behind it. */
const bodies = (enc: Encounter, ...except: Combatant[]): Cell[] =>
  Object.values(enc.combatants).flatMap((c) => (present(c) && !except.some((other) => other === c || paired(other, c)) ? cellsOf(c.at!, side(c)) : []));

/**
 * The cover one creature has from another, each on a square it stands on or
 * might stand on: walls, low things and whoever is in between. Two creatures
 * within 5 feet of each other have nothing between them but a wall.
 */
function coverAt(enc: Encounter, attacker: Combatant, from: Cell | undefined, target: Combatant, to: Cell | undefined, passing: Passing = 'way'): Cover {
  const board = mapOf(enc, passing);
  if (sealed(attacker, target)) return 'total';
  if (!board || !from || !to || attacker.id === target.id) return 'none';
  const close = feetBetween(board, from, side(attacker), to, side(target)) <= REACH;
  const cover = coverBetween(board, from, side(attacker), to, side(target), close ? [] : bodies(enc, attacker, target));
  return close && cover !== 'total' ? 'none' : cover;
}

/** A creature at least one size larger than the target stands between it and the viewer. */
export function screened(enc: Encounter, viewer: Combatant, target: Combatant): boolean {
  const board = mapOf(enc, 'sight');
  if (!board || !viewer.at || !target.at) return false;
  const bigger = Object.values(enc.combatants).filter((c) => present(c) && c.id !== viewer.id && c.id !== target.id && !paired(c, target) && SIZES.indexOf(c.size) > SIZES.indexOf(target.size));
  if (bigger.length === 0) return false;
  const cover = (bodies: Cell[]): Cover => coverBetween(board, viewer.at!, side(viewer), target.at!, side(target), bodies);
  return cover(bigger.flatMap((c) => cellsOf(c.at!, side(c)))) !== cover([]);
}

/** The cover a target has against an attack or an effect that starts from another creature; with `passing`, against the eye or a missile. */
export const coverOf = (enc: Encounter, attacker: Combatant, target: Combatant, passing: Passing = 'way'): Cover => coverAt(enc, attacker, attacker.at, target, target.at, passing);

/** A clear path: the target is not behind Total Cover. Creatures never block one. */
export const clearTo = (enc: Encounter, attacker: Combatant, target: Combatant, passing: Passing = 'way'): boolean => coverOf(enc, attacker, target, passing) !== 'total';

/** What standing 10 feet or more above or below its target does to a ranged attack. Nothing at a table that plays without the rule. */
export const heightEdge = (enc: Encounter, attacker: Combatant, target: Combatant): 'advantage' | 'disadvantage' | null =>
  mapOf(enc) && !enc.levelGround && attacker.at && target.at ? highGround(mapOf(enc)!, attacker.at, side(attacker), target.at, side(target)) : null;

/* ------------------------------- areas ------------------------------- */

/** The squares an area covers on the battle map as this creature aims it; walls stop it. Throws when the aim does not fit the shape. */
export const areaCells = (enc: Encounter, caster: Combatant, shape: AreaShape, aim: Aim): Cell[] => shapeCells(mapOf(enc)!, caster.at!, side(caster), shape, aim);

/** Feet from a creature to a point on the map; Infinity for a point further than `most`, and for one it has no clear path to. */
export const pointFeet = (enc: Encounter, c: Combatant, point: Cell, most = Infinity): number => feetToPoint(mapOf(enc)!, c.at!, side(c), point, most);

/** The part of the map a square lies in. */
export const placeAt = (enc: Encounter, cell: Cell): Place => regionAt(mapOf(enc)!, cell, 1).id;

/** Whether a creature is in an Emanation of this many feet around another: on the squares it covers, where walls stop it; outside a fight, within that distance. */
export const inEmanation = (enc: Encounter, from: Combatant, c: Combatant, feet: number): boolean =>
  mapOf(enc) && from.at && c.at ? standsOn(c, areaCells(enc, from, { kind: 'emanation', feet }, {})) : within(enc, from, c, feet);

/** Whether a creature is in a lasting area: on one of its squares, or in its region when the area has no shape. */
export const inHazard = (c: Combatant, hazard: Hazard): boolean => standsOn(c, hazard.cells);

/** The lasting areas of this kind of veil that lie over where a creature stands. */
export const veilsOn = (enc: Encounter, c: Combatant, veil: Veil): Hazard[] => (enc.hazards ?? []).filter((hazard) => hazard.veil === veil && inHazard(c, hazard));

/** Nothing sounds where the creature stands (Silence). */
export const inSilence = (enc: Encounter, c: Combatant): boolean => veilsOn(enc, c, 'silence').length > 0;

/**
 * Where a light is: in the middle of its bearer's space, or where it was set
 * down. Nowhere while its bearer is out of the world.
 */
export function lightPlace(enc: Encounter, light: LightSource): Point | undefined {
  if (light.carriedBy === undefined) return light.at;
  const bearer = enc.combatants[light.carriedBy];
  return bearer?.at && !elsewhere(bearer) ? middleOf(bearer.at, side(bearer)) : undefined;
}

/**
 * How far a space of the map is from a light, in feet. Infinity where the
 * light does not reach: too far, behind what stops the eye, or the light is
 * nowhere.
 */
export function lightFeet(enc: Encounter, light: LightSource, at: Cell, size = 1): number {
  const from = lightPlace(enc, light);
  const map = mapOf(enc, 'sight');
  return from && map ? feetToPoint(map, at, size, from, light.bright + light.dim) : Infinity;
}

/** How far a light is from where a creature stands. */
export const lightFeetTo = (enc: Encounter, light: LightSource, c: Combatant): number => (c.at ? lightFeet(enc, light, c.at, side(c)) : Infinity);

/** The light shines on one of these squares. */
export const shinesOn = (enc: Encounter, light: LightSource, cells: readonly Cell[]): boolean => cells.some((cell) => Number.isFinite(lightFeet(enc, light, cell)));

/** Everyone who stands on one of these squares, the dead and the banished left out. What a creature swallowed stands on none. */
export const standingOn = (enc: Encounter, cells: readonly Cell[]): Combatant[] => Object.values(enc.combatants).filter((c) => standsOn(c, cells));

/** Whether a creature stands on one of these squares. */
/** The squares of a Cube set down around one square: 15 feet across with one square on every side of it. */
export const blockAround = (at: Cell, squares = 1): Cell[] =>
  Array.from({ length: (2 * squares + 1) ** 2 }, (_, n) => ({ x: at.x - squares + (n % (2 * squares + 1)), y: at.y - squares + Math.floor(n / (2 * squares + 1)) }));

/** The squares of the map within `feet` of any of these squares, without the squares themselves. */
export function squaresNear(enc: Encounter, cells: readonly Cell[], feet: number): Cell[] {
  const ground = mapOf(enc)?.ground ?? [];
  const near = new Map<string, Cell>();
  for (const cell of cells.flatMap((at) => blockAround(at, Math.floor(feet / 5)))) {
    if (ground[cell.y]?.[cell.x] !== undefined && !cells.some((own) => sameSquare(own, cell))) near.set(`${cell.x},${cell.y}`, cell);
  }
  return [...near.values()];
}

export const standsOn = (c: Combatant, cells: readonly Cell[]): boolean => present(c) && !c.inside && isIn(cells, c.at!, side(c));

/** The cover a creature has from the point where an area starts. */
export const coverFrom = (enc: Encounter, point: Cell, target: Combatant): Cover =>
  mapOf(enc) && target.at ? coverFromPoint(mapOf(enc)!, point, target.at, side(target)) : 'none';

/**
 * Ways to aim an area so that it catches somebody: for each creature in reach
 * of it, aims that put that creature in. The caller picks the one that catches
 * whom it wants. `fine` tries every corner of the grid a Sphere could lie on,
 * for a caster that wants some creatures in it and others out; without it a
 * handful of them stand for the rest.
 */
export function aimsAt(enc: Encounter, caster: Combatant, shape: AreaShape, range: number, fine = false): Aim[] {
  if (shape.kind === 'emanation') return [{}];
  const others = Object.values(enc.combatants).filter((c) => c.id !== caster.id && present(c));
  const own = middleOf(caster.at!, side(caster));
  const middles = others.map((c) => middleOf(c.at!, side(c))).filter((middle) => middle.x !== own.x || middle.y !== own.y);
  const seen = new Set<string>();
  const fresh = (aim: Aim): boolean => {
    const key = JSON.stringify(aim);
    return !seen.has(key) && seen.add(key) !== undefined;
  };
  if (!aimOf(shape).at) {
    // Toward each creature, and between any two of them.
    const between = middles.flatMap((a, index) => middles.slice(index + 1).map((b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })));
    return [...middles, ...between.filter((point) => point.x !== own.x || point.y !== own.y)].map((toward) => ({ toward })).filter(fresh);
  }
  const size = cubeSide(shape);
  const radius = Math.round(shape.feet / CELL_FEET);
  /** Corners of the grid, along one axis, a Sphere can be centred on and still catch a creature that starts at 0 and is `far` squares wide. */
  const centres = (far: number): number[] => {
    const step = fine ? 1 : Math.max(1, radius - 1);
    const out = [0, far];
    for (let off = step; off < radius; off += step) out.push(-off, far + off);
    return out;
  };
  return others
    .flatMap((c): Aim[] => {
      const { x, y } = c.at!;
      const far = side(c);
      if (shape.kind === 'sphere') return centres(far).flatMap((dy) => centres(far).map((dx) => ({ at: { x: x + dx, y: y + dy } })));
      if (shape.kind === 'cube') return [0, Math.floor(size / 2), size - 1].flatMap((dy) => [0, Math.floor(size / 2), size - 1].map((dx) => ({ at: { x: x - dx, y: y - dy } })));
      // A wall through this creature, toward each of the others and along the grid.
      return [...middles.filter((toward) => !isIn([{ x: Math.floor(toward.x), y: Math.floor(toward.y) }], c.at!, far)), { x: x + 9.5, y: y + 0.5 }, { x: x + 0.5, y: y + 9.5 }].map((toward) => ({ at: { x, y }, toward }));
    })
    .filter((aim) => fresh(aim) && pointFeet(enc, caster, shapeOrigin(shape, aim)!, range) <= range);
}

/** Whether a creature standing on a square could strike another with a melee attack of this reach. */
const strikesFrom = (enc: Encounter, mover: Combatant, at: Cell, target: Combatant, reach: number): boolean =>
  feetFrom(enc, mover, at, target) <= reach && coverAt(enc, mover, at, target, target.at) !== 'total';

/** Whether a melee attack of this reach gets to the target from where the attacker stands. */
export const inReach = (enc: Encounter, attacker: Combatant, target: Combatant, reach = REACH): boolean =>
  mapOf(enc) && attacker.at && target.at ? strikesFrom(enc, attacker, attacker.at, target, reach) : adjacent(enc, attacker, target);

/** Creatures this one holds in a grapple. */
export const grappledBy = (enc: Encounter, grappler: Combatant): Combatant[] =>
  Object.values(enc.combatants).filter((c) => c.conditions.some((state) => state.id === 'grappled' && state.source === 'grapple' && state.sourceId === grappler.id));

/**
 * What every foot of the map costs a creature in feet of its movement: one
 * more for dragging along those it holds, unless Grappler's Fast Wrestler
 * applies, and one more for crawling while Prone.
 */
export function footCost(enc: Encounter, mover: Combatant): number {
  const held = grappledBy(enc, mover);
  const fast = mover.sheet?.feats.includes('grappler') === true && held.every((c) => SIZES.indexOf(c.size) <= SIZES.indexOf(mover.size));
  return 1 + (held.length > 0 && !fast ? 1 : 0) + (mover.conditions.some((state) => state.id === 'prone') ? 1 : 0);
}

/** A Long Jump is at its full length after this many feet on foot. */
export const RUN_UP_FEET = 10;
/** How far the Jump spell carries a creature. Each foot of it still costs a foot of movement here, where the rules ask for 10 feet all told. */
const JUMP_SPELL_FEET = 30;
/** The movement that leap costs once a turn, and how much further than that it goes. */
export const JUMP_COST = 10;
export const JUMP_GAIN = JUMP_SPELL_FEET - JUMP_COST;

/**
 * Long Jump: the feet of open gap a creature clears in one leap. As many as
 * its Strength score after a run-up, half that from a standstill; a Thief's
 * Second-Story Work measures with Dexterity when that is higher, and Step of
 * the Wind doubles it for the turn. Nobody leaps while crawling or dragging
 * someone along.
 */
export function jumpFeet(enc: Encounter, mover: Combatant, ran: number): number {
  if (footCost(enc, mover) > 1) return 0;
  const nimble = mover.sheet?.features.includes('second-story-work') === true;
  const score = Math.max(mover.abilities.str, nimble ? mover.abilities.dex : 0);
  const far = ran >= RUN_UP_FEET ? score : Math.floor(score / 2);
  // The Jump spell: 30 feet, with a run-up or without.
  const spell = mover.effects.some((state) => state.id === 'jump') ? JUMP_SPELL_FEET : 0;
  // Peerless Athlete: 10 feet farther.
  const athlete = mover.effects.some((state) => state.id === 'peerless-athlete') ? 10 : 0;
  return Math.max(spell, mover.turn.farLeaps ? far * 2 : far) + athlete;
}

/** What a creature in a square does to one that walks: an ally and a Tiny creature let it by, one that cannot act or is two sizes apart slows it, the rest stop it. */
function passageBy(mover: Combatant, other: Combatant): Passage {
  // Umbral Form: through anyone, as if through Difficult Terrain.
  if (mover.effects.some((state) => state.id === 'umbral-form')) return 'slow';
  if (other.side === mover.side || other.size === 'tiny') return 'pass';
  // Halfling Nimbleness: through the space of any creature a size larger, without stopping there.
  if (mover.sheet?.traits.includes('halfling-nimbleness') && SIZES.indexOf(other.size) > SIZES.indexOf(mover.size)) return 'pass';
  // Gaseous Form: the mist drifts through the space of any creature.
  if (mover.form?.spell === 'gaseous-form') return 'pass';
  const sizes = Math.abs(SIZES.indexOf(other.size) - SIZES.indexOf(mover.size));
  return helpless(other) || sizes >= 2 ? 'slow' : 'stop';
}

/** The lasting area does something to whoever stands in it: damage, or what a failed save brings. Fog, darkness and silence alone do not. */
export const acts = (hazard: Hazard): boolean => hazard.dice !== '' || hazard.causes !== undefined;

/** The squares of the lasting areas that would act on a creature that walks into them: a Wall of Fire, a Web that is not its own side's to pass. */
const perils = (enc: Encounter, mover: Combatant): Cell[] =>
  (enc.hazards ?? []).flatMap((hazard) => {
    const caster = enc.combatants[hazard.casterId];
    return caster !== undefined && (hazard.who === 'all' || hostile(caster, mover)) && acts(hazard) ? (hazard.cells ?? []) : [];
  });

/** How far a Compelled Duel lets the two get from one another. */
export const DUEL_FEET = 30;
/** How far an Antilife Shell keeps the living from its caster. */
export const SHELL_FEET = 10;
/** An Antilife Shell stops whatever lives: Constructs and Undead walk through it. */
const UNLIVING: readonly string[] = ['construct', 'undead'];

/** The creatures the Antilife Shell around this caster keeps out right now: the living that are not inside it already. Nobody when it has no shell. */
export const keptOut = (enc: Encounter, caster: Combatant): Combatant[] =>
  caster.effects.some((state) => state.id === 'antilife-shell')
    ? Object.values(enc.combatants).filter((c) => c.id !== caster.id && present(c) && !UNLIVING.includes(c.creatureType) && apart(enc, c, caster) > SHELL_FEET)
    : [];

/**
 * The squares a creature does not set foot on when it walks: a Frightened one
 * those nearer to the source of its fear than it stands now, one challenged
 * to a Compelled Duel those farther from its challenger than 30 feet (or than
 * it stands now), and the living those within an Antilife Shell they are not
 * inside of already. Whatever pushes or pulls a creature asks nobody.
 */
function dreaded(enc: Encounter, mover: Combatant): Cell[] {
  if (!mapOf(enc) || !mover.at) return [];
  const sourceOf = (state: { sourceId?: string }): Combatant | undefined => {
    const source = state.sourceId !== undefined ? enc.combatants[state.sourceId] : undefined;
    return source && source.id !== mover.id && present(source) ? source : undefined;
  };
  const feared = mover.conditions.flatMap((state) => {
    const source = state.id === 'frightened' ? sourceOf(state) : undefined;
    return source ? [{ source, now: apart(enc, mover, source) }] : [];
  });
  const duels = mover.effects.flatMap((state) => {
    const source = state.id === 'compelled-duel' ? sourceOf(state) : undefined;
    return source ? [{ source, limit: Math.max(DUEL_FEET, apart(enc, mover, source)) }] : [];
  });
  const shells = Object.values(enc.combatants).filter((other) => present(other) && keptOut(enc, other).includes(mover));
  if (feared.length === 0 && duels.length === 0 && shells.length === 0) return [];
  const board = mapOf(enc)!;
  const shut: Cell[] = [];
  for (let y = 0; y < board.height; y++) {
    for (let x = 0; x < board.width; x++) {
      // A square by itself: a creature of any size is nearer, or farther, exactly when it would stand on one of these.
      const feet = (source: Combatant): number => feetBetween(board, { x, y }, 1, source.at!, side(source));
      if (feared.some(({ source, now }) => feet(source) < now) || duels.some(({ source, limit }) => feet(source) > limit) || shells.some((source) => feet(source) <= SHELL_FEET)) shut.push({ x, y });
    }
  }
  return shut;
}

/** How the creatures on the board stand in the way of one that moves. Those it drags along do not. `shut` squares are closed to it as well. */
/**
 * In the air by its own wings, by the Fly spell, or by what a Rage gives its
 * Barbarian: the divine form of Rage of the Gods, or the falcon of Power of the
 * Wilds, which carries no armor. Ground, water and drops are nothing to it.
 */
export const flying = (c: Combatant): boolean =>
  c.flies === true || c.effects.some((state) => state.id === 'fly' || state.id === 'dragon-wings' || state.id === 'psi-leap' || (state.id === 'revelation-in-flesh' && (state.choice?.split(',').includes('fly') ?? false)) || state.id === 'avenging-angel' || state.id === 'rage-of-the-gods' || (state.id === 'rage' && state.power === 'falcon' && !c.armored));

/** At home in water: a Swim Speed of its own, or the Aquatic Adaptation of Revelation in Flesh, which breathes water too. */
export const swimming = (c: Combatant): boolean => c.swims === true || c.effects.some((state) => state.id === 'revelation-in-flesh' && (state.choice?.split(',').includes('swim') ?? false));

/** Freedom of Movement, cast on the creature or worn by it: nothing holds it or slows it, and Difficult Terrain costs it nothing extra. */
export const freeMoving = (c: Combatant): boolean => c.effects.some((state) => state.id === 'freedom-of-movement') || traitOf(modsOf(c), 'free-moving') !== undefined;

function moveRules(enc: Encounter, mover: Combatant, ignore: readonly Combatant[] = [], shut: readonly Cell[] = []): MoveRules {
  const { width } = mapOf(enc)!;
  const taken = new Map<number, Passage>();
  for (const other of Object.values(enc.combatants)) {
    // A rider and its mount are in each other's space, and in nobody's way there.
    if (other.id === mover.id || !present(other) || ignore.includes(other) || paired(other, mover)) continue;
    const passage = passageBy(mover, other);
    for (const { x, y } of cellsOf(other.at!, side(other))) taken.set(y * width + x, passage);
  }
  for (const { x, y } of shut) taken.set(y * width + x, 'stop');
  // Webs, sleet and thorns a spell laid over the ground.
  const rough = new Set((enc.hazards ?? []).flatMap((hazard) => (hazard.rough ? hazard.cells.map(({ x, y }) => y * width + x) : [])));
  return {
    taken: (x, y) => (x < 0 || x >= width ? undefined : taken.get(y * width + x)),
    ...(rough.size > 0 ? { rough: (x: number, y: number) => x >= 0 && x < width && rough.has(y * width + x) } : {}),
    ...(flying(mover) ? { fly: true } : {}),
    ...(swimming(mover) || freeMoving(mover) ? { sure: true } : {}),
    // What it walked before this turn counts towards the run-up.
    leap: (ran) => jumpFeet(enc, mover, ran + (mover.turn.walked ?? 0)),
  };
}

/** The free square nearest to `near` where the creature fits and `ok` holds. Ties go to the first in reading order. */
function spotNear(enc: Encounter, c: Combatant, near: Cell, ok: (at: Cell) => boolean = () => true): Cell | undefined {
  const board = mapOf(enc)!;
  const rules = moveRules(enc, c);
  let found: Cell | undefined;
  let closest = Infinity;
  for (let y = 0; y <= board.height - side(c); y++) {
    for (let x = 0; x <= board.width - side(c); x++) {
      const away = (x - near.x) ** 2 + (y - near.y) ** 2;
      if (away < closest && canStand(board, { x, y }, side(c), rules) && ok({ x, y })) {
        closest = away;
        found = { x, y };
      }
    }
  }
  return found;
}

/**
 * A creature that shares its squares with another, or stands where it cannot,
 * takes the nearest free square: one that was stopped on its way through an
 * ally, came back from elsewhere, or grew. Returns whether it had to move.
 */
export function settle(enc: Encounter, c: Combatant): boolean {
  if (!mapOf(enc) || !c.at || !present(c)) return false;
  if (canStand(mapOf(enc)!, c.at, side(c), moveRules(enc, c))) {
    // It stays where it is; with another size its squares may lie in another part of the field.
    c.zone = regionAt(mapOf(enc)!, c.at, side(c)).id;
    return false;
  }
  const spot = spotNear(enc, c, c.at);
  if (spot) put(enc, c, spot);
  return spot !== undefined;
}

/**
 * A creature joins the fight beside another: on the free square nearest to
 * `near`, or to that creature when no square is named. Where none is free it
 * is in that creature's part of the field all the same.
 */
export function arrive(enc: Encounter, c: Combatant, beside: Combatant, near: Cell | undefined = beside.at): void {
  c.zone = beside.zone;
  const spot = mapOf(enc) && near ? spotNear(enc, c, near) : undefined;
  if (spot) put(enc, c, spot);
}

/** Seats a creature on a mount: from then on it is where its mount is. */
export function seat(enc: Encounter, rider: Combatant, mount: Combatant): void {
  rider.riding = { on: mount.id, size: mount.size };
  if (mount.at) put(enc, rider, mount.at);
}

/** Puts a creature inside the one that swallowed it: from then on it is where that creature is. */
export function engulf(enc: Encounter, c: Combatant, by: Combatant): void {
  delete c.riding;
  c.inside = { on: by.id, size: by.size, fresh: true };
  if (by.at) put(enc, c, by.at);
}

/** Brings a swallowed creature out, onto the free square nearest to the one it was in. Returns that one. */
export function emerge(enc: Encounter, c: Combatant): Combatant | undefined {
  const by = enc.combatants[c.inside?.on ?? ''];
  delete c.inside;
  if (by) arrive(enc, c, by);
  return by;
}

/** Takes a rider out of the saddle, onto the free square nearest to its mount. Returns the mount it was on. */
export function alight(enc: Encounter, rider: Combatant): Combatant | undefined {
  const mount = legsOf(enc, rider);
  if (mount === rider) return undefined;
  delete rider.riding;
  arrive(enc, rider, mount);
  return mount;
}

/** Nobody is left sharing a square. */
export function untangle(enc: Encounter): void {
  if (mapOf(enc)) for (const c of Object.values(enc.combatants)) settle(enc, c);
}

/* ------------------------------- ways ------------------------------- */

/** Feet of the map a creature can still cover this turn; outside a fight nothing limits it. */
const stride = (enc: Encounter, mover: Combatant): number => (enc.mode === 'combat' ? Math.floor(legsOf(enc, mover).turn.movement / footCost(enc, legsOf(enc, mover))) : Infinity);

/** Every square the creature can get to with so many feet, nearest first. */
function ways(enc: Encounter, mover: Combatant, feet: number, shut: readonly Cell[] = []): Step[] {
  // A rider goes on its mount's legs: by its mount's gait, wherever its mount can go.
  const legs = legsOf(enc, mover);
  const feared = legs === mover ? dreaded(enc, mover) : [...dreaded(enc, mover), ...dreaded(enc, legs)];
  return mapOf(enc) && legs.at ? reachable(mapOf(enc)!, legs.at, side(legs), feet, moveRules(enc, legs, grappledBy(enc, legs), [...shut, ...feared])) : [];
}

/**
 * The same squares as lists that each stand on their own (see `pathTo`):
 * first those reached by ways that keep out of the lasting areas that would
 * act on the creature, then those reached by any way at all. Whoever looks for
 * a way takes it from the first list that has one, so nobody is walked through
 * a Wall of Fire to a square it could walk around to.
 */
function waysBy(enc: Encounter, mover: Combatant, feet: number): Step[][] {
  const shut = mapOf(enc) ? perils(enc, mover) : [];
  return shut.length > 0 ? [ways(enc, mover, feet, shut), ways(enc, mover, feet)] : [ways(enc, mover, feet)];
}

/** What `find` comes upon in the first of those lists that has it. */
function firstWay<T>(enc: Encounter, mover: Combatant, feet: number, find: (steps: Step[]) => T | undefined): T | undefined {
  for (const steps of waysBy(enc, mover, feet)) {
    const found = find(steps);
    if (found !== undefined) return found;
  }
  return undefined;
}

/** As much of a way as the feet allow, ending on a square the creature can stand on. */
function asFarAs(path: Step[], feet: number): Step[] {
  let end = path.length;
  while (end > 0 && (path[end - 1]!.cost > feet || path[end - 1]!.through)) end--;
  return path.slice(0, end);
}

/** How many enemies get an Opportunity Attack along a way. */
function provoked(enc: Encounter, mover: Combatant, path: readonly Step[]): number {
  const struck = new Set<string>();
  let from = mover.at!;
  for (const step of path) {
    for (const foe of leavers(enc, mover, from, step)) struck.add(foe.id);
    from = step;
  }
  return struck.size;
}

/** The squares a creature can walk to and stop on this turn, with the feet each costs it: `[x, y, feet]`, nearest first. */
export function walkable(enc: Encounter, mover: Combatant): Array<[number, number, number]> {
  const factor = footCost(enc, legsOf(enc, mover));
  // The feet are those of the way the creature will be walked: around a lasting area where it can be.
  const seen = new Set<string>();
  return waysBy(enc, mover, stride(enc, mover))
    .flatMap((steps) => steps.filter((step) => !step.through && !seen.has(`${step.x},${step.y}`) && seen.add(`${step.x},${step.y}`)))
    .map((step): [number, number, number] => [step.x, step.y, step.cost * factor])
    .sort((a, b) => a[2] - b[2]);
}

/**
 * The squares of `walkable` whose way leaves the reach of an enemy that `strikes` then: `[x, y, ids]` with those
 * enemies, for the squares that have any. The way is the one the creature will be walked; its first `safeFeet` provoke nobody.
 */
export function walkRisks(enc: Encounter, mover: Combatant, strikes: (foe: Combatant) => boolean, safeFeet = 0): Array<[number, number, string[]]> {
  // Nobody to strike: nothing is walked through.
  if (!Object.values(enc.combatants).some((foe) => foe !== mover && present(foe) && strikes(foe))) return [];
  const seen = new Set<string>();
  const risks: Array<[number, number, string[]]> = [];
  const start = mover.at!;
  const factor = footCost(enc, legsOf(enc, mover));
  const able = new Map<string, boolean>();
  const may = (foe: Combatant): boolean => able.get(foe.id) ?? (able.set(foe.id, strikes(foe)), able.get(foe.id)!);
  for (const steps of waysBy(enc, mover, stride(enc, mover))) {
    // Each square's enemies are those of the square before it and whoever the last step leaves: a way is read once.
    const byCell = new Map(steps.map((step) => [`${step.x},${step.y}`, step]));
    const known = new Map<string, readonly string[]>([[`${start.x},${start.y}`, []]]);
    const struckOn = (step: Step): readonly string[] => {
      const key = `${step.x},${step.y}`;
      const done = known.get(key);
      if (done) return done;
      const before = byCell.get(`${step.from.x},${step.from.y}`);
      const earlier = before && before !== step ? struckOn(before) : [];
      const fresh = step.cost * factor <= safeFeet ? [] : leavers(enc, mover, step.from, step).filter((foe) => !earlier.includes(foe.id) && may(foe)).map((foe) => foe.id);
      const all = fresh.length > 0 ? [...earlier, ...fresh] : earlier;
      known.set(key, all);
      return all;
    };
    for (const step of steps) {
      if (step.through || seen.has(`${step.x},${step.y}`)) continue;
      seen.add(`${step.x},${step.y}`);
      const struck = struckOn(step);
      if (struck.length > 0) risks.push([step.x, step.y, [...struck]]);
    }
  }
  return risks;
}

/** The way to a square, when the creature can walk there this turn and stop on it. */
export const routeTo = (enc: Encounter, mover: Combatant, to: Cell): Step[] | undefined => firstWay(enc, mover, stride(enc, mover), (steps) => pathTo(steps, to) ?? undefined);

/**
 * The way to the nearest square within reach of another creature: the
 * cheapest, and among equally cheap ones the way that draws the fewest
 * Opportunity Attacks. Undefined when `feet` do not get the creature there.
 */
export function routeBeside(enc: Encounter, mover: Combatant, target: Combatant, feet = stride(enc, mover), reach = REACH): Step[] | undefined {
  return firstWay(enc, mover, feet, (steps) => {
    let best: Step[] | undefined;
    let risk = Infinity;
    for (const step of steps) {
      if (best && step.cost > best[best.length - 1]!.cost) break;
      if (step.through || !strikesFrom(enc, mover, step, target, reach)) continue;
      const path = pathTo(steps, step)!;
      const strikes = provoked(enc, mover, path);
      if (strikes < risk) [best, risk] = [path, strikes];
    }
    return best;
  });
}

/**
 * Whether the only ways up to a target this turn lead through a lasting area
 * that would act on the creature, while a longer way keeps out of it.
 */
export function longWayRound(enc: Encounter, mover: Combatant, target: Combatant, reach = REACH): boolean {
  if (!mapOf(enc) || !mover.at || strikesFrom(enc, mover, mover.at, target, reach)) return false;
  const lists = waysBy(enc, mover, stride(enc, mover));
  const gets = (steps: Step[]): boolean => steps.some((step) => !step.through && strikesFrom(enc, mover, step, target, reach));
  if (lists.length < 2 || gets(lists[0]!) || !gets(lists[1]!)) return false;
  return gets(waysBy(enc, mover, Infinity)[0]!);
}

/**
 * As far toward another creature as this turn's movement goes. When nothing
 * leads up to it, the way ends as near to it as the ground allows. Empty when
 * the creature cannot get any nearer.
 */
export function routeToward(enc: Encounter, mover: Combatant, target: Combatant): Step[] {
  const feet = stride(enc, mover);
  const whole = routeBeside(enc, mover, target, Infinity);
  if (whole) return asFarAs(whole, feet);
  const closer = firstWay(enc, mover, feet, (steps) => {
    let nearest: Step | undefined;
    let least = apart(enc, mover, target) ?? 0;
    for (const step of steps) {
      const away = feetFrom(enc, mover, step, target);
      if (!step.through && away < least) [nearest, least] = [step, away];
    }
    return nearest ? pathTo(steps, nearest)! : undefined;
  });
  return closer ?? [];
}

/**
 * The way to the nearest square from which a creature has a clear path to its
 * target within `range` feet: one out of its enemies' reach when this turn's
 * movement gets it to such a square. Empty when it has that path from where it
 * stands; undefined when no square it can get to this turn has one.
 */
export function routeInSight(enc: Encounter, mover: Combatant, target: Combatant, range: number): Step[] | undefined {
  if (!mapOf(enc) || !mover.at || !target.at) return undefined;
  const sees = (at: Cell): boolean => feetFrom(enc, mover, at, target) <= range && coverAt(enc, mover, at, target, target.at) !== 'total';
  if (sees(mover.at)) return [];
  return firstWay(enc, mover, stride(enc, mover), (steps) => {
    const spots = steps.filter((step) => !step.through && sees(step));
    const goal = spots.find((step) => foesAt(enc, mover, step).length === 0) ?? spots[0];
    return goal ? pathTo(steps, goal)! : undefined;
  });
}

/**
 * The way to the nearest square this turn's movement reaches where the
 * creature has Three-Quarters or Total Cover from the eyes of every one of
 * these creatures and stands in the reach of none: a place to hide. Empty when
 * it stands on one; undefined when it gets to none.
 */
export function routeToCover(enc: Encounter, mover: Combatant, from: readonly Combatant[]): Step[] | undefined {
  if (!mapOf(enc) || !mover.at) return undefined;
  const screened = (at: Cell): boolean =>
    from.every((foe) => foe.at !== undefined && coverAt(enc, foe, foe.at, mover, at, 'sight') !== 'none' && coverAt(enc, foe, foe.at, mover, at, 'sight') !== 'half') && foesAt(enc, mover, at).length === 0;
  if (screened(mover.at)) return [];
  return firstWay(enc, mover, stride(enc, mover), (steps) => {
    const goal = steps.find((step) => !step.through && screened(step));
    return goal ? pathTo(steps, goal)! : undefined;
  });
}

/** The way a creature runs from another with so many feet: to the square that leaves it furthest away, the nearest of those. Undefined when no step takes it further off. */
export function routeFleeing(enc: Encounter, mover: Combatant, from: Combatant, feet: number): Step[] | undefined {
  if (!mapOf(enc) || !mover.at || !from.at) return undefined;
  const here = feetFrom(enc, mover, mover.at, from);
  return firstWay(enc, mover, feet, (steps) => {
    let goal: Step | undefined;
    let most = here;
    for (const step of steps) {
      const away = step.through ? 0 : feetFrom(enc, mover, step, from);
      if (away > most) [goal, most] = [step, away];
    }
    return goal ? pathTo(steps, goal)! : undefined;
  });
}

/* ------------------------ pushes, pulls, teleports ------------------------ */

export interface Shift {
  /** The squares the creature passes, in order; the last is where it ends up. Empty when nothing gives way. */
  path: Cell[];
  /** Feet it falls off an edge at the end. */
  fell: number;
}

/**
 * Forced movement in a straight line on the board: away from a creature or a
 * point, or toward it. Walls, rising ground and other creatures stop it, an
 * edge lets it fall. The creature is not moved yet: `put` it on the last square.
 */
export function shiftOf(enc: Encounter, c: Combatant, from: Combatant | Point, feet: number, toward = false): Shift {
  const shift: Shift = { path: [], fell: 0 };
  const origin = 'x' in from ? from : from.at ? middleOf(from.at, side(from)) : undefined;
  if (!mapOf(enc) || !c.at || !origin) return shift;
  const middle = middleOf(c.at, side(c));
  const way = toward ? { x: origin.x - middle.x, y: origin.y - middle.y } : { x: middle.x - origin.x, y: middle.y - origin.y };
  const rules = moveRules(enc, c);
  // Drawn toward a point, it goes no further than the point.
  const most = toward && 'x' in from ? Math.min(feet, Math.round(Math.max(Math.abs(way.x), Math.abs(way.y))) * CELL_FEET) : feet;
  // One more square at a time: the stops on the way are the path.
  for (let far = CELL_FEET; far <= most && shift.fell === 0; far += CELL_FEET) {
    const end = slide(mapOf(enc)!, c.at, side(c), way, far, rules);
    const last = shift.path[shift.path.length - 1] ?? c.at;
    if (end.at.x !== last.x || end.at.y !== last.y) shift.path.push(end.at);
    shift.fell = end.fell;
  }
  return shift;
}

/** Whether a square of the board is within 5 feet of the creature: an illusion that stands there is next to it. */
export const squareBeside = (enc: Encounter, c: Combatant, cell: Cell): boolean =>
  mapOf(enc) !== undefined && c.at !== undefined && feetBetween(mapOf(enc)!, c.at, side(c), cell, 1) <= REACH;

/** The square nearest to where a teleport starts that it can set down on. */
export const landingNear = (enc: Encounter, c: Combatant, leap: Leap): Cell | undefined =>
  mapOf(enc) && c.at ? spotNear(enc, c, leap.from ?? c.at, (at) => canLandOn(enc, c, at, leap)) : undefined;

/**
 * The landing nearest to another creature from which this one could strike
 * it, or with `feet` has it within so many feet: where a teleport takes a
 * monster that wants to be at it.
 */
export const landingBeside = (enc: Encounter, c: Combatant, near: Combatant, leap: Leap, feet?: number): Cell | undefined =>
  mapOf(enc) && c.at && near.at
    ? spotNear(enc, c, near.at, (at) => canLandOn(enc, c, at, leap) && (feet === undefined ? strikesFrom(enc, c, at, near, reachOf(c)) : feetFrom(enc, c, at, near) <= feet))
    : undefined;

/** The landing farthest from every one of these creatures: where a teleport takes a monster that wants them off it. Undefined when none is farther from them than where it stands. */
export function landingAway(enc: Encounter, c: Combatant, from: readonly Combatant[], leap: Leap): Cell | undefined {
  const board = mapOf(enc);
  if (!board || !c.at) return undefined;
  const clear = (at: Cell): number => Math.min(...from.filter((other) => other.at).map((other) => feetFrom(enc, c, at, other)));
  let best: Cell | undefined;
  let most = clear(c.at);
  for (let y = 0; y < board.height; y++) {
    for (let x = 0; x < board.width; x++) {
      if (!canLandOn(enc, c, { x, y }, leap)) continue;
      const room = clear({ x, y });
      if (room > most) [best, most] = [{ x, y }, room];
    }
  }
  return best;
}

/** Whether a creature sees any square to teleport to: not from inside another, and not while it is Blinded with nothing to make up for its eyes. */
export const picksSquares = (c: Combatant): boolean => !c.inside && (!c.conditions.some((state) => state.id === 'blinded') || (c.senses?.blindsight ?? 0) > 0);

/**
 * Whether a teleport can set the creature down on this square of the board.
 * It takes the creature alone, with the space of its own body: out of the
 * saddle, and out of whatever swallowed it. From in there no square outside is
 * in sight, so only magic that needs to see none leaves.
 */
export function canLandOn(enc: Encounter, c: Combatant, to: Cell, leap: Leap): boolean {
  const board = mapOf(enc);
  if (!board || !c.at || (leap.sight && !picksSquares(c))) return false;
  // Antimagic Field: nobody teleports out of one, or into one.
  if (!leap.thrown && (c.nulled || fieldBearers(enc).some((bearer) => bearer.id !== c.id && feetFrom(enc, c, to, bearer) <= ANTIMAGIC_FEET))) return false;
  const bearer = enc.combatants[borne(c)?.on ?? ''];
  const taken = [...bodies(enc, c), ...(bearer && present(bearer) ? cellsOf(bearer.at!, side(bearer)) : [])];
  // What magic has raised is in the way of the body; the eye goes through a Wall of Force.
  return canLand(board, c.at, footprint(c.size), to, { ...leap, sight: false }, taken) && (!leap.sight || opensTo(enc, c, to));
}

/** No wall hides the square from the creature. */
const opensTo = (enc: Encounter, c: Combatant, to: Cell): boolean => coverBetween(mapOf(enc, 'sight')!, c.at!, footprint(c.size), to, footprint(c.size)) !== 'total';

/**
 * While walls of magic stand on the map: the squares they leave to a teleport,
 * for a screen that knows the map alone. The leap as it is when there are none.
 */
export function aroundWalls(enc: Encounter, c: Combatant, leap: Leap): Leap {
  const board = mapOf(enc);
  if (!enc.barriers?.length || !board || !c.at) return leap;
  const only: Cell[] = [];
  const [reach, from] = [Math.floor(leap.feet / CELL_FEET), leap.from ?? c.at];
  for (let y = Math.max(0, from.y - reach); y <= Math.min(board.height - 1, from.y + reach); y++) {
    for (let x = Math.max(0, from.x - reach); x <= Math.min(board.width - 1, from.x + reach); x++) {
      if ((!leap.only || leap.only.some((cell) => cell.x === x && cell.y === y)) && canStand(board, { x, y }, footprint(c.size)) && (!leap.sight || opensTo(enc, c, { x, y }))) only.push({ x, y });
    }
  }
  return { ...leap, only };
}

/**
 * Whether a grapple still holds: a monster keeps what it grabbed within the
 * reach of its limbs, anyone else within 5 feet.
 */
export function inGrip(enc: Encounter, grappler: Combatant, held: Combatant): boolean {
  return about(enc, grappler) && about(enc, held) && apart(enc, grappler, held) <= (grappler.attacks ? reachOf(grappler) : REACH);
}

/* ----------------------------- places ----------------------------- */

/** The region of the map a creature stands in: what the story calls the place. */
export const placeOf = (c: Combatant): Place => c.zone;

export const standsIn = (c: Combatant, place: Place): boolean => c.zone === place;

/* ---------------------------- distances ---------------------------- */

/** The distance the rules see between two creatures, in feet. */
export const distanceFeet = (enc: Encounter, a: Combatant, b: Combatant): number => apart(enc, a, b);

/** Feet a shot or a spell crosses from one creature to another. */
export const rangeFeet = distanceFeet;

/**
 * Whether two creatures are within a short radius of each other: an aura, a
 * burst, an emanation, "a creature you can see within 30 feet".
 */
export const within = (enc: Encounter, a: Combatant, b: Combatant, feet: number): boolean => apart(enc, a, b) <= feet;

/** Within 5 feet: in reach of each other's melee attacks. */
export const adjacent = (enc: Encounter, a: Combatant, b: Combatant): boolean => a.id !== b.id && apart(enc, a, b) <= REACH && about(enc, a) && about(enc, b);

/** The creatures within 5 feet of this one. */
export const neighbours = (enc: Encounter, c: Combatant): Combatant[] => Object.values(enc.combatants).filter((other) => adjacent(enc, c, other));

/** Whether the creature stands in a melee: within 5 feet of someone it fights. */
export const inMelee = (enc: Encounter, c: Combatant): boolean => neighbours(enc, c).some((other) => hostile(other, c) && other.hp > 0);

/** Two creatures of one side within 5 feet of each other. */
export const beside = adjacent;

/** Whether it is the creature's turn to move: its own, its Ranger's for a Primal Companion, which acts in its master's turn, or its rider's for a mount. */
export const onTurn = (enc: Encounter, mover: Combatant): boolean => {
  const turn = currentId(enc);
  return turn === mover.id || (mover.companion === 'primal' && mover.masterId === turn) || enc.combatants[turn ?? '']?.riding?.on === mover.id;
};

/**
 * Feet of movement it takes one creature to step next to another: nothing when
 * it is there already, Infinity when the other is too far to close in on. That
 * is the way there with the movement left this turn; nobody walks on another
 * creature's turn.
 */
export const closeCost = (enc: Encounter, mover: Combatant, target: Combatant, reach = REACH, feet?: number): number => closeCosts(enc, mover, feet)(target, reach);

/** More feet than any map is long: with so many, `closeCost` says whether a way leads to the target at all. */
export const ANY_WAY = 10000;

/**
 * `closeCost` for one creature and many targets: its ways are worked out once
 * for all of them. `reach` is that of the attack it means to make; a
 * target behind a wall is not in reach, however near.
 */
export function closeCosts(enc: Encounter, mover: Combatant, feet?: number): (target: Combatant, reach?: number) => number {
  let steps: Step[] | undefined;
  return (target, reach = REACH) => {
    if (!mapOf(enc) || !mover.at || !target.at) return adjacent(enc, mover, target) ? 0 : Infinity;
    if (strikesFrom(enc, mover, mover.at, target, reach)) return 0;
    if (enc.mode === 'combat' && !onTurn(enc, mover)) return Infinity;
    steps ??= ways(enc, mover, feet ?? stride(enc, mover));
    // Nearest first: the first square within reach of the target is the cheapest.
    const end = steps.find((step) => !step.through && strikesFrom(enc, mover, step, target, reach));
    return end ? end.cost * footCost(enc, legsOf(enc, mover)) : Infinity;
  };
}

/* ----------------------------- changes ----------------------------- */

/**
 * The first creature is set down next to the second: on the free square next
 * to it that is nearest to `from`, or to where the first stands. Nothing
 * happens where there is no map, or when it is within 5 feet already.
 */
export function engagePair(enc: Encounter, mover: Combatant, anchor: Combatant, from?: Cell): void {
  if (!mapOf(enc) || !mover.at || !anchor.at || apart(enc, mover, anchor) <= REACH) return;
  const spot = spotNear(enc, mover, from ?? mover.at, (at) => feetFrom(enc, mover, at, anchor) <= REACH) ?? spotNear(enc, mover, anchor.at);
  if (spot) put(enc, mover, spot);
}

/**
 * The creature is no longer next to anyone it fights: it stepped back or was
 * thrown clear. It ends on the nearest square out of its enemies' reach.
 */
export function clearEngagements(enc: Encounter, c: Combatant): void {
  if (!mapOf(enc) || !c.at || foesAt(enc, c, c.at).length === 0) return;
  const spot = spotNear(enc, c, c.at, (at) => foesAt(enc, c, at).length === 0);
  if (spot) put(enc, c, spot);
}

/** Two creatures trade places. */
export function swapPlaces(enc: Encounter, a: Combatant, b: Combatant): void {
  if (!mapOf(enc) || !a.at || !b.at) return;
  const [mine, theirs] = [a.at, b.at];
  put(enc, a, theirs);
  put(enc, b, mine);
  // Creatures of different sizes do not fit each other's space exactly.
  settle(enc, a);
  settle(enc, b);
}

/** Sets a creature down on a square by hand, when it can stand there. Returns whether it could. */
export function standOn(enc: Encounter, c: Combatant, at: Cell): boolean {
  const board = mapOf(enc);
  if (!board || !canStand(board, at, side(c), moveRules(enc, c))) return false;
  put(enc, c, at);
  return true;
}
