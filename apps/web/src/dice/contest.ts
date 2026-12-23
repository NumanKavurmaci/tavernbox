/** What is painted around two dice when Advantage or Disadvantage chooses between them. */

type Spot = readonly [number, number];

/** Always the same for the same number, so that a redraw does not flicker. */
const chance = (seed: number): number => {
  const wave = Math.sin(seed * 91.7 + 4.3) * 24634.6345;
  return wave - Math.floor(wave);
};

function halo(ctx: CanvasRenderingContext2D, [x, y]: Spot, reach: number, colour: string, strength: number): void {
  const light = ctx.createRadialGradient(x, y, reach * 0.3, x, y, reach);
  light.addColorStop(0, `rgb(${colour} / ${strength})`);
  light.addColorStop(1, `rgb(${colour} / 0%)`);
  ctx.fillStyle = light;
  ctx.fillRect(x - reach, y - reach, reach * 2, reach * 2);
}

/** Where the two dice hit each other: a short flash and splinters of light. `time` runs from 0 to 1. */
export function clash(ctx: CanvasRenderingContext2D, [x, y]: Spot, radius: number, time: number): void {
  if (time <= 0 || time >= 1) return;
  ctx.save();
  halo(ctx, [x, y], radius * (0.5 + time * 0.8), '255 240 210', 0.75 * (1 - time));
  ctx.strokeStyle = '#ffeec8';
  ctx.lineCap = 'round';
  ctx.globalAlpha = 1 - time;
  ctx.lineWidth = radius * 0.05 * (1 - time * 0.6);
  for (let index = 0; index < 12; index++) {
    // Mostly up and down, out of the gap between the dice.
    const angle = (index % 2 ? 1 : -1) * (Math.PI / 2 + (chance(index) - 0.5) * 1.5);
    const far = radius * (0.25 + (1 - (1 - time) ** 2) * (0.7 + chance(index + 20) * 0.9));
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(angle) * far, y + Math.sin(angle) * far);
    ctx.lineTo(x + Math.cos(angle) * (far + radius * 0.22), y + Math.sin(angle) * (far + radius * 0.22));
    ctx.stroke();
  }
  ctx.restore();
}

/** Advantage: rays turn slowly behind the die and motes of light rise from it. */
export function blessing(ctx: CanvasRenderingContext2D, [x, y]: Spot, radius: number, strength: number, seconds: number): void {
  ctx.save();
  halo(ctx, [x, y], radius * 1.9, '120 205 255', 0.5 * strength);
  ctx.translate(x, y);
  ctx.rotate(seconds * 0.35);
  const reach = radius * (1.1 + strength * 0.65);
  const ray = ctx.createRadialGradient(0, 0, radius * 0.8, 0, 0, reach);
  ray.addColorStop(0, `rgb(205 240 255 / ${0.5 * strength})`);
  ray.addColorStop(1, 'rgb(205 240 255 / 0%)');
  ctx.fillStyle = ray;
  for (let index = 0; index < 12; index++) {
    const angle = (index / 12) * Math.PI * 2;
    const half = index % 2 ? 0.05 : 0.1;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(angle - half) * reach, Math.sin(angle - half) * reach);
    ctx.lineTo(Math.cos(angle + half) * reach, Math.sin(angle + half) * reach);
    ctx.fill();
  }
  ctx.restore();
  drift(ctx, [x, y], radius, strength, seconds, -1, '#dff5ff');
}

/** Disadvantage: smoke gathers around the die and embers sink from it. */
export function curse(ctx: CanvasRenderingContext2D, [x, y]: Spot, radius: number, strength: number, seconds: number): void {
  ctx.save();
  halo(ctx, [x, y], radius * 1.75, '214 62 22', 0.5 * strength);
  for (let index = 0; index < 9; index++) {
    const angle = (index / 9) * Math.PI * 2 - seconds * 0.5;
    const far = radius * (1.12 + Math.sin(seconds * 1.3 + index * 2.1) * 0.1);
    halo(ctx, [x + Math.cos(angle) * far, y + Math.sin(angle) * far * 0.92], radius * (0.45 + chance(index) * 0.25), '10 4 8', 0.6 * strength);
  }
  ctx.restore();
  // The blow of its landing runs out over the table.
  const blow = (seconds - 0.45) / 0.5;
  if (blow > 0 && blow < 1) {
    ctx.save();
    ctx.globalAlpha = (1 - blow) * 0.8;
    ctx.strokeStyle = '#ff7a3a';
    ctx.lineWidth = radius * 0.07 * (1 - blow * 0.7);
    ctx.beginPath();
    ctx.ellipse(x, y + radius * 0.35, radius * (0.9 + blow * 1.3), radius * (0.6 + blow * 0.7), 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  drift(ctx, [x, y], radius, strength, seconds, 1, '#ff9a55');
}

/** Small lights around a die, rising (-1) or sinking (1). */
function drift(ctx: CanvasRenderingContext2D, [x, y]: Spot, radius: number, strength: number, seconds: number, down: 1 | -1, colour: string): void {
  ctx.save();
  ctx.fillStyle = colour;
  for (let index = 0; index < 16; index++) {
    const life = (seconds * (0.35 + chance(index) * 0.3) + chance(index + 40)) % 1;
    const sway = Math.sin(life * 5 + index) * radius * 0.08;
    ctx.globalAlpha = strength * Math.sin(life * Math.PI) * 0.9;
    ctx.beginPath();
    ctx.arc(x + (chance(index + 80) - 0.5) * radius * 2.7 + sway, y + down * radius * (life * 2 - 0.65), radius * (0.022 + chance(index + 9) * 0.025), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** The higher die breaks: cracks run over it from where it was struck. The number stays readable. */
export function cracks(ctx: CanvasRenderingContext2D, [x, y]: Spot, radius: number, grown: number): void {
  ctx.save();
  ctx.strokeStyle = 'rgb(8 5 10 / 85%)';
  ctx.lineWidth = Math.max(1, radius * 0.045);
  ctx.lineJoin = 'bevel';
  const [sx, sy] = [x + radius * 0.52, y - radius * 0.5];
  for (let index = 0; index < 6; index++) {
    const angle = (index / 6) * Math.PI * 2 + chance(index + 3) * 0.6;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    for (let step = 1; step <= 4; step++) {
      const far = radius * 0.3 * step * grown;
      const bent = angle + (chance(index * 5 + step) - 0.5) * 0.7;
      const [px, py] = [sx + Math.cos(bent) * far, sy + Math.sin(bent) * far];
      const off = Math.hypot(px - x, py - y) / radius;
      if (off > 0.86 || off < 0.45) break;
      ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  ctx.restore();
}

/** Splinters of the broken die fly off and fall. `time` runs from 0 to 1. */
export function shards(ctx: CanvasRenderingContext2D, [x, y]: Spot, radius: number, time: number): void {
  if (time <= 0 || time >= 1) return;
  ctx.save();
  for (let index = 0; index < 14; index++) {
    const angle = -Math.PI / 2 + (chance(index) - 0.5) * 4.4;
    const far = radius * (0.5 + (1 - (1 - time) ** 2) * (0.6 + chance(index + 30) * 1.1));
    const size = radius * (0.07 + chance(index + 60) * 0.12) * (1 - time * 0.4);
    ctx.save();
    ctx.globalAlpha = (1 - time) * 0.95;
    ctx.translate(x + Math.cos(angle) * far, y + Math.sin(angle) * far + time * time * radius * 1.3);
    ctx.rotate(time * (chance(index + 7) - 0.5) * 14);
    ctx.fillStyle = index % 3 ? '#8a7fb0' : '#d9cff2';
    ctx.beginPath();
    ctx.moveTo(-size, size * 0.7);
    ctx.lineTo(size * 0.9, size * 0.4);
    ctx.lineTo(size * 0.1, -size);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}
