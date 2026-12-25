/** How each river looks. Plain colours only, so menus and the flat fallback can share them with the 3D world. */
export type Weather = 'leaves' | 'fizz' | 'snow' | 'motes' | 'petals' | 'glow' | 'embers'
export type Scene = 'picnic' | 'harvest' | 'lagoon' | 'frost' | 'cocoa' | 'blossom' | 'midnight' | 'volcano'
export interface RiverLook {
  place: string
  sky: string; fog: [near: number, far: number]
  /** Sun colour and strength, then the colour that bounces up from below and how bright the shade is. */
  light: string; sun: number; ground: string; shade: number
  /** The soup, the darker folds in it, and the swirls and froth on top. */
  soup: string; fold: [number, number, number]; swirl: string; glow?: number
  crust: string; cream: string; sponge: string; jam: string; base: string
  floor: ['check' | 'dots' | 'stripe' | 'zig', string, string]
  jelly: [string, string, string]
  weather?: Weather; flake?: string
}

export const RIVER_LOOKS: Record<Scene, RiverLook> = {
  picnic: {
    place: 'A cake at a picnic', sky: '#a9dcee', fog: [48, 125], light: '#fff2d8', sun: 1, ground: '#f3b98a', shade: 1,
    soup: '#ff9d42', fold: [0.93, 0.78, 0.7], swirl: '#fff0d6',
    crust: '#e9ae62', cream: '#fff3e0', sponge: '#f3c98b', jam: '#e4587a', base: '#f7b3c8',
    floor: ['check', '#fff6ea', '#5eb0be'], jelly: ['#ff5f7e', '#8bd450', '#a77bf0'],
  },
  harvest: {
    place: 'The pumpkin patch at dusk', sky: '#8a5a9c', fog: [42, 115], light: '#ffb98a', sun: 0.95, ground: '#7a4a78', shade: 0.85,
    soup: '#f39a16', fold: [0.8, 0.62, 0.5], swirl: '#fff0b0',
    crust: '#8a5238', cream: '#ff9d3c', sponge: '#6b4030', jam: '#3f2748', base: '#583a55',
    floor: ['check', '#5a3a66', '#7d4a62'], jelly: ['#9be052', '#c07bf2', '#ffb02e'], weather: 'leaves', flake: '#ffa544',
  },
  lagoon: {
    place: 'A soda bar by the sea', sky: '#7fe0f2', fog: [52, 135], light: '#fffbe6', sun: 1.1, ground: '#ffe2a6', shade: 1.05,
    soup: '#16b9c4', fold: [0.6, 0.8, 0.9], swirl: '#f2ffff',
    crust: '#f7dc9c', cream: '#ffffff', sponge: '#f2c987', jam: '#ff7f6b', base: '#ffb48a',
    floor: ['stripe', '#46c4e0', '#8fe6ee'], jelly: ['#ffcf33', '#ff7a4a', '#ff6fa8'], weather: 'fizz', flake: '#ffffff',
  },
  frost: {
    place: 'An ice-cream winter', sky: '#cfe6fb', fog: [40, 112], light: '#f4f8ff', sun: 0.95, ground: '#b5d2f4', shade: 1,
    soup: '#8fd3f0', fold: [0.62, 0.78, 0.95], swirl: '#ffffff',
    crust: '#ffffff', cream: '#f4a9c6', sponge: '#bfe0f5', jam: '#7fb8ea', base: '#dcecff',
    floor: ['dots', '#b9d8f3', '#ffffff'], jelly: ['#ff6fae', '#5b9cf5', '#7ee0b8'], weather: 'snow', flake: '#ffffff',
  },
  cocoa: {
    place: 'Cookie canyon', sky: '#f6c58c', fog: [46, 120], light: '#ffe0ae', sun: 1.05, ground: '#c98550', shade: 0.95,
    soup: '#6b3a22', fold: [0.55, 0.45, 0.42], swirl: '#e9b98a',
    crust: '#d79a55', cream: '#fff1dc', sponge: '#c07a40', jam: '#4b2a1c', base: '#b56a38',
    floor: ['zig', '#e2a262', '#d08a4c'], jelly: ['#ff6b5a', '#ffc23d', '#46c7a2'], weather: 'motes', flake: '#fff0cf',
  },
  blossom: {
    place: 'A tea garden in spring', sky: '#ffd9e4', fog: [44, 118], light: '#fff3ea', sun: 1, ground: '#cfe3a8', shade: 1,
    soup: '#8fbf4a', fold: [0.72, 0.82, 0.55], swirl: '#f4ffd6',
    crust: '#c49a62', cream: '#fff6f0', sponge: '#9cc77a', jam: '#f08fb0', base: '#7fae68',
    floor: ['stripe', '#dbe8b4', '#c9dc9c'], jelly: ['#ff8fb8', '#ffffff', '#f2c14a'], weather: 'petals', flake: '#ffb3cb',
  },
  midnight: {
    place: 'The glowing forest at midnight', sky: '#1d1b4a', fog: [36, 105], light: '#b9c4ff', sun: 0.62, ground: '#5b3a94', shade: 0.7,
    soup: '#5a3fe0', fold: [0.5, 0.4, 0.8], swirl: '#7ff5ff', glow: 0.34,
    crust: '#8d7be0', cream: '#6ff0d8', sponge: '#4a3a92', jam: '#e85fd0', base: '#362a72',
    floor: ['dots', '#17153c', '#5a55b8'], jelly: ['#ff5fd2', '#5ffff0', '#ffe45f'], weather: 'glow', flake: '#b8ffe9',
  },
  volcano: {
    place: 'The salsa volcano', sky: '#6a2430', fog: [38, 108], light: '#ffb184', sun: 0.95, ground: '#b03a22', shade: 0.8,
    soup: '#e02d16', fold: [0.6, 0.25, 0.2], swirl: '#ffc23d', glow: 0.26,
    crust: '#5b4246', cream: '#ff8a2c', sponge: '#4a3238', jam: '#ff5a1f', base: '#3b262e',
    floor: ['zig', '#51202a', '#7d2c2a'], jelly: ['#7ddb4a', '#ffd23d', '#4ac7e8'], weather: 'embers', flake: '#ffab3d',
  },
}
