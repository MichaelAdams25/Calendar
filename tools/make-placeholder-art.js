// Generates a few abstract landscape pictures as placeholder background art:
//   artwork/placeholder-1-dusk-mountains.png ... placeholder-5-dunes.png
// Run: node tools/make-placeholder-art.js
// Delete them whenever you add your own artwork.

const fs = require('fs');
const path = require('path');
const { encodePng } = require('./png');

const W = 1600;
const H = 900;

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (e0, e1, x) => { const t = clamp01((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };

// Ridge height from a few layered sine waves (deterministic "noise").
function ridge(x, { base, amps, seed }) {
  let h = 0;
  amps.forEach((a, i) => {
    const f = (i + 1) * 1.7 + (seed % 4) * 0.23; // gentle, seed only nudges the shape
    h += a * Math.sin((x / W) * Math.PI * 2 * f + seed * (i + 1) * 1.3) * (1 / (i + 1));
  });
  return base + h;
}

const SCENES = [
  {
    file: 'placeholder-1-dusk-mountains.png',
    sky: ['#1d2b4f', '#f3a96b'], orb: { x: 0.68, y: 0.52, r: 70, color: '#ffd9a0', glow: 260 },
    layers: [
      { color: '#6a5a86', base: 560, amps: [60, 40, 25, 12], seed: 1 },
      { color: '#4a4170', base: 640, amps: [70, 30, 18, 10], seed: 2 },
      { color: '#2e2a52', base: 720, amps: [50, 35, 20, 8], seed: 3 },
      { color: '#1a1836', base: 810, amps: [40, 25, 12, 6], seed: 4 },
    ],
  },
  {
    file: 'placeholder-2-night-sea.png',
    sky: ['#070b1e', '#24365e'], orb: { x: 0.25, y: 0.26, r: 46, color: '#f2f0e6', glow: 200 }, stars: true,
    layers: [
      { color: '#22355c', base: 600, amps: [8, 6, 4, 3], seed: 5 },
      { color: '#1b2c4e', base: 660, amps: [12, 8, 5, 3], seed: 6 },
      { color: '#142240', base: 730, amps: [16, 10, 6, 4], seed: 7 },
      { color: '#0d1830', base: 810, amps: [20, 12, 7, 4], seed: 8 },
    ],
  },
  {
    file: 'placeholder-3-morning-hills.png',
    sky: ['#8fc3e8', '#f6e7c8'], orb: { x: 0.8, y: 0.3, r: 60, color: '#fff6d6', glow: 240 },
    layers: [
      { color: '#9cc7a4', base: 560, amps: [40, 20, 10, 5], seed: 9 },
      { color: '#6fae7f', base: 640, amps: [55, 25, 12, 5], seed: 10 },
      { color: '#4d8f62', base: 730, amps: [50, 30, 10, 4], seed: 11 },
      { color: '#336f48', base: 820, amps: [45, 20, 8, 4], seed: 12 },
    ],
  },
  {
    file: 'placeholder-4-aurora.png',
    sky: ['#03060f', '#0f2433'], stars: true, aurora: true,
    layers: [
      { color: '#13283a', base: 700, amps: [45, 25, 14, 7], seed: 13 },
      { color: '#0c1b29', base: 775, amps: [40, 22, 12, 6], seed: 14 },
      { color: '#060f19', base: 850, amps: [30, 16, 9, 5], seed: 15 },
    ],
  },
  {
    file: 'placeholder-5-dunes.png',
    sky: ['#e9935a', '#fbe1b0'], orb: { x: 0.42, y: 0.42, r: 80, color: '#fff2cf', glow: 300 },
    layers: [
      { color: '#e4a46c', base: 600, amps: [30, 20, 10, 5], seed: 16 },
      { color: '#d08650', base: 680, amps: [45, 25, 10, 5], seed: 17 },
      { color: '#b56a3c', base: 760, amps: [50, 20, 10, 4], seed: 18 },
      { color: '#8f4f2c', base: 850, amps: [35, 18, 8, 4], seed: 19 },
    ],
  },
];

function render(scene) {
  const out = Buffer.alloc(W * H * 4);
  const skyTop = hex(scene.sky[0]);
  const skyBot = hex(scene.sky[1]);
  const layers = scene.layers.map((l) => ({ ...l, rgb: hex(l.color), heights: Float32Array.from({ length: W }, (_, x) => ridge(x, l)) }));
  const orb = scene.orb && { ...scene.orb, rgb: hex(scene.orb.color), cx: scene.orb.x * W, cy: scene.orb.y * H };

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let c = mix(skyTop, skyBot, Math.pow(y / H, 1.3));

      if (scene.stars && y < H * 0.75) {
        const s = hash(x, y);
        if (s > 0.9985) c = mix(c, [255, 255, 255], 0.5 + (s - 0.9985) * 300);
      }
      if (scene.aurora) {
        // Soft curtains: bright along a wavy lower edge, fading slowly upwards.
        for (const [col, off, amp, len, ph] of [[[70, 230, 160], 0.42, 0.07, 220, 0.0], [[80, 190, 240], 0.50, 0.05, 160, 1.7], [[150, 110, 240], 0.33, 0.05, 140, 3.1]]) {
          const edge = H * (off + amp * Math.sin((x / W) * Math.PI * 2.2 + ph) + 0.02 * Math.sin((x / W) * Math.PI * 7 + ph * 2));
          const below = (y - edge) / 18;
          const above = (edge - y) / len;
          const shape = y > edge ? Math.exp(-below * below) : Math.exp(-above * 1.6);
          const shimmer = 0.75 + 0.25 * Math.sin(x * 0.011 + ph * 3) * Math.sin(x * 0.0043 + ph);
          c = mix(c, col, clamp01(shape * 0.42 * shimmer));
        }
      }
      if (orb) {
        const d = Math.hypot(x - orb.cx, y - orb.cy);
        c = mix(c, orb.rgb, 0.35 * Math.exp(-((d / orb.glow) ** 2) * 3));
        c = mix(c, orb.rgb, 1 - smooth(orb.r - 1.5, orb.r + 1.5, d));
      }
      for (const l of layers) {
        const h = l.heights[x];
        const cover = smooth(h - 1, h + 1, y);
        if (cover > 0) {
          const shade = mix(l.rgb, [0, 0, 0], clamp01((y - h) / 900) * 0.35);
          c = mix(c, shade, cover);
        }
      }
      const i = (y * W + x) * 4;
      out[i] = Math.round(c[0]); out[i + 1] = Math.round(c[1]); out[i + 2] = Math.round(c[2]); out[i + 3] = 255;
    }
  }
  return encodePng(W, H, out);
}

const dir = path.join(__dirname, '..', 'artwork');
fs.mkdirSync(dir, { recursive: true });
for (const scene of SCENES) {
  const file = path.join(dir, scene.file);
  fs.writeFileSync(file, render(scene));
  console.log('wrote', file);
}
