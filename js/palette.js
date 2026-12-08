// The two BuildSkin colors (blueprint style): the blue of the cover artwork (Cover.ai, RGB 4 58 122)
// and white. Tints of the blue are used where a drawing needs a lighter line or fill.
export const BLUE = '#043a7a';
export const WHITE = '#ffffff';
export const BLUE_HEX = 0x043a7a;
// Drawings in windows (3D viewers, hatches): blue linework on white paper.
export const PAPER_HEX = 0xffffff;
export const INK_HEX = BLUE_HEX;
export const PAPER = '#ffffff';
export const INK_CSS = BLUE;
const RGB = [4, 58, 122];

// Blue mixed toward white: t = 1 is full blue, 0 is white. Returns a number for three.js.
export function tint(t) {
  const c = RGB.map(v => Math.round(255 + (v - 255) * t));
  return (c[0] << 16) | (c[1] << 8) | c[2];
}
export const tintCSS = t => '#' + tint(t).toString(16).padStart(6, '0');

// Recolor a canvas in place as a blueprint duotone: dark -> blue, light -> white, with the
// tones stretched so the drawing keeps its contrast. Used for finish textures and patterns.
export function duotone(canvas) {
  const ctx = canvas.getContext('2d');
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  let lo = 1, hi = 0;
  const L = new Float32Array(d.length / 4);
  for (let i = 0, j = 0; i < d.length; i += 4, j++) {
    const l = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
    L[j] = l;
    if (l < lo) lo = l;
    if (l > hi) hi = l;
  }
  const span = hi - lo > 0.05 ? hi - lo : 1;
  for (let i = 0, j = 0; i < d.length; i += 4, j++) {
    const t0 = Math.min(1, Math.max(0, (L[j] - lo) / span)); // 0 dark .. 1 light
    const t = 0.28 + 0.72 * Math.pow(t0, 0.85); // darkest tone stays a little lighter than full blue, so linework reads
    for (let k = 0; k < 3; k++) d[i + k] = Math.round(RGB[k] + (255 - RGB[k]) * t);
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}
