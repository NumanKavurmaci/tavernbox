import { feetBetween } from '@dnd/shared';
import { useEffect, useMemo, useRef, type CSSProperties, type MouseEvent } from 'react';
import { classIcon } from '../components/Icon.tsx';
import { t } from '../i18n.ts';
import { ICON_PATHS } from '../iconPaths.ts';
import { termName } from '../labels.ts';
import type { PartyMember } from '../model.ts';
import { AreaShape, type AreaDrawing, type AreaMood } from './AreaShape.tsx';
import { useZoom } from './useZoom.ts';
import type { Beat, Mark } from './replay.ts';
import { Dark, type Gloom } from './Dark.tsx';
import { Shatter } from './Shatter.tsx';
import { Speech } from './Speech.tsx';
import { Strikes } from './Strikes.tsx';
import { useWalks } from './walks.ts';
import { neighbours, wayTo } from './way.ts';
import type { RangeFeet } from './RollPreview.tsx';
import { type Battle, type Board, type Creature, discOf, drawnAt, type Fighter, type OnPoint, pointing, seated, sideOf, spaceOf, type Square, type Steps } from './contract.ts';
import { monsterIcon } from './monsterIcons.ts';
import { nameTags } from './nameTags.ts';
import { CELL, Terrain, outline } from './Terrain.tsx';

/** The glyph of a creature: its class, or what the monster looks like. A Druid in Wild Shape looks like the Beast. */
export function fighterIcon(fighter: Creature, party: readonly PartyMember[]): string {
  if (fighter.form) return monsterIcon(fighter.form.index);
  if (fighter.kind === 'monster') return monsterIcon(fighter.ref);
  return ICON_PATHS[classIcon(party.find((member) => member.id === fighter.ref)?.className ?? '')];
}

/** An enemy that dies breaks to pieces, and so does one that was only called in: no body is left of them. */
const leavesNothing = ({ kind, side, masterId }: Creature): boolean => kind === 'monster' && (side === 'enemy' || masterId !== undefined);

const discRadius = (side: number): number => side * CELL * 0.43;
const placeOf = (fighter: Fighter) => {
  const { x, y } = drawnAt(fighter);
  return { transform: `translate(${x * CELL}px, ${y * CELL}px)` };
};

/** A name under its disc, drawn after all the discs so that a neighbour below cannot cover it. Under a mount stands its rider's. */
function NameTag({ fighter, name }: { fighter: Fighter; name: string }) {
  const middle = (sideOf(fighter) * CELL) / 2;
  return (
    <g className={`map-token map-${fighter.side} map-${fighter.health}`} data-id={fighter.id} style={{ ...placeOf(fighter), pointerEvents: 'none' }} aria-hidden="true">
      <text x={middle} y={middle + discRadius(sideOf(fighter)) + 13} className="map-name">
        {name}
      </text>
    </g>
  );
}

function Token(props: {
  fighter: Fighter;
  icon: string;
  current: boolean;
  selected: boolean;
  target: boolean;
  distant: boolean;
  /** An area that is being aimed would catch it. */
  caught: boolean;
  /** And it is a friend, who should not be in it. */
  endangered: boolean;
  /** How far it is from whoever acts, where that is worth telling: it is aimed at or looked at. */
  feet?: number | undefined;
  /** How often it is picked, where that can be more than once. */
  times: number;
  /** It is being called into the fight right now, or goes from it. */
  passing: 'coming' | 'leaving' | null;
  onPick: () => void;
  onPoint: OnPoint;
}) {
  const { fighter, icon, current, selected, target, distant, caught, endangered, feet, times, passing, onPick, onPoint } = props;
  const side = discOf(fighter);
  const middle = (side * CELL) / 2;
  const radius = discRadius(side);
  const ring = 2 * Math.PI * (radius - 2);
  const ratio = fighter.hp !== undefined && fighter.hpMax ? Math.max(0, Math.min(1, fighter.hp / fighter.hpMax)) : 1;
  const glyph = radius * 1.2;
  const lying = fighter.conditions.includes('prone') || fighter.health === 'down';
  // What being swallowed brings with it would hide whoever swallowed it.
  const tag = fighter.inside ? undefined : fighter.conditions[0];
  const tagText = tag ? termName(tag) + (fighter.conditions.length > 1 ? ` +${fighter.conditions.length - 1}` : '') : '';
  const tagWidth = tagText.length * 6.6 + 14;
  return (
    <g
      className={`map-token map-${fighter.side} map-${fighter.health}${current ? ' map-current' : ''}${selected ? ' map-selected' : ''}${target ? ' map-target' : ''}${distant ? ' map-distant' : ''}${caught ? ' map-caught' : ''}${endangered ? ' map-endangered' : ''}${fighter.health === 'dead' && leavesNothing(fighter) ? ' map-broken' : ''}${fighter.unseen ? ' map-shadow' : ''}${passing ? ` map-${passing}` : ''}`}
      data-id={fighter.id}
      style={placeOf(fighter)}
      role="button"
      tabIndex={0}
      aria-label={`${fighter.name}${target ? t(', hedef seç') : ''}`}
      onClick={onPick}
      {...pointing(fighter.id, onPoint)}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        onPick();
      }}
    >
      <circle cx={middle + 3} cy={middle + 5} r={radius} className="map-shade" />
      {(current || selected || target || caught) && <circle cx={middle} cy={middle} r={radius + 5} className="map-halo" />}
      <circle cx={middle} cy={middle} r={radius} className="map-disc" />
      <circle cx={middle} cy={middle} r={radius - 2} className="map-ring-track" />
      <circle
        cx={middle}
        cy={middle}
        r={radius - 2}
        className="map-ring"
        strokeDasharray={fighter.hp !== undefined ? `${ring * ratio} ${ring}` : undefined}
        transform={`rotate(-90 ${middle} ${middle})`}
      />
      <g transform={`translate(${middle - glyph / 2} ${middle - glyph / 2}) scale(${glyph / 512})`}>
        <path d={icon} className="map-glyph" {...(lying ? { transform: 'rotate(90 256 256)' } : {})} />
      </g>
      {times > 1 && (
        <text x={middle + radius} y={middle - radius + 8} className="map-times">
          ×{times}
        </text>
      )}
      {endangered && (
        <g className="map-warning" transform={`translate(${middle + radius * 0.75} ${middle - radius * 0.75})`}>
          <path d="M0 -13L13 10H-13Z" />
          <text y="7">!</text>
        </g>
      )}
      {fighter.concentration && (
        <g className="map-focus" transform={`translate(${middle - radius * 0.75} ${middle - radius * 0.75})`}>
          <title>{t('Konsantrasyon')}: {termName(fighter.concentration)}</title>
          <circle r="9" />
          <text y="4.5">{t('K')}</text>
        </g>
      )}
      {feet !== undefined && (
        // On the disc's lower edge: below it stands the name.
        <g className="map-feet">
          <rect x={middle - 22} y={middle + radius - 15} width="44" height="15" rx="7.5" />
          <text x={middle} y={middle + radius - 3.5}>{feet} ft</text>
        </g>
      )}
      {tag && (
        <g lang="en">
          <rect x={middle - tagWidth / 2} y={middle - radius - 15} width={tagWidth} height="16" rx="8" className="map-tag" />
          <text x={middle} y={middle - radius - 3.5} className="map-tag-text">
            {tagText}
          </text>
        </g>
      )}
    </g>
  );
}

const MARK_TEXT: Readonly<Record<Mark['kind'], (amount: number) => string>> = {
  damage: (amount) => `−${amount}`,
  heal: (amount) => `+${amount}`,
  temp: (amount) => `+${amount} Temporary`,
  miss: () => t('Iska'),
};

/** What a strike or a spell did, over those it was done to; the log says the same in words. */
function Marks({ beat, fighters, party, newer }: { beat: Beat; fighters: readonly Fighter[]; party: readonly PartyMember[]; newer: readonly Beat[] }) {
  const { marks } = beat;
  const then = seated(beat.combat.combatants);
  const finder = (id: string) => then.find((one) => one.id === id) ?? fighters.find((one) => one.id === id);
  const middleOf = (id: string) => {
    // One who was called in and is gone by now is still seen to go.
    const fighter = finder(id);
    if (!fighter) return undefined;
    const [{ x, y }, half] = [drawnAt(fighter), discOf(fighter) / 2];
    return { x: (x + half) * CELL, y: (y + half) * CELL, radius: discRadius(discOf(fighter)) };
  };
  return (
    <g className="map-marks" aria-hidden="true">
      <Strikes beat={beat} spotOf={middleOf} />
      {beat.fallen?.map((id) => {
        const [fighter, spot] = [finder(id), middleOf(id)];
        return fighter && leavesNothing(fighter) && spot && <Shatter key={id} spot={spot} icon={fighterIcon(fighter, party)} late={beat.marks.length > 0} />;
      })}
      {marks.map((mark) => {
        // What came after takes the place of what fades.
        const at = newer.some(({ marks: later }) => later.some(({ id }) => id === mark.id)) ? undefined : middleOf(mark.id);
        // One who is hurt and healed at once keeps both numbers apart.
        const above = marks.filter(({ id }) => id === mark.id).indexOf(mark) * 30;
        return (
          at && (
            <text key={mark.kind + mark.id} x={at.x} y={Math.max(30, at.y - at.radius * 0.35 - above)} className={`map-mark map-mark-${mark.kind}${mark.critical ? ' map-mark-critical' : ''}`}>
              {MARK_TEXT[mark.kind](mark.amount)}
              {mark.critical && '!'}
            </text>
          )
        );
      })}
    </g>
  );
}

/**
 * How far something carries from a creature: a circle around it. A square is
 * within range when its middle is; a large creature reaches from each of its squares.
 */
function RangeRing({ at, side, feet, long = false }: { at: Square; side: number; feet: number; long?: boolean }) {
  const radius = (feet / 5 + 0.5) * CELL;
  const width = (side - 1) * CELL + 2 * radius;
  return (
    <rect
      x={(at.x + 0.5) * CELL - radius}
      y={(at.y + 0.5) * CELL - radius}
      width={width}
      height={width}
      rx={radius}
      className={`map-range${long ? ' map-range-far' : ''}`}
    />
  );
}

/** A leap through the air from one place to another, for a creature `side` squares wide. */
function arc(from: Square, to: Square, side: number): string {
  const [ax, ay, bx, by] = [from.x, from.y, to.x, to.y].map((value) => (value + side / 2) * CELL) as [number, number, number, number];
  return `M${ax} ${ay}Q${(ax + bx) / 2} ${Math.min(ay, by) - Math.hypot(bx - ax, by - ay) * 0.3} ${bx} ${by}`;
}

/** The line of a walk, with an arc wherever it leaps over a gap. */
const wayLine = (way: readonly Square[], side: number): string =>
  way
    .map((square, index) => {
      const before = way[index - 1];
      const spot = `${(square.x + side / 2) * CELL} ${(square.y + side / 2) * CELL}`;
      return !before ? `M${spot}` : neighbours(before, square) ? `L${spot}` : arc(before, square, side);
    })
    .join('');

/** Where on the map the mouse is, in squares and parts of them. */
function pointOf(event: MouseEvent<SVGElement>): Square {
  const box = event.currentTarget.getBoundingClientRect();
  const { width, height } = (event.currentTarget as SVGRectElement).getBBox();
  return { x: ((event.clientX - box.left) / box.width) * (width / CELL), y: ((event.clientY - box.top) / box.height) * (height / CELL) };
}

export function BattleMap(props: {
  battle: Battle;
  party: readonly PartyMember[];
  /** Where the creature whose turn it is can walk; empty when it is not this player's turn. */
  steps: Steps;
  goal: Square | null;
  /** The walk to the goal draws an Opportunity Attack: the warning that stands over it. */
  goalRisk?: string | null;
  onGoal: (square: Square) => void;
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Creatures the chosen attack, spell or feature can be aimed at. */
  targets: ReadonlySet<string>;
  picked: readonly string[];
  range: RangeFeet | null;
  /** Those among the targets that must be walked up to first. */
  distant: ReadonlySet<string>;
  /** What is happening right now, and what still leaves something in sight. */
  beat?: Beat | undefined;
  lingering?: readonly Beat[];
  onPoint: OnPoint;
  /** Areas on the ground: what lasts there, what just went off, what is being aimed. */
  /** Where it is dim or dark, and what gives light. */
  gloom?: Gloom;
  areas?: ReadonlyArray<{ key: string; area: AreaDrawing; mood: AreaMood }>;
  /** Those the aimed area would catch. */
  caught?: ReadonlySet<string> | undefined;
  /** The friends among them it would hurt. */
  endangered?: ReadonlySet<string> | undefined;
  /** Squares a teleport can end on, with the one chosen. */
  leap?: { from: Square; squares: readonly Square[]; goal: Square | null; onPick: (square: Square) => void; /** Something this many squares wide stands around the goal. */ cube?: number } | null;
  /** While an area is being aimed the whole map takes the mouse, in squares and parts of them. */
  onAim?: ((point: Square, place: boolean) => void) | null;
}) {
  const { battle, party, steps, goal, goalRisk, onGoal, selectedId, onSelect, targets, picked, range, distant, beat, lingering = [], onPoint, areas = [], gloom, caught, endangered, leap, onAim } = props;
  const { board, fighters, currentId } = battle;
  const current = fighters.find((fighter) => fighter.id === currentId);
  /** Who rides moves and reaches as its mount does, but leaps through the air alone. */
  const side = current ? spaceOf(current) : 1;
  const own = current ? sideOf(current) : 1;
  const [width, height] = [board.width * CELL, board.height * CELL];
  const frame = useRef<HTMLDivElement>(null);
  const map = useRef<SVGSVGElement>(null);
  useWalks(map, beat, CELL);
  useZoom(frame, map);

  const reach = useMemo(() => {
    const squares = new Map<string, Square>();
    for (const [x, y] of steps) for (let dy = 0; dy < side; dy++) for (let dx = 0; dx < side; dx++) squares.set(`${x + dx},${y + dy}`, { x: x + dx, y: y + dy });
    // The creature's own space belongs to the area it can move in.
    if (steps.length > 0 && current) for (let dy = 0; dy < side; dy++) for (let dx = 0; dx < side; dx++) squares.set(`${current.at.x + dx},${current.at.y + dy}`, { x: current.at.x + dx, y: current.at.y + dy });
    return outline([...squares.values()], 0.12);
  }, [steps, side, current]);
  const leapGround = useMemo(() => outline(leap?.squares ?? [], 0.12), [leap?.squares]);
  const goalCost = goal ? steps.find(([x, y]) => x === goal.x && y === goal.y)?.[2] : undefined;
  const way = goal && current && goalCost !== undefined ? wayTo(board, steps, current.at, goal) : null;

  // A small screen shows part of the map: keep whoever acts, or is hit, in view.
  const struck = beat?.marks.length ? beat.combat.combatants.find(({ id }) => id === beat.marks[0]?.id)?.at : undefined;
  const at = struck ?? current?.at;
  const [x, y] = [at?.x, at?.y];
  useEffect(() => {
    const box = frame.current;
    if (!box || x === undefined || y === undefined) return;
    const scale = box.scrollWidth / board.width;
    box.scrollTo({ left: (x + 0.5) * scale - box.clientWidth / 2, top: (y + 0.5) * scale - box.clientHeight / 2, behavior: 'smooth' });
  }, [x, y, currentId, board.width]);

  // Whoever acts is named first, and the dead last. Under a mount stands its rider's name.
  const tags = nameTags(
    fighters
      .filter(({ seat }) => !seat)
      .sort((a, b) => Number(b.id === currentId) - Number(a.id === currentId) || Number(a.health === 'dead') - Number(b.health === 'dead'))
      .map((fighter) => ({ id: fighter.id, name: (fighters.find(({ riding }) => riding === fighter.id) ?? fighter).name, at: drawnAt(fighter), side: sideOf(fighter) })),
  );

  return (
    <div className="map-frame" ref={frame}>
      <svg ref={map} className="map" viewBox={`0 0 ${width} ${height}`} style={{ aspectRatio: `${width} / ${height}`, '--map-width': `${board.width * 2.4}rem` } as CSSProperties} role="group" aria-label={t('Savaş haritası')}>
        <Terrain board={board} />
        {gloom && <Dark {...gloom} />}
        {board.regions.map((region) => {
          const levels = [2, 6, 10].map((row) => Number(board.height5[row]?.[region.x + Math.floor(region.w / 2)] ?? 0));
          const up = Math.max(...levels) * 5;
          return (
            <text key={region.id} x={(region.x + region.w / 2) * CELL} y={18} className="map-region">
              {region.name}
              {up > 0 && ` · +${up} ft`}
            </text>
          );
        })}
        {reach && <path d={reach} className="map-reach" />}
        {current && range?.far && range.far > range.near && <RangeRing at={current.at} side={side} feet={range.far} long />}
        {current && range && <RangeRing at={current.at} side={side} feet={range.near} />}
        {way && goal && (
          <g className={`map-way${goalRisk ? ' map-way-risk' : ''}`}>
            <path d={wayLine(way, side)} />
            <rect x={goal.x * CELL + 4} y={goal.y * CELL + 4} width={side * CELL - 8} height={side * CELL - 8} rx="7" />
            <text x={(goal.x + side / 2) * CELL} y={(goal.y + side / 2) * CELL + 5}>
              {goalCost} ft
            </text>
            {goalRisk && (
              // Drawn inside the map, over the goal or under it near the top edge, and never wider than it needs.
              <g className="map-risk" transform={`translate(${Math.min(Math.max((goal.x + side / 2) * CELL, goalRisk.length * 3.6 + 12), board.width * CELL - goalRisk.length * 3.6 - 12)} ${goal.y > 0 ? goal.y * CELL - 16 : (goal.y + side) * CELL + 16})`}>
                <rect x={-(goalRisk.length * 3.6 + 10)} y={-13} width={goalRisk.length * 7.2 + 20} height={26} rx="6" />
                <text y={4}>{goalRisk}</text>
              </g>
            )}
          </g>
        )}
        {areas.map(({ key, area, mood }) => (
          <AreaShape key={key} area={area} mood={mood} />
        ))}
        {steps.map(([x, y, cost]) => (
          <rect key={`${x},${y}`} x={x * CELL} y={y * CELL} width={CELL} height={CELL} className="map-step" onClick={() => onGoal({ x, y })}>
            <title>{cost} ft</title>
          </rect>
        ))}
        {leap && <path d={leapGround} className="map-leap" />}
        {leap?.squares.map(({ x, y }) => (
          <rect key={`${x},${y}`} x={x * CELL} y={y * CELL} width={CELL} height={CELL} className="map-step" onClick={() => leap.onPick({ x, y })} />
        ))}
        {leap?.goal && (
          <g className="map-landing">
            <path d={arc(leap.from, leap.goal, own)} />
            {leap.cube && <rect x={(leap.goal.x - (leap.cube - 1) / 2) * CELL} y={(leap.goal.y - (leap.cube - 1) / 2) * CELL} width={leap.cube * CELL} height={leap.cube * CELL} />}
            <circle cx={(leap.goal.x + own / 2) * CELL} cy={(leap.goal.y + own / 2) * CELL} r={own * CELL * 0.42} />
          </g>
        )}
        {/* The fallen lie under the standing, and mounts under their riders, the swallowed on whoever has them. */}
        {[...fighters]
          .sort((a, b) => Number(a.health !== 'dead') - Number(b.health !== 'dead') || Number(a.seat !== undefined) - Number(b.seat !== undefined))
          .map((fighter) => (
            <Token
              key={fighter.id}
              fighter={fighter}
              icon={fighterIcon(fighter, party)}
              current={fighter.id === (beat?.act?.by ?? currentId)}
              selected={fighter.id === selectedId || picked.includes(fighter.id)}
              target={targets.has(fighter.id)}
              distant={distant.has(fighter.id)}
              caught={caught?.has(fighter.id) === true}
              endangered={endangered?.has(fighter.id) === true}
              feet={current && fighter.id !== current.id && (targets.has(fighter.id) || fighter.id === selectedId) ? feetBetween(board, current.at, spaceOf(current), fighter.at, spaceOf(fighter)) : undefined}
              passing={beat?.came?.ids.includes(fighter.id) ? 'coming' : beat?.left?.includes(fighter.id) ? 'leaving' : null}
              times={picked.filter((id) => id === fighter.id).length}
              onPick={() => onSelect(fighter.id)}
              onPoint={onPoint}
            />
          ))}
        {fighters.map((fighter) => {
          const name = tags.get(fighter.id);
          return name !== undefined && <NameTag key={fighter.id} fighter={fighter} name={name} />;
        })}
        {lingering.map((one, index) => (
          <Marks key={one.key} beat={one} fighters={fighters} party={party} newer={lingering.slice(index + 1)} />
        ))}
        <Speech beat={beat} fighters={fighters} width={width} height={height} />
        {onAim && (
          <rect
            width={width}
            height={height}
            className="map-aim"
            onPointerMove={(event) => event.pointerType === 'mouse' && onAim(pointOf(event), false)}
            onClick={(event) => onAim(pointOf(event), true)}
          />
        )}
      </svg>
    </div>
  );
}
