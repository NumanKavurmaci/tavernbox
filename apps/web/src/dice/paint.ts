import { about, add, both, cross, dot, facing, solidFor, turned, unit, type Turn, type Vec } from './solids.ts';

/** How a die looks: its body in light and in shade, its edges and its numbers. */
export interface Finish {
  light: readonly [number, number, number];
  shade: readonly [number, number, number];
  edge: string;
  number: string;
}

export const FINISHES = {
  /** Deep violet with gold numbers, for the dice of the roll itself. */
  gem: { light: [126, 98, 214], shade: [32, 20, 74], edge: 'rgb(231 192 121 / 75%)', number: '#ffe2a6' },
  /** Dark gold for the dice that come on top, such as that of Bless. */
  gold: { light: [240, 196, 112], shade: [104, 66, 18], edge: 'rgb(255 236 196 / 80%)', number: '#231703' },
  /** The die Advantage keeps: ice with light in it. */
  blessed: { light: [128, 214, 250], shade: [18, 62, 128], edge: 'rgb(226 248 255 / 90%)', number: '#ffffff' },
  /** The die Disadvantage forces on the player: black glass with embers along its edges. */
  cursed: { light: [92, 58, 58], shade: [16, 8, 12], edge: 'rgb(255 122 58 / 90%)', number: '#ffb488' },
  /** The higher die Disadvantage breaks. */
  stone: { light: [138, 132, 144], shade: [40, 37, 46], edge: 'rgb(210 204 218 / 45%)', number: '#e6e0ee' },
  /** A natural 20. */
  triumph: { light: [255, 214, 120], shade: [140, 82, 12], edge: 'rgb(255 246 220 / 95%)', number: '#2a1800' },
  /** A natural 1. */
  doom: { light: [118, 110, 122], shade: [28, 25, 32], edge: 'rgb(224 118 107 / 70%)', number: '#ff9d92' },
} as const satisfies Record<string, Finish>;

const LIGHT = unit([-0.45, 0.62, 0.72]);
/** Halfway between the light and the eye: where a polished face flashes. */
const FLASH = unit(add(LIGHT, [0, 0, 1]));
/** The eye, in radii above the die. */
const EYE = 6;

interface Look {
  x: number;
  y: number;
  /** In pixels. */
  radius: number;
  turn: Turn;
  sides: number;
  finish: Finish;
  /** The number to write on the face that comes up in place of the solid's own, for a d100. */
  relabel?: { face: number; text: string };
  alpha?: number;
}

/** The face that shows a value, and the text it needs when the solid has no such number. */
export function landingOn(sides: number, value: number): { face: number; text: string } {
  const { faces } = solidFor(sides);
  const face = faces.findIndex((one) => one.value === value);
  return { face: face < 0 ? 0 : face, text: String(value) };
}

/** The die at rest with a value up: nearly flat to the viewer, a touch askew, as thrown dice lie. */
export function resting(sides: number, value: number, askew = 0): Turn {
  const { faces } = solidFor(sides);
  return both(about([1, 0.35, 0], 0.13), both(about([0, 0, 1], askew), facing(faces[landingOn(sides, value).face]!)));
}

export function paintDie(ctx: CanvasRenderingContext2D, { x, y, radius, turn, sides, finish, relabel, alpha = 1 }: Look): void {
  const solid = solidFor(sides);
  const spot = (v: Vec): [number, number] => {
    const near = EYE / (EYE - v[2]);
    return [x + v[0] * radius * near, y - v[1] * radius * near];
  };
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.lineJoin = 'round';
  solid.faces.forEach((face, index) => {
    const normal = turned(turn, face.normal);
    const centre = turned(turn, face.centre);
    // Of a convex solid, whatever faces the eye is in front.
    if (dot(normal, add([0, 0, EYE], centre, -1)) <= 0) return;
    const corners = face.corners.map((corner) => spot(turned(turn, corner)));
    const lit = Math.max(0, dot(normal, LIGHT));
    const flash = Math.max(0, dot(normal, FLASH)) ** 22;
    const tone = (level: number) => `rgb(${finish.light.map((full, i) => Math.round(finish.shade[i]! + (full - finish.shade[i]!) * Math.min(1, level) + 70 * flash)).join(' ')})`;

    ctx.beginPath();
    corners.forEach(([cx, cy], i) => (i ? ctx.lineTo(cx, cy) : ctx.moveTo(cx, cy)));
    ctx.closePath();
    const [mx, my] = spot(centre);
    const wide = radius * 0.75;
    const sheen = ctx.createLinearGradient(mx - wide, my - wide, mx + wide, my + wide);
    sheen.addColorStop(0, tone(lit * 1.12 + 0.1));
    sheen.addColorStop(1, tone(lit * 0.72));
    ctx.fillStyle = sheen;
    ctx.fill();
    ctx.strokeStyle = finish.edge;
    ctx.lineWidth = Math.max(0.8, radius * 0.026);
    ctx.stroke();

    // The number lies on the face: its right and its up are those of the face, as the eye sees them.
    const up = turned(turn, face.up);
    const right = cross(up, normal);
    const [rx, ry] = spot(add(centre, right, 0.01));
    const [ux, uy] = spot(add(centre, up, 0.01));
    const text = relabel?.face === index ? relabel.text : String(face.value);
    const size = face.room * (text.length > 2 ? 0.8 : text.length > 1 ? 1.12 : 1.3);
    ctx.save();
    ctx.transform((rx - mx) * 100, (ry - my) * 100, -(ux - mx) * 100, -(uy - my) * 100, mx, my);
    ctx.scale(size / 100, size / 100);
    ctx.font = '800 100px system-ui, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.globalAlpha *= Math.min(1, 0.35 + normal[2] * 0.75);
    ctx.fillStyle = finish.number;
    ctx.fillText(text, 0, 36);
    // On its own, a 6 looks like a 9.
    if (solid.sides > 8 && (text === '6' || text === '9')) ctx.fillRect(-27, 48, 54, 8);
    ctx.restore();
  });
  ctx.restore();
}

/** The shadow under a die: close and dark on the table, wide and faint while it is in the air. */
export function paintShadow(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, height: number, alpha = 1): void {
  const reach = radius * (1.12 + height * 0.5);
  const [cx, cy] = [x + radius * (0.1 + height * 0.55), y + radius * (0.2 + height * 0.9)];
  const dark = ctx.createRadialGradient(cx, cy, reach * 0.35, cx, cy, reach);
  dark.addColorStop(0, `rgb(0 0 0 / ${(0.62 * alpha) / (1 + height * 1.6)})`);
  dark.addColorStop(1, 'rgb(0 0 0 / 0%)');
  ctx.fillStyle = dark;
  ctx.fillRect(cx - reach, cy - reach, reach * 2, reach * 2);
}
