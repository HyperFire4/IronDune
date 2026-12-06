/** Colour helpers for the tank art: lighter and darker shades of one paint colour. */
function parse(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const toHex = (rgb: number[]) => `#${rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;

/** amt > 0 mixes toward white, amt < 0 toward black. */
export function shade(hex: string, amt: number): string {
  const c = parse(hex);
  return toHex(c.map((v) => (amt >= 0 ? v + (255 - v) * amt : v * (1 + amt))));
}

export interface Paint {
  base: string;
  hi: string;
  lo: string;
  deep: string;
  line: string;
}

export function paintFrom(color: string): Paint {
  return { base: color, hi: shade(color, 0.28), lo: shade(color, -0.32), deep: shade(color, -0.55), line: shade(color, -0.65) };
}
