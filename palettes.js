/**
 * Color palettes — each palette has primary colors, a background, and gradient stops.
 */
export const PALETTES = {
  vapor: {
    name: 'Vaporwave',
    colors: ['#ff71ce', '#01cdfe', '#05ffa1', '#b967ff', '#fffb96'],
    bg: '#0a0a1a',
    gradient: ['#ff71ce', '#01cdfe', '#05ffa1'],
  },
  sunset: {
    name: 'Sunset',
    colors: ['#ff6b35', '#f7c59f', '#1a535c', '#ff006e', '#ffd166'],
    bg: '#0d1117',
    gradient: ['#ff6b35', '#f7c59f', '#1a535c'],
  },
  neon: {
    name: 'Neon',
    colors: ['#39ff14', '#ff073a', '#00fff7', '#ff0', '#ff00ff'],
    bg: '#050505',
    gradient: ['#39ff14', '#ff073a', '#00fff7'],
  },
  mono: {
    name: 'Monochrome',
    colors: ['#ffffff', '#cccccc', '#888888', '#444444', '#e0e0e0'],
    bg: '#0a0a0a',
    gradient: ['#ffffff', '#888888', '#444444'],
  },
  acid: {
    name: 'Acid',
    colors: ['#c6f221', '#ff006e', '#8338ec', '#3a86ff', '#ffbe0b'],
    bg: '#0a0510',
    gradient: ['#c6f221', '#ff006e', '#8338ec'],
  },
  ocean: {
    name: 'Ocean',
    colors: ['#0077b6', '#00b4d8', '#90e0ef', '#caf0f8', '#023e8a'],
    bg: '#001219',
    gradient: ['#0077b6', '#00b4d8', '#90e0ef'],
  },
};

/**
 * Get a color from the palette by index (wraps around).
 */
export function getColor(palette, index, alpha = 1) {
  const colors = PALETTES[palette]?.colors || PALETTES.vapor.colors;
  const hex = colors[index % colors.length];
  if (alpha >= 1) return hex;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

/**
 * Interpolate between palette colors based on a 0-1 value.
 */
export function lerpPaletteColor(palette, t, alpha = 1) {
  const colors = PALETTES[palette]?.colors || PALETTES.vapor.colors;
  const idx = t * (colors.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.min(lo + 1, colors.length - 1);
  const frac = idx - lo;

  const parse = hex => [parseInt(hex.slice(1,3),16), parseInt(hex.slice(3,5),16), parseInt(hex.slice(5,7),16)];
  const a = parse(colors[lo]);
  const b = parse(colors[hi]);
  const r = Math.round(a[0] + (b[0] - a[0]) * frac);
  const g = Math.round(a[1] + (b[1] - a[1]) * frac);
  const bl = Math.round(a[2] + (b[2] - a[2]) * frac);
  return alpha >= 1 ? `rgb(${r},${g},${bl})` : `rgba(${r},${g},${bl},${alpha})`;
}

export function hexToRgba(hex, alpha = 1) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}
