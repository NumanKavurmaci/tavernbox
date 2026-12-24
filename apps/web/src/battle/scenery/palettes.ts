/** The colours of a floor and of what belongs to it. */
export interface Palette {
  ground: string;
  slow: string;
  slowEdge: string;
  water: string;
  /** Near the bank, where it is shallow. */
  shallow: string;
  waterEdge: string;
  ripple: string;
  high: readonly [string, string];
  rim: string;
  /** The wall of rock, brick or boards under a terrace. */
  cliff: string;
  /** The top of a wall, its front, and the joints in both. */
  wall: readonly [string, string, string];
}

const STONE = { high: ['#77736a', '#98938a'], rim: '#e0dac9', cliff: '#4d483f', wall: ['#45413c', '#837c70', '#24201c'] } as const;
const WATER = { water: '#1f4f66', shallow: '#3f8398', waterEdge: '#cfe3dc', ripple: '#c4e8ee' } as const;

export const PALETTES: Readonly<Record<string, Palette>> = {
  grass: { ...STONE, ...WATER, ground: '#4d5c33', slow: '#54402a', slowEdge: '#2f2317' },
  swamp: { ...STONE, ...WATER, ground: '#414c32', slow: '#3f3a25', slowEdge: '#241d13', water: '#274238', shallow: '#4a6a4f', waterEdge: '#a3b07a' },
  sand: { ...STONE, ...WATER, ground: '#94825a', slow: '#a8925f', slowEdge: '#6a5b3e', waterEdge: '#f1e6c4', high: ['#a08f68', '#b9a77d'], cliff: '#6d5c3b', wall: ['#7c6a47', '#bba272', '#443720'] },
  snow: { ...STONE, ...WATER, ground: '#97a3ad', slow: '#c6d2db', slowEdge: '#edf3f7', water: '#22465f', shallow: '#5b93ad', waterEdge: '#f7fbfd', high: ['#aeb9c2', '#c2ccd3'], rim: '#ffffff', cliff: '#4f5d69', wall: ['#5a6772', '#93a3b0', '#2c353d'] },
  stone: { ...STONE, ...WATER, ground: '#504c48', slow: '#443f3a', slowEdge: '#282522' },
  wood: { ...STONE, ...WATER, ground: '#664c31', slow: '#4b3724', slowEdge: '#2e2115', high: ['#836443', '#997850'], rim: '#e6c794', cliff: '#4a321c', wall: ['#4a3420', '#8a633a', '#20150b'] },
  city: { ...STONE, ...WATER, ground: '#5e5a53', slow: '#4a4540', slowEdge: '#322b23' },
  lava: { ...STONE, ground: '#3f3533', slow: '#2c2220', slowEdge: '#150e0c', water: '#d9521a', shallow: '#ffb23c', waterEdge: '#ffd98a', ripple: '#fff0b0', high: ['#5a4f4b', '#6c5f5a'], cliff: '#241c1a', wall: ['#332b29', '#5e504b', '#120d0c'] },
  deep: { ...STONE, ...WATER, ground: '#2f5f63', slow: '#244f4d', slowEdge: '#17322f', water: '#0c2230', shallow: '#1d4757', waterEdge: '#7fb9b3', high: ['#4f7371', '#648682'], rim: '#bfe0d3', cliff: '#1f3f40' },
  sea: { ...STONE, ...WATER, ground: '#664c31', slow: '#3a7684', slowEdge: '#285562', wall: ['#4a3420', '#8a633a', '#20150b'], cliff: '#4a321c' },
};
