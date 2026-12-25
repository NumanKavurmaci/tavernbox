import type { ReactElement } from 'react';
import { noise, type Thing, type ThingKind } from './things.ts';

/**
 * The things on the map, seen from above at a slant: a top in the light, a front in the shade and a
 * dark line around both, so that each can be told by its shape alone. Every drawing fills squares of
 * 50 units; those over several squares get their size.
 */
const INK = '#15100b';
const line = { stroke: INK, strokeWidth: 2, strokeLinejoin: 'round', strokeLinecap: 'round' } as const;

interface Size {
  w: number;
  h: number;
  /** Varies from place to place, always the same for one place. */
  dice: (salt: number) => number;
  theme: string;
}

const Shade = ({ cx, cy, rx, ry }: { cx: number; cy: number; rx: number; ry: number }) => <ellipse cx={cx + 4} cy={cy + 3} rx={rx} ry={ry} fill="#000" opacity=".42" />;

/** A block: its lit top, and its front below that. */
const Block = ({ x, y, w, h, front, top, face }: { x: number; y: number; w: number; h: number; front: number; top: string; face: string }) => (
  <>
    <rect x={x + 5} y={y + 7} width={w} height={h} rx="3" fill="#000" opacity=".42" />
    <rect x={x} y={y} width={w} height={h} rx="2.5" fill={face} {...line} />
    <rect x={x} y={y} width={w} height={h - front} rx="2.5" fill={top} {...line} />
  </>
);

/* ------------------------------------------------------------- plants */

const TUFTS = [[25, 11, 11], [12, 19, 10.5], [38, 19, 10.5], [18, 30, 10], [33, 30, 10], [25, 21, 12]] as const;

function Oak({ dice, theme }: Size) {
  const [dark, mid, light] = theme === 'grass' ? ['#23421f', '#3d6a2f', '#6b9a45'] : ['#22402a', '#3a6540', '#639257'];
  const turned = dice(1) > 0.5 ? 'matrix(-1 0 0 1 50 0)' : undefined;
  return (
    <g transform={turned}>
      <Shade cx={25} cy={43} rx={21} ry={8} />
      <path d="M21 30L19.5 46Q25 50 31 46L29 30Z" fill="#6b4a2b" {...line} />
      {TUFTS.map(([x, y, r]) => <circle key={`${x}${y}`} cx={x} cy={y} r={r + 1.5} fill={INK} />)}
      {TUFTS.map(([x, y, r]) => <circle key={`${x}${y}`} cx={x} cy={y} r={r} fill={dark} />)}
      {TUFTS.map(([x, y, r]) => <circle key={`${x}${y}`} cx={x - 1.5} cy={y - 2.5} r={r * 0.78} fill={mid} />)}
      <path d="M17 9q5-5 11-2M8 17q2-5 7-5M31 15q5-3 9 1M20 21q5-4 10 0M13 28q3-3 7-1" fill="none" stroke={light} strokeWidth="3" strokeLinecap="round" />
    </g>
  );
}

function Pine() {
  return (
    <>
      <Shade cx={25} cy={44} rx={19} ry={7} />
      <rect x="21.5" y="37" width="7" height="11" fill="#5d3f26" {...line} />
      {[[42, 20], [31, 16.5], [20, 12.5]].map(([y, r]) => (
        <g key={y}>
          <path d={`M25 ${y! - 21}L${25 + r!} ${y}L${25 + r! * 0.5} ${y! - 2}L25 ${y! + 2}L${25 - r! * 0.5} ${y! - 2}L${25 - r!} ${y}Z`} fill="#2c5a48" {...line} />
          <path d={`M25 ${y! - 19}L${25 + r! * 0.55} ${y! - 6}L${25 + r! * 0.1} ${y! - 9}L${25 - r! * 0.35} ${y! - 5}L${25 - r! * 0.6} ${y! - 7}Z`} fill="#f2f7fa" />
        </g>
      ))}
    </>
  );
}

function Willow() {
  return (
    <>
      <Shade cx={25} cy={45} rx={21} ry={6} />
      <path d="M22 24Q23 38 15 48Q25 45 35 48Q27 38 28 24Z" fill="#6b5535" {...line} />
      <path d="M2 39Q3 28 6 20Q9 3 25 3Q41 3 44 20Q47 28 48 39Q43 41 42 31Q40 38 36 30Q34 35 31 25Q25 31 19 25Q16 35 14 30Q10 38 8 31Q7 41 2 39Z" fill="#4a6a35" {...line} />
      <path d="M10 27Q10 11 22 8M16 24Q17 15 24 12M34 24Q33 15 27 12M40 27Q40 12 30 8" fill="none" stroke="#9bb35a" strokeWidth="2.8" strokeLinecap="round" />
    </>
  );
}

function Palm() {
  return (
    <>
      <Shade cx={27} cy={45} rx={15} ry={5} />
      <path d="M21 19Q31 32 25 47L32 47Q37 31 27 17Z" fill="#96703f" {...line} />
      <path d="M27 26l5-1M30 33l5 0M29 40l5 0" stroke={INK} strokeWidth="1.6" />
      {[[-160, 23], [-115, 17], [-60, 17], [-15, 23], [25, 20], [150, 20]].map(([turn, long]) => (
        <g key={turn} transform={`translate(24 17) rotate(${turn})`}>
          <path d={`M0 0Q${long! / 2} -9 ${long} 2Q${long! / 2} 3 0 0Z`} fill="#4f8437" {...line} strokeWidth="1.7" />
        </g>
      ))}
      <circle cx="22" cy="19" r="3.2" fill="#6d4a26" {...line} strokeWidth="1.5" />
      <circle cx="28" cy="20" r="3.2" fill="#6d4a26" {...line} strokeWidth="1.5" />
    </>
  );
}

function BurntTree() {
  return (
    <>
      <Shade cx={25} cy={45} rx={14} ry={5} />
      {[[9, INK], [5, '#4b3f3a']].map(([width, stroke]) => (
        <path key={width} d="M25 47V22M25 33L11 19M25 29L40 15M25 22L18 5M25 23L31 6M16 24L6 25M35 20L45 24" fill="none" stroke={stroke as string} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />
      ))}
      <path d="M25 45V34M13 21l3 3M37 18l-3 3" stroke="#ff8a35" strokeWidth="2.2" strokeLinecap="round" />
    </>
  );
}

function Kelp() {
  const ribbons = ['M13 47Q5 38 13 29T12 12L15 5Q22 14 17 26T19 47Z', 'M23 47Q18 36 25 27T24 9L28 2Q35 12 29 26T30 47Z', 'M35 47Q31 38 37 31T37 17L41 11Q47 20 42 32T41 47Z'];
  return (
    <>
      <Shade cx={26} cy={45} rx={19} ry={6} />
      {ribbons.map((d, index) => <path key={d} d={d} fill={['#a8892f', '#d1b04a', '#94762a'][index]} {...line} />)}
      <path d="M14 42Q9 36 14 29T14 12M26 42Q22 36 27 27T27 9M38 43Q35 38 39 31T40 17" fill="none" stroke="#fff0b4" strokeWidth="1.6" opacity=".8" />
    </>
  );
}

/* -------------------------------------------------- things of the wild */

/** Lying things are drawn from left to right and turned when they lie the other way. */
const Lying = ({ w, h, children }: { w: number; h: number; children: (long: number) => ReactElement }) =>
  h > w ? <g transform={`translate(${w} 0) rotate(90)`}>{children(h)}</g> : children(w);

function Log({ w, h, theme }: Size) {
  const [bark, light] = theme === 'deep' ? ['#4e5c48', '#7d9175'] : theme === 'swamp' ? ['#594529', '#7f6a40'] : ['#7a5230', '#a87a4a'];
  return (
    <Lying w={w} h={h}>
      {(long) => (
        <>
          <rect x="8" y="17" width={long - 10} height="28" rx="12" fill="#000" opacity=".42" />
          <path d={`M${long * 0.55} 12l7-9l7 3l-4 9Z`} fill={bark} {...line} />
          <path d={`M12 10H${long - 9}Q${long - 1} 24 ${long - 9} 39H12Z`} fill={bark} {...line} />
          <path d={`M22 15H${long - 14}`} stroke={light} strokeWidth="4.5" strokeLinecap="round" />
          <path d={`M24 23H${long * 0.5}M${long * 0.6} 25H${long - 14}M28 32H${long - 22}`} stroke={INK} strokeWidth="1.8" strokeLinecap="round" opacity=".75" />
          <ellipse cx="12" cy="24.5" rx="8.5" ry="14.5" fill="#e0b87e" {...line} />
          <ellipse cx="12" cy="24.5" rx="5" ry="9" fill="none" stroke="#8d6236" strokeWidth="1.8" />
          <ellipse cx="12" cy="24.5" rx="1.5" ry="3" fill="#8d6236" />
          {theme === 'snow' && <path d={`M24 11q8-5 17-1t16 0t${Math.max(8, long - 72)} 0q-4 7-14 5t-20 1t-20-2Z`} fill="#f4f8fb" />}
          {(theme === 'swamp' || theme === 'deep') && <path d={`M26 11q10-3 18 0l-3 9q-5-4-8 1q-6-3-7-10ZM${long - 26} 11l12 0q2 8-3 12q-6-5-9-12Z`} fill={theme === 'deep' ? '#48b07f' : '#6f8a3a'} />}
        </>
      )}
    </Lying>
  );
}

function Stump({ theme }: Size) {
  return (
    <>
      <Shade cx={26} cy={38} rx={21} ry={10} />
      <path d="M10 19L8 37L2 43Q12 45 16 42Q25 48 34 42Q40 46 48 42L42 37L40 19Z" fill="#6d4a2b" {...line} />
      <path d="M15 27l-1 10M23 29v12M33 28l1 10" stroke={INK} strokeWidth="1.7" opacity=".7" />
      <ellipse cx="25" cy="18" rx="15.5" ry="9" fill="#e0b87e" {...line} />
      <ellipse cx="25" cy="18" rx="10" ry="5.6" fill="none" stroke="#94683a" strokeWidth="1.7" />
      <ellipse cx="25" cy="18" rx="4.5" ry="2.5" fill="none" stroke="#94683a" strokeWidth="1.7" />
      {theme === 'swamp' && <path d="M10 25q7 5 12 1l-3 10q-7 1-9-11Z" fill="#6f8a3a" />}
    </>
  );
}

const ROCK: Readonly<Record<string, readonly [string, string, string]>> = {
  sand: ['#8f7750', '#b99d6c', '#dcc391'],
  lava: ['#2f2826', '#4e4340', '#75655f'],
  deep: ['#35564f', '#4f7a70', '#7faa9b'],
  snow: ['#5b6873', '#83919c', '#aebac3'],
};
const GREY = ['#5d5b56', '#85827a', '#b3afa4'] as const;

function Rock({ theme, moss }: { theme: string; moss: boolean }) {
  const [dark, mid, light] = ROCK[theme] ?? GREY;
  return (
    <>
      <Shade cx={26} cy={40} rx={22} ry={9} />
      <path d="M4 36L8 20L18 8L33 6L43 16L47 33L41 43L24 46L9 43Z" fill={dark} {...line} />
      <path d="M8 20L18 8L33 6L43 16L33 24L17 25Z" fill={light} />
      <path d="M8 20L17 25L20 45L9 43L4 36Z" fill={mid} />
      <path d="M17 25L33 24L36 44M33 24L43 16M8 20L17 25L20 45" fill="none" stroke={INK} strokeWidth="1.5" opacity=".55" />
      {theme === 'snow' && <path d="M8 20L18 8L33 6L43 16Q38 22 33 18Q28 26 22 20Q15 27 8 20Z" fill="#f7fafc" />}
      {moss && <path d="M18 8L30 6.5Q29 14 22 13Q19 19 11 17Z" fill="#76903f" />}
    </>
  );
}
const Boulder = ({ theme, dice }: Size) => (
  <g transform={dice(2) > 0.5 ? 'matrix(-1 0 0 1 50 0)' : undefined}>
    <Rock theme={theme} moss={theme === 'swamp' || (theme === 'grass' && dice(3) > 0.4)} />
  </g>
);

function Rocks({ w, h, theme }: Size) {
  return (
    <>
      {Array.from({ length: Math.max(w, h) / 50 }, (_, index) => (
        <g key={index} transform={`translate(${w > h ? index * 50 : 0} ${h > w ? index * 50 : 0})${index % 2 ? ' matrix(-1 0 0 1 50 0)' : ''}`}>
          <Rock theme={theme} moss={false} />
        </g>
      ))}
    </>
  );
}

function Crystal() {
  return (
    <>
      <Shade cx={26} cy={42} rx={20} ry={8} />
      <ellipse cx="25" cy="38" rx="24" ry="13" fill="#ff7b2e" opacity=".28" />
      {['M6 42L10 22L16 17L21 42Z', 'M17 45L20 10L27 2L33 11L33 45Z', 'M31 43L37 19L42 16L45 41Z'].map((d) => <path key={d} d={d} fill="#4a2342" {...line} />)}
      <path d="M10 22L16 17L15 41L9 41ZM20 10L27 2L26 44L18 44ZM37 19L42 16L39 41L33 42Z" fill="#b0508c" />
      <path d="M22 14L26 6M12 24L14 20M38 23L40 19" stroke="#ffd0ea" strokeWidth="2.2" strokeLinecap="round" />
    </>
  );
}

function Coral({ w, h }: Size) {
  return (
    <>
      {Array.from({ length: Math.max(w, h) / 50 }, (_, index) => (
        <g key={index} transform={`translate(${w > h ? index * 50 : 0} ${h > w ? index * 50 : 0})`}>
          <Shade cx={25} cy={43} rx={19} ry={7} />
          {[[10.5, INK], [6.5, index % 2 ? '#f0a04b' : '#e8637c']].map(([width, stroke]) => (
            <path key={width} d="M25 43V26M25 36Q12 34 11 19M25 33Q39 32 39 16M25 27Q17 20 20 8M25 27Q32 20 31 8M12 26L5 22M38 24L45 21" fill="none" stroke={stroke as string} strokeWidth={width} strokeLinecap="round" />
          ))}
          <path d="M24 40V29M11 24v-4M20 13v-4M31 13v-4M39 21v-4" stroke="#ffd9d6" strokeWidth="1.8" strokeLinecap="round" />
        </g>
      ))}
    </>
  );
}

/* ----------------------------------------------------- things people made */

const WOOD = { top: '#c4955a', face: '#8b5e33', dark: '#5c3b1e' } as const;

function Barrel() {
  return (
    <>
      <Shade cx={26} cy={42} rx={18} ry={7} />
      <path d="M11 11Q4 27 11 42Q25 50 39 42Q46 27 39 11Z" fill="#9a6535" {...line} />
      <path d="M12 14Q7 27 13 42L18 44Q13 28 18 15Z" fill="#c78d50" />
      <path d="M20 16Q17 30 21 46M30 16Q33 30 29 46" fill="none" stroke={INK} strokeWidth="1.5" opacity=".6" />
      <path d="M8.5 22Q25 30 41.5 22M9 34Q25 42 41 34" fill="none" stroke={INK} strokeWidth="6" />
      <path d="M8.5 22Q25 30 41.5 22M9 34Q25 42 41 34" fill="none" stroke="#c3c0b8" strokeWidth="3" />
      <ellipse cx="25" cy="11" rx="14.5" ry="7" fill="#c3c0b8" {...line} />
      <ellipse cx="25" cy="11" rx="11" ry="4.7" fill={WOOD.top} stroke={INK} strokeWidth="1.3" />
      <path d="M21 7V15M29 7V15" stroke={INK} strokeWidth="1.2" opacity=".6" />
    </>
  );
}

function OneCrate({ dice }: { dice: number }) {
  const tilt = dice * 6 - 3;
  return (
    <g transform={`rotate(${tilt.toFixed(1)} 25 25)`}>
      <Block x={5} y={5} w={40} h={41} front={21} top={WOOD.top} face={WOOD.face} />
      <path d="M5 11.5H45M5 18.5H45" stroke={INK} strokeWidth="1.3" opacity=".55" />
      <path d="M9 41L41 29.5" stroke={INK} strokeWidth="7" />
      <path d="M9 41L41 29.5" stroke={WOOD.top} strokeWidth="4" />
      <path d="M8.5 25V46M41.5 25V46" stroke={INK} strokeWidth="7" />
      <path d="M8.5 26V45M41.5 26V45" stroke={WOOD.top} strokeWidth="4.5" />
      <path d="M5 25H45V46H5Z" fill="none" {...line} />
    </g>
  );
}
const Crate = ({ dice }: Size) => <OneCrate dice={dice(1)} />;
const Crates = ({ w, h, dice }: Size) => (
  <>
    {Array.from({ length: Math.max(w, h) / 50 }, (_, index) => (
      <g key={index} transform={`translate(${w > h ? index * 50 : 0} ${h > w ? index * 50 : 0})`}>
        {index === 1 && dice(4) > 0.4 ? <Barrel /> : <OneCrate dice={dice(5 + index)} />}
      </g>
    ))}
  </>
);

function Chest() {
  return (
    <>
      <Shade cx={26} cy={42} rx={22} ry={7} />
      <rect x="4" y="23" width="42" height="21" rx="2" fill="#7c4a24" {...line} />
      <path d="M4 24V16Q4 6 13 6H37Q46 6 46 16V24Z" fill="#b0702f" {...line} />
      <path d="M8 14Q9 9.5 14 9.5H36" fill="none" stroke="#e2a864" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M12.5 6V44M37.5 6V44" stroke={INK} strokeWidth="6.5" />
      <path d="M12.5 7V43M37.5 7V43" stroke="#e5bd55" strokeWidth="3.6" />
      <path d="M4 24H46" stroke={INK} strokeWidth="2.5" />
      <rect x="19.5" y="18" width="11" height="13" rx="2" fill="#f2cf6b" {...line} />
      <path d="M25 23V27" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />
    </>
  );
}

function Amphora() {
  return (
    <>
      <Shade cx={26} cy={44} rx={14} ry={5} />
      <path d="M17 12Q5 12 9 25M33 12Q45 12 41 25" fill="none" stroke={INK} strokeWidth="6.5" />
      <path d="M17 12Q5 12 9 25M33 12Q45 12 41 25" fill="none" stroke="#c0703f" strokeWidth="3" />
      <path d="M18 6H32L30 14Q43 20 40 31Q37 41 30 46H20Q13 41 10 31Q7 20 20 14Z" fill="#c0703f" {...line} />
      <path d="M16 21Q12 28 17 36" fill="none" stroke="#eab183" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M10 27l5 4l5-4l5 4l5-4l5 4l5-4" fill="none" stroke="#5a2c16" strokeWidth="2.2" />
      <ellipse cx="25" cy="6.5" rx="8" ry="3" fill="#6d3a1e" {...line} />
    </>
  );
}

function Table({ w, h }: Size) {
  const across = w > h;
  const places = Array.from({ length: Math.max(w, h) / 50 }, (_, index) => index * 50 + 25);
  return (
    <>
      {places.map((at) =>
        across ? (
          <g key={at}>
            <rect x={at - 8} y="1" width="16" height="10" rx="3" fill={WOOD.face} {...line} />
            <rect x={at - 8} y="41" width="16" height="9" rx="3" fill={WOOD.face} {...line} />
          </g>
        ) : (
          <g key={at}>
            <rect x="0.5" y={at - 9} width="9" height="16" rx="3" fill={WOOD.face} {...line} />
            <rect x="40.5" y={at - 9} width="9" height="16" rx="3" fill={WOOD.face} {...line} />
          </g>
        ),
      )}
      <Block x={across ? 4 : 8} y={across ? 7 : 4} w={across ? w - 8 : 34} h={across ? 36 : h - 8} front={7} top="#b98348" face={WOOD.dark} />
      <path d={across ? `M6 16H${w - 6}M6 27H${w - 6}` : `M19 6V${h - 13}M31 6V${h - 13}`} stroke={INK} strokeWidth="1.3" opacity=".45" />
      {places.map((at, index) => (
        <g key={at} transform={across ? `translate(${at - 25} 0)` : `translate(0 ${at - 26})`}>
          {index % 2 === 0 ? (
            <>
              <circle cx="21" cy="21" r="7.5" fill="#e9e3d3" {...line} strokeWidth="1.5" />
              <circle cx="21" cy="21" r="4" fill="#c98a3c" />
              <path d="M30 14h6v9h-6Z" fill="#c3c0b8" {...line} strokeWidth="1.5" />
            </>
          ) : (
            <>
              <circle cx="25" cy="17" r="10" fill="#ffc95e" opacity=".35" />
              <rect x="22" y="17" width="6" height="10" fill="#f4ead0" {...line} strokeWidth="1.5" />
              <path d="M25 9Q29 14 25 17Q21 14 25 9Z" fill="#ffb02e" stroke={INK} strokeWidth="1.2" />
            </>
          )}
        </g>
      ))}
    </>
  );
}

function Sarcophagus({ w, h }: Size) {
  const across = w > h;
  const [cx, cy] = [w / 2, h / 2 - 5];
  return (
    <>
      <Block x={4} y={4} w={w - 8} h={h - 8} front={12} top="#aaa69a" face="#65625b" />
      <rect x="9.5" y="9" width={w - 19} height={h - 30} rx="2" fill="#c9c5b8" stroke={INK} strokeWidth="1.5" />
      <path
        d={across ? `M${cx - 26} ${cy}H${cx + 26}M${cx - 11} ${cy - 8}V${cy + 8}` : `M${cx} ${cy - 24}V${cy + 24}M${cx - 9} ${cy - 10}H${cx + 9}`}
        stroke="#5a574f"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <path d={`M12 ${h - 11}h9M${w - 21} ${h - 11}h9`} stroke={INK} strokeWidth="1.6" opacity=".6" />
    </>
  );
}

function Column({ w, h }: Size) {
  return (
    <Lying w={w} h={h}>
      {(long) => (
        <>
          <rect x="7" y="14" width={long - 9} height="30" rx="5" fill="#000" opacity=".42" />
          <path d={`M12 9H${long - 34}L${long - 38} 20L${long - 31} 28L${long - 36} 40H12Z`} fill="#c9b78f" {...line} />
          <path d={`M${long - 25} 13L${long - 7} 9L${long - 3} 32L${long - 21} 40L${long - 28} 27Z`} fill="#b3a078" {...line} />
          <path d={`M16 16H${long - 38}M16 24H${long - 36}M16 32H${long - 38}`} stroke="#7d6c49" strokeWidth="2.4" />
          <path d={`M14 12H${long - 38}`} stroke="#efe2bf" strokeWidth="2.6" />
          <rect x="4" y="5" width="10" height="39" rx="2" fill="#ddcca4" {...line} />
        </>
      )}
    </Lying>
  );
}

function Cart({ w, h }: Size) {
  return (
    <Lying w={w} h={h}>
      {(long) => (
        <>
          <rect x="8" y="14" width={long - 24} height="33" rx="3" fill="#000" opacity=".42" />
          <path d={`M${long - 34} 16H${long - 3}M${long - 34} 34H${long - 3}`} stroke={INK} strokeWidth="6" strokeLinecap="round" />
          <path d={`M${long - 34} 16H${long - 3}M${long - 34} 34H${long - 3}`} stroke={WOOD.top} strokeWidth="3" strokeLinecap="round" />
          <rect x="18" y="1.5" width="28" height="7" rx="3" fill="#6f4c2a" {...line} />
          <rect x="18" y="41.5" width="28" height="7" rx="3" fill="#6f4c2a" {...line} />
          <rect x="4" y="8" width={long - 32} height="34" rx="2" fill={WOOD.face} {...line} />
          <rect x="9" y="13" width={long - 42} height="24" fill="#5e3e21" stroke={INK} strokeWidth="1.5" />
          <circle cx="20" cy="22" r="8" fill="#d9c08a" {...line} strokeWidth="1.6" />
          <circle cx="36" cy="28" r="8.5" fill="#cdb079" {...line} strokeWidth="1.6" />
          <circle cx="50" cy="21" r="7" fill="#e3cd9b" {...line} strokeWidth="1.6" />
        </>
      )}
    </Lying>
  );
}

/** A market stall: baskets on a counter, under cloth that sags between its poles. */
function Stall({ w, h }: Size) {
  const across = w > h;
  const long = Math.max(w, h);
  const folds = Array.from({ length: Math.floor(long / 25) - 1 }, (_, index) => (index + 1) * 25);
  const deep = h - 24;
  return (
    <>
      <rect x="6" y="8" width={w - 6} height={h - 5} fill="#000" opacity=".42" />
      <rect x="4" y={h - 22} width={w - 8} height="19" fill="#7c5430" {...line} />
      {Array.from({ length: Math.floor((w - 8) / 22) }, (_, index) => (
        <g key={index} transform={`translate(${15 + index * 22} ${h - 13})`}>
          <ellipse rx="8" ry="6" fill="#b98a4e" stroke={INK} strokeWidth="1.3" />
          <ellipse rx="5" ry="3.4" fill={['#8a5a2c', '#a8763a', '#d9c08a'][index % 3]} />
        </g>
      ))}
      <rect x="1.5" y="2" width={w - 3} height={deep} fill="#a5834f" {...line} />
      {folds.map((at) => (
        <path key={at} d={across ? `M${at} 3V${deep + 1}` : `M3 ${at}H${w - 3}`} opacity={at < (across ? w : deep) ? 0.35 : 0} fill="none" stroke={INK} strokeWidth="1.6" />
      ))}
      <path d={across ? `M3 ${2 + deep * 0.4}H${w - 3}` : `M${w * 0.4} 3V${deep + 1}`} stroke="#fff" strokeWidth="5" opacity=".14" />
      {[[5, 6], [w - 5, 6], [5, deep - 2], [w - 5, deep - 2]].map(([x, y]) => (
        <circle key={`${x},${y}`} cx={x} cy={y} r="3.2" fill="#5d3d20" stroke={INK} strokeWidth="1.2" />
      ))}
    </>
  );
}

function Boat({ w, h }: Size) {
  return (
    <Lying w={w} h={h}>
      {(long) => (
        <>
          <path d={`M10 12H${long - 40}Q${long - 12} 14 ${long} 31Q${long - 12} 47 ${long - 40} 49H10Z`} fill="#000" opacity=".42" />
          <path d={`M5 6H${long - 42}Q${long - 14} 8 ${long - 3} 25Q${long - 14} 42 ${long - 42} 44H5Z`} fill={WOOD.top} {...line} />
          <path d={`M11 12H${long - 44}Q${long - 22} 13 ${long - 13} 25Q${long - 22} 37 ${long - 44} 38H11Z`} fill="#6b4526" stroke={INK} strokeWidth="1.6" />
          <path d={`M13 20H${long - 22}M13 30H${long - 22}`} stroke={INK} strokeWidth="1.3" opacity=".5" />
          {[0.22, 0.52].map((part) => <rect key={part} x={long * part} y="8" width="9" height="34" fill={WOOD.top} {...line} strokeWidth="1.6" />)}
          <path d={`M${long * 0.36} 47L${long * 0.62} 5`} stroke={INK} strokeWidth="6" strokeLinecap="round" />
          <path d={`M${long * 0.36} 47L${long * 0.62} 5`} stroke="#e4c794" strokeWidth="3" strokeLinecap="round" />
        </>
      )}
    </Lying>
  );
}

/* -------------------------------------------------- tall things: no sight past them */

const shaft = (light: string, mid: string, dark: string, fluted: boolean) => (
  <>
    <Shade cx={27} cy={42} rx={22} ry={8} />
    <rect x="4.5" y="36" width="41" height="11" rx="2" fill={mid} {...line} />
    <path d="M10 14V39Q25 46 40 39V14Z" fill={mid} {...line} />
    <path d="M11 15V38.5L18 41V15Z" fill={light} />
    <path d="M32 15V41L39 38.5V15Z" fill={dark} />
    {fluted && <path d="M18 18V41M25 19V42.5M32 18V41" stroke={INK} strokeWidth="1.5" opacity=".55" />}
    <rect x="4.5" y="13" width="41" height="6" rx="2" fill={mid} {...line} />
    <ellipse cx="25" cy="11.5" rx="19" ry="9" fill={light} {...line} />
    <ellipse cx="25" cy="11.5" rx="12.5" ry="5.5" fill="none" stroke={INK} strokeWidth="1.3" opacity=".5" />
  </>
);
const Pillar = () => shaft('#d8d3c5', '#a39e91', '#6d695f', true);
const Ruin = () => (
  <>
    {shaft('#b6d2c4', '#7ea091', '#4c6d62', true)}
    <path d="M8 14q7 4 12 1q0 11-5 14q-4-7-7-15ZM33 38q5-3 8 0l1 6q-6 2-9-6Z" fill="#3f9b68" />
  </>
);
const Basalt = () => (
  <>
    <Shade cx={26} cy={42} rx={21} ry={8} />
    {[[4, 14, 32], [30, 10, 34], [16, 3, 43]].map(([x, y, long]) => (
      <g key={x}>
        <path d={`M${x} ${y! + 5}V${y! + long! - 5}L${x! + 5} ${y! + long!}H${x! + 12}L${x! + 17} ${y! + long! - 5}V${y! + 5}Z`} fill="#3d3634" {...line} />
        <path d={`M${x} ${y! + 5}L${x! + 5} ${y}H${x! + 12}L${x! + 17} ${y! + 5}L${x! + 12} ${y! + 10}H${x! + 5}Z`} fill="#847671" {...line} strokeWidth="1.6" />
        <path d={`M${x! + 5} ${y! + 11}V${y! + long! - 2}M${x! + 12} ${y! + 11}V${y! + long! - 2}`} stroke="#ff7b2e" strokeWidth="1.5" opacity=".75" />
      </g>
    ))}
  </>
);
const Ice = () => (
  <>
    <Shade cx={26} cy={42} rx={20} ry={8} />
    <path d="M5 43L9 24L15 18L20 44ZM30 44L35 20L40 14L46 42ZM14 46L17 11L25 2L34 11L37 46Z" fill="#7fbfe0" {...line} />
    <path d="M17 11L25 2L25 45L15 45ZM9 24L15 18L15 43L6 42ZM35 20L40 14L39 43L31 43Z" fill="#d9f2fd" />
    <path d="M30 14L31 32M21 12L20 26" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
  </>
);
const Menhir = () => (
  <>
    <Shade cx={27} cy={43} rx={18} ry={6} />
    <path d="M10 45L11 17Q14 4 24 2Q36 3 39 17L41 45Q26 50 10 45Z" fill="#8b887e" {...line} />
    <path d="M12 44L13 18Q15 7 22 4.5L21 47Q15 46 12 44Z" fill="#bab6a9" />
    <path d="M28 14V34M28 14L35 20L28 25M22 38H34" fill="none" stroke="#2f5f78" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" />
    <path d="M28 14V34M28 14L35 20L28 25M22 38H34" fill="none" stroke="#8fdcf5" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
    <path d="M10 45q4-7 8-2q5-5 8 1q6-6 9 0q4-3 6 1q-16 6-31 0Z" fill="#5f7c34" />
  </>
);
const Obelisk = () => (
  <>
    <Shade cx={27} cy={43} rx={19} ry={6} />
    <rect x="6" y="38" width="38" height="9" rx="1.5" fill="#b08d55" {...line} />
    <path d="M12 39L17 11L25 2L33 11L38 39Z" fill="#a5814a" {...line} />
    <path d="M12.5 38.5L17 11L25 2V38.5Z" fill="#e2c78f" />
    <path d="M17 11L25 13L33 11" fill="none" stroke={INK} strokeWidth="1.5" />
    <path d="M19 20h5M18 26h4M18 32h6M28 19h4M28 26h6M28 32h5" stroke="#5e4420" strokeWidth="2.2" strokeLinecap="round" />
  </>
);
const Post = () => (
  <>
    <Shade cx={27} cy={42} rx={19} ry={7} />
    <path d="M4 47L13 34H37L46 47Z" fill="#6a4525" {...line} />
    <Block x={10} y={3} w={30} h={42} front={24} top="#d6a86b" face="#8b5e33" />
    <path d="M17 22V44M25 22V44M33 22V44" stroke={INK} strokeWidth="1.5" opacity=".55" />
    <path d="M15 8L35 17M35 8L15 17" stroke={WOOD.dark} strokeWidth="2" />
    <path d="M10 33H40" stroke={INK} strokeWidth="7" />
    <path d="M10 33H40" stroke="#b9b5ab" strokeWidth="3.6" />
  </>
);
const Mast = () => (
  <>
    <Shade cx={27} cy={42} rx={20} ry={7} />
    <path d="M12 12V41Q25 49 38 41V12Z" fill="#9a6535" {...line} />
    <path d="M13 13V40L20 43V14Z" fill="#c78d50" />
    {[24, 30, 36].map((y) => (
      <g key={y}>
        <path d={`M11 ${y}Q25 ${y + 8} 39 ${y}`} fill="none" stroke={INK} strokeWidth="6.5" strokeLinecap="round" />
        <path d={`M11 ${y}Q25 ${y + 8} 39 ${y}`} fill="none" stroke="#e6d3a4" strokeWidth="3.8" strokeLinecap="round" />
      </g>
    ))}
    <ellipse cx="25" cy="11" rx="13.5" ry="7.5" fill="#e0b87e" {...line} />
    <ellipse cx="25" cy="11" rx="7" ry="3.8" fill="none" stroke="#94683a" strokeWidth="1.8" />
  </>
);

const DRAWN: Readonly<Record<ThingKind, (size: Size) => ReactElement>> = {
  oak: Oak, pine: Pine, willow: Willow, palm: Palm, 'burnt-tree': BurntTree, kelp: Kelp,
  log: Log, stump: Stump, boulder: Boulder, rocks: Rocks, crystal: Crystal, coral: Coral,
  barrel: Barrel, crate: Crate, crates: Crates, chest: Chest, amphora: Amphora, table: Table, sarcophagus: Sarcophagus, column: Column, cart: Cart, stall: Stall, boat: Boat,
  pillar: Pillar, ruin: Ruin, basalt: Basalt, ice: Ice, menhir: Menhir, obelisk: Obelisk, post: Post, mast: Mast,
};
/** Trees reach over the edge of their square. */
const LARGER: Partial<Record<ThingKind, number>> = { oak: 1.22, pine: 1.25, willow: 1.22, palm: 1.2, 'burnt-tree': 1.1, kelp: 1.1 };

export function ThingShape({ thing, theme }: { thing: Thing; theme: string }) {
  const { kind, x, y, w, h } = thing;
  const Drawing = DRAWN[kind];
  const larger = LARGER[kind] ?? 1;
  return (
    <g transform={`translate(${x * 50} ${y * 50})${larger === 1 ? '' : ` translate(25 46) scale(${larger}) translate(-25 -46)`}`}>
      <Drawing w={w * 50} h={h * 50} theme={theme} dice={(salt) => noise(x, y, salt)} />
    </g>
  );
}
