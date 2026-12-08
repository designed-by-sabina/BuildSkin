// What the finished facade looks like on Apply & results: the exterior finish from Sabina's
// dataset (data/Dataset), in its real colors and textures, drawn at its real repeat size so it
// scales with the massing. The look (dataset finish tile, or a façade variant from the atlas) is
// chosen in dataset.js and is the same one the exploded axon shows on its exterior layer.
// Display only, never used in any calculation.
import { lookFor, loadTile } from './dataset.js';

export { lookFor };
const MM_PER_FT = 304.8;

// Swatch canvas for an assembly (chips, legends): about 4 ft of facade, real module proportions.
// Drawn in the finish color first, then the texture when its tile has loaded.
export function finishSwatch(a, size = 60) {
  const c = document.createElement('canvas');
  c.width = c.height = size * 2;
  c.style.width = c.style.height = size + 'px';
  const ctx = c.getContext('2d');
  const look = lookFor(a);
  ctx.fillStyle = look?.color ?? '#d9d9d6';
  ctx.fillRect(0, 0, c.width, c.height);
  loadTile(look).then(tile => {
    if (!tile) return;
    const pxPerMm = c.width / (4 * MM_PER_FT);
    const pat = ctx.createPattern(tile, 'repeat');
    pat.setTransform(new DOMMatrix().scale((look.w_mm * pxPerMm) / tile.width, (look.h_mm * pxPerMm) / tile.height));
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, c.width, c.height);
  });
  return c;
}

// Repeat size in feet (the massing's units) for a look
export const repeatFt = look => (look ? { w: look.w_mm / MM_PER_FT, h: look.h_mm / MM_PER_FT } : { w: 4, h: 8 });
