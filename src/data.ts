export const SHEET_URL =
  'https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261116_132032_30242d8c-5062-4d60-8a3d-238f0a2ff788.png&w=2200&q=85';

export const INTRO_VIDEO_URL =
  'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261116_131908_b6239896-c077-450c-ad91-575153973fcf.mp4';

export const SW = 2688;
export const SH = 1520;

export interface FlavourSpec {
  id: number;
  name: string;
  lines: [string, string];
  box: [number, number, number, number];
  color: string;
  bit: number;
  ingredients: string;
}

export const FLAVOURS: FlavourSpec[] = [
  {
    id: 0,
    name: 'Peanut Cocoa',
    lines: ['PEANUT', 'COCOA'],
    box: [98, 145, 403, 849],
    color: '#b79474',
    bit: 1,
    ingredients: 'Peanuts, oats, dates, cocoa, pea protein, sea salt.',
  },
  {
    id: 1,
    name: 'Berry Oat',
    lines: ['BERRY', 'OAT'],
    box: [620, 145, 402, 849],
    color: '#ab9ac4',
    bit: 0,
    ingredients: 'Oats, blueberries, raspberries, dates, pea protein, almonds.',
  },
  {
    id: 2,
    name: 'Salted Caramel',
    lines: ['SALTED', 'CARAMEL'],
    box: [1137, 145, 402, 849],
    color: '#d1ad6c',
    bit: 2,
    ingredients: 'Dates, cashews, oats, pea protein, sea salt, vanilla.',
  },
  {
    id: 3,
    name: 'Mint Chip',
    lines: ['MINT', 'CHIP'],
    box: [1661, 145, 402, 849],
    color: '#94bdb4',
    bit: 3,
    ingredients: 'Oats, dark chocolate, almonds, pea protein, peppermint oil.',
  },
  {
    id: 4,
    name: 'Strawberry',
    lines: ['STRAW', 'BERRY'],
    box: [2184, 145, 403, 849],
    color: '#d396a7',
    bit: 4,
    ingredients: 'Oats, strawberries, dates, cashews, pea protein, lemon.',
  },
];

export const BITS: [number, number, number, number][] = [
  [650, 1090, 340, 305], // 0: blueberries and raspberry
  [110, 1125, 280, 255], // 1: chocolate chunks and peanuts
  [1175, 1110, 320, 285], // 2: salted caramel cube
  [1680, 1085, 380, 305], // 3: mint leaves and dark chocolate
  [2280, 1095, 250, 295], // 4: half strawberry
];

export interface FloatingBitSpec {
  xFrac: number;
  yFrac: number;
  sizeU: number;
  rotDeg: number;
  bit: number;
  hideOnPhone: boolean;
}

export const HERO_BITS: FloatingBitSpec[] = [
  { xFrac: 0.12, yFrac: 0.2, sizeU: 120, rotDeg: -18, bit: 0, hideOnPhone: false },
  { xFrac: 0.86, yFrac: 0.18, sizeU: 96, rotDeg: 22, bit: 2, hideOnPhone: true },
  { xFrac: 0.07, yFrac: 0.74, sizeU: 84, rotDeg: 12, bit: 3, hideOnPhone: false },
  { xFrac: 0.655, yFrac: 0.15, sizeU: 78, rotDeg: -10, bit: 4, hideOnPhone: true },
  { xFrac: 0.205, yFrac: 0.885, sizeU: 70, rotDeg: 30, bit: 1, hideOnPhone: true },
];

export interface InsideStepSpec {
  num: string;
  headLines?: [string, string];
  capLines: [string, string];
  ry: number;
}

export const INSIDE_STEPS: InsideStepSpec[] = [
  {
    num: '01',
    headLines: ['REAL FOOD,', 'FIRST'],
    capLines: ['Oats, nuts, fruit.', "Nothing you can't say."],
    ry: 0,
  },
  {
    num: '02',
    headLines: ['PRESSED,', 'NOT BAKED'],
    capLines: ['Real ingredients.', 'Clean energy.'],
    ry: 180,
  },
  {
    num: '03',
    headLines: ['WRAPPED', 'SAME DAY'],
    capLines: ['Cold-pressed at dawn.', 'Sealed by noon.'],
    ry: 360,
  },
  {
    num: '04',
    capLines: ['12g plant protein.', 'No crash.'],
    ry: 720,
  },
];

export function spriteCss(box: [number, number, number, number], pad = 0) {
  const [x, y, w, h] = box;
  const px = x - pad;
  const py = y - pad;
  const pw = w + 2 * pad;
  const ph = h + 2 * pad;
  return {
    backgroundSize: `${(SW / pw) * 100}% ${(SH / ph) * 100}%`,
    backgroundPosition: `${(px / (SW - pw)) * 100}% ${(py / (SH - ph)) * 100}%`,
  };
}

export function clamp(v: number, min = 0, max = 1): number {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function easeInOutSine(t: number): number {
  return -(Math.cos(Math.PI * clamp(t)) - 1) / 2;
}

/**
 * Solve cubic-bezier(x1, y1, x2, y2) for a given progress x in [0, 1].
 */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const ax = 3 * x1 - 3 * x2 + 1;
  const bx = 3 * x2 - 6 * x1;
  const cx = 3 * x1;
  const ay = 3 * y1 - 3 * y2 + 1;
  const by = 3 * y2 - 6 * y1;
  const cy = 3 * y1;

  let t = x;
  for (let i = 0; i < 6; i++) {
    const xt = ((ax * t + bx) * t + cx) * t - x;
    if (Math.abs(xt) < 1e-5) break;
    const dxt = (3 * ax * t + 2 * bx) * t + cx;
    if (Math.abs(dxt) < 1e-6) break;
    t -= xt / dxt;
    t = clamp(t, 0, 1);
  }
  return ((ay * t + by) * t + cy) * t;
}

export function seededRand(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s * 1664525 + 1013904223) | 0;
    return ((s >>> 0) / 4294967296);
  };
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function mixHex(hexA: string, hexB: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  const r = Math.round(lerp(r1, r2, t));
  const g = Math.round(lerp(g1, g2, t));
  const b = Math.round(lerp(b1, b2, t));
  return `rgb(${r},${g},${b})`;
}

export function hexWithAlpha(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}
