// Draws the app icon (a small calendar page) and writes:
//   src/assets/icon.png  (256x256, window + tray + notifications)
//   src/assets/icon.ico  (16/32/48/256, Start Menu shortcut)
// Run: node tools/make-icon.js

const fs = require('fs');
const path = require('path');

const BLUE = [0x5b, 0x9d, 0xff];
const BAND = [0x3d, 0x6f, 0xd6];
const WHITE = [0xff, 0xff, 0xff];
const ORANGE = [0xff, 0x9f, 0x43];

// Shapes in a 256x256 design space: [x0, y0, x1, y1, radius, colour, alpha, clipToPage]
const PAGE = [16, 28, 240, 240, 40];
const SHAPES = [
  [...PAGE, BLUE, 1, false],
  [16, 28, 240, 92, 0, BAND, 1, true],          // header band (clipped to the page's rounded corners)
  [70, 8, 94, 60, 12, WHITE, 1, false],         // binder rings
  [162, 8, 186, 60, 12, WHITE, 1, false],
  [48, 116, 92, 160, 9, WHITE, 0.92, false],    // day squares
  [106, 116, 150, 160, 9, WHITE, 0.92, false],
  [164, 116, 208, 160, 9, ORANGE, 1, false],    // one highlighted day
  [48, 174, 92, 218, 9, WHITE, 0.92, false],
  [106, 174, 150, 218, 9, WHITE, 0.92, false],
  [164, 174, 208, 218, 9, WHITE, 0.92, false],
];

function inRoundRect(x, y, [x0, y0, x1, y1, r]) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r);
  const cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

function render(size) {
  const SS = 4; // supersampling for smooth edges
  const scale = 256 / size;
  const out = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const x = (px + (sx + 0.5) / SS) * scale;
          const y = (py + (sy + 0.5) / SS) * scale;
          let cr = 0, cg = 0, cb = 0, ca = 0; // composite this sample (premultiplied)
          for (const [x0, y0, x1, y1, rad, col, alpha, clip] of SHAPES) {
            if (!inRoundRect(x, y, [x0, y0, x1, y1, rad])) continue;
            if (clip && !inRoundRect(x, y, PAGE)) continue;
            cr = col[0] * alpha + cr * (1 - alpha);
            cg = col[1] * alpha + cg * (1 - alpha);
            cb = col[2] * alpha + cb * (1 - alpha);
            ca = alpha + ca * (1 - alpha);
          }
          r += cr; g += cg; b += cb; a += ca;
        }
      }
      const n = SS * SS;
      const i = (py * size + px) * 4;
      const alpha = a / n;
      out[i] = alpha ? Math.round(r / n / alpha) : 0;
      out[i + 1] = alpha ? Math.round(g / n / alpha) : 0;
      out[i + 2] = alpha ? Math.round(b / n / alpha) : 0;
      out[i + 3] = Math.round(alpha * 255);
    }
  }
  return out;
}

const { encodePng } = require('./png');
const png = (size, rgba) => encodePng(size, size, rgba);

// ---- ICO with embedded PNGs ----
function ico(images) {
  const header = Buffer.alloc(6); header.writeUInt16LE(1, 2); header.writeUInt16LE(images.length, 4);
  const dir = Buffer.alloc(16 * images.length);
  let offset = 6 + dir.length;
  images.forEach(({ size, data }, i) => {
    const e = i * 16;
    dir[e] = size >= 256 ? 0 : size; dir[e + 1] = size >= 256 ? 0 : size;
    dir.writeUInt16LE(1, e + 4); dir.writeUInt16LE(32, e + 6);
    dir.writeUInt32LE(data.length, e + 8); dir.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([header, dir, ...images.map((im) => im.data)]);
}

const outDir = path.join(__dirname, '..', 'src', 'assets');
fs.mkdirSync(outDir, { recursive: true });
const images = [16, 32, 48, 256].map((size) => ({ size, data: png(size, render(size)) }));
fs.writeFileSync(path.join(outDir, 'icon.png'), images[3].data);
fs.writeFileSync(path.join(outDir, 'icon.ico'), ico(images));
console.log('wrote', path.join(outDir, 'icon.png'), 'and icon.ico');
