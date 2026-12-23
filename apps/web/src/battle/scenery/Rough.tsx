import type { ReactElement } from 'react';
import { noise } from './things.ts';

/** What makes one square of Difficult Terrain slow, drawn so that it is told from a mere colour. */
const INK = '#15100b';

type Patch = (props: { d: (salt: number) => number }) => ReactElement;

const Mud: Patch = ({ d }) => (
  <>
    <ellipse cx={15 + d(1) * 14} cy={10 + d(2) * 14} rx={7 + d(3) * 8} ry="5" fill="#23180d" stroke="#8a6a44" strokeWidth="1.4" />
    <path d={`M${11 + d(1) * 14} ${8 + d(2) * 14}q5-3 9 0`} stroke="#b59a72" strokeWidth="1.8" fill="none" strokeLinecap="round" />
    <ellipse cx={22 + d(4) * 16} cy={32 + d(5) * 12} rx={4 + d(6) * 7} ry="3.6" fill="#23180d" stroke="#8a6a44" strokeWidth="1.4" />
  </>
);
const Bog: Patch = ({ d }) => (
  <>
    <ellipse cx={24 + d(1) * 6} cy={36} rx="15" ry="6" fill="#1f2a1c" stroke="#7d8a55" strokeWidth="1.3" />
    {d(7) > 0.35 && (
      <g transform={`translate(${(d(2) * 16).toFixed(0)} ${(d(3) * 8 - 4).toFixed(0)})`}>
        <path d="M12 38Q12 26 8 17M17 38V11M22 38Q22 28 27 19M14 38Q11 30 5 27M20 38Q24 32 30 30" stroke={INK} strokeWidth="4" fill="none" strokeLinecap="round" />
        <path d="M12 38Q12 26 8 17M17 38V11M22 38Q22 28 27 19M14 38Q11 30 5 27M20 38Q24 32 30 30" stroke="#93a652" strokeWidth="2" fill="none" strokeLinecap="round" />
        <path d="M17 8V17M27 16V23" stroke={INK} strokeWidth="6.5" strokeLinecap="round" />
        <path d="M17 8V17M27 16V23" stroke="#a06a35" strokeWidth="4" strokeLinecap="round" />
      </g>
    )}
  </>
);
const SoftSand: Patch = ({ d }) => (
  <path d={`M${2 + d(1) * 12} ${10 + d(2) * 12}q8-7 16 0t16 0${d(7) > 0.35 ? `M${d(3) * 16} ${30 + d(4) * 14}q10-8 20 0t14 0` : ''}`} fill="none" stroke="#e8d3a0" strokeWidth="2.6" strokeLinecap="round" opacity=".75" />
);
const DeepSnow: Patch = ({ d }) => (
  <g transform={`translate(${(d(1) * 24 - 12).toFixed(0)} ${(d(2) * 22 - 9).toFixed(0)}) scale(${(0.7 + d(3) * 0.4).toFixed(2)})`}>
    <path d="M3 24Q12 8 24 15Q36 10 46 25Q26 32 3 24Z" fill="#fbfdff" />
    <path d="M3 24Q26 32 46 25" fill="none" stroke="#86a3b8" strokeWidth="2.6" strokeLinecap="round" />
    {d(4) > 0.5 && <path d="M10 43q10-7 24-1" fill="none" stroke="#86a3b8" strokeWidth="2.4" strokeLinecap="round" />}
  </g>
);
const Rubble: Patch = ({ d }) => (
  <g transform={`rotate(${(Math.floor(d(1) * 4) * 90).toFixed(0)} 25 25)`} stroke={INK} strokeWidth="1.8" strokeLinejoin="round">
    <path d="M6 20l4-9l10-2l6 7l-3 9l-11 2Z" fill="#989387" />
    <path d="M29 38l2-9l9-3l6 7l-4 9l-9 1Z" fill="#7f7a70" />
    <path d="M33 13l5-4l6 4l-2 6l-7 1Z" fill="#b3ada0" />
    <path d="M9 39l4-5l7 2l0 6l-7 2Z" fill="#b3ada0" />
    <path d="M26 24l3-2l3 3l-3 3Z" fill="#7f7a70" />
  </g>
);
const Debris: Patch = ({ d }) => (
  <g transform={`rotate(${(d(1) * 180).toFixed(0)} 25 25)`} stroke={INK} strokeWidth="1.8" strokeLinejoin="round">
    <path d="M3 17L36 9L39 17L31 18L6 26Z" fill="#b98a52" />
    <path d="M14 42L20 24L29 27L24 35L22 45Z" fill="#8b5e33" />
    <path d="M33 30L46 27L44 35L35 38Z" fill="#b98a52" />
  </g>
);
const Embers: Patch = ({ d }) => (
  <>
    <path d={`M${5 + d(1) * 6} 14l9 5l5 11l10 3M30 8l3 9l11 4`} fill="none" stroke="#120c0a" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    <path d={`M${5 + d(1) * 6} 14l9 5l5 11l10 3M30 8l3 9l11 4`} fill="none" stroke="#ff8a2e" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx={12 + d(2) * 8} cy="40" r="3" fill="#ffb648" />
    <circle cx={36 + d(3) * 6} cy={34 + d(4) * 8} r="2.2" fill="#ffb648" />
  </>
);
const Weeds: Patch = ({ d }) => (
  <g transform={`translate(${(d(1) * 14 - 4).toFixed(0)} ${(d(2) * 10 - 5).toFixed(0)})`} fill="none" strokeLinecap="round">
    <path d="M12 40Q6 30 12 23T11 9M21 42Q17 32 23 25T24 13M31 40Q29 33 34 27T35 16" stroke={INK} strokeWidth="6" />
    <path d="M12 40Q6 30 12 23T11 9M21 42Q17 32 23 25T24 13M31 40Q29 33 34 27T35 16" stroke="#58b27c" strokeWidth="3.4" />
  </g>
);
const Shallows: Patch = ({ d }) => (
  <path d={`M${4 + d(1) * 8} ${12 + d(2) * 6}q6-5 12 0t12 0M${10 + d(3) * 8} ${28 + d(4) * 4}q6-5 12 0t12 0M${3 + d(5) * 8} ${43}q6-5 12 0t12 0`} fill="none" stroke="#c4e6ea" strokeWidth="2.4" strokeLinecap="round" opacity=".8" />
);

const PATCHES: Readonly<Record<string, Patch>> = { grass: Mud, swamp: Bog, sand: SoftSand, snow: DeepSnow, stone: Rubble, city: Rubble, wood: Debris, lava: Embers, deep: Weeds, sea: Shallows };

export function RoughSquare({ x, y, theme }: { x: number; y: number; theme: string }) {
  const Patch = PATCHES[theme] ?? Mud;
  return (
    <g transform={`translate(${x * 50} ${y * 50})`}>
      <Patch d={(salt) => noise(x, y, salt)} />
    </g>
  );
}
