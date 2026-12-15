// Draws the app icon (build/icon.png, 256px) and tray icon (build/tray.png, 32px)
// procedurally, so the repo needs no image editor. Run with `npm run icon`.
import { writeFileSync, mkdirSync } from "node:fs";
import { deflateSync } from "node:zlib";

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// Signed distance helpers in a 0..1 unit square.
const roundedBox = (x, y, cx, cy, hw, hh, r) => {
  const qx = Math.abs(x - cx) - hw + r;
  const qy = Math.abs(y - cy) - hh + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
};
const segment = (x, y, ax, ay, bx, by) => {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
};

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
/** Paints colour c (rgb) with opacity t over base. */
const over = (base, c, t) => mix(base, c, Math.max(0, Math.min(1, t)));

// Dusk: the sky darkens upward from a violet horizon; a few first stars.
const SKY = [
  [0, [5, 7, 15]],
  [0.45, [9, 14, 34]],
  [0.8, [18, 24, 56]],
  [1, [31, 30, 72]],
];
const STARS = [[0.3, 0.13, 1], [0.6, 0.1, 0.7], [0.84, 0.15, 0.9], [0.12, 0.33, 0.55], [0.9, 0.42, 0.5]];
const sky = (y) => {
  const i = SKY.findIndex(([at]) => at >= y);
  if (i <= 0) return SKY[0][1];
  const [a0, c0] = SKY[i - 1], [a1, c1] = SKY[i];
  return mix(c0, c1, (y - a0) / (a1 - a0));
};

/** Colour of one point: Dusk sky tile, cyan capture corners, periwinkle marker stroke. */
function sample(x, y) {
  const d = roundedBox(x, y, 0.5, 0.5, 0.46, 0.46, 0.2);
  if (d >= 0) return [0, 0, 0, 0];
  let c = sky((y - 0.04) / 0.92);
  // The last violet light on the horizon.
  c = over(c, [167, 139, 250], 0.5 * Math.exp(-((y - 1.02) ** 2) / 0.045) * (1 - Math.abs(x - 0.5)));
  for (const [sx, sy, k] of STARS) c = over(c, [255, 255, 255], k * Math.max(0, 1 - Math.hypot(x - sx, y - sy) / 0.011));
  // A faint rim keeps the dark tile visible on a dark taskbar.
  c = over(c, [155, 170, 255], 0.32 * Math.max(0, 1 + d / 0.014));
  const w = 0.045;
  const corners = [
    [0.22, 0.22, 0.4, 0.22], [0.22, 0.22, 0.22, 0.4],
    [0.78, 0.22, 0.6, 0.22], [0.78, 0.22, 0.78, 0.4],
    [0.22, 0.78, 0.4, 0.78], [0.22, 0.78, 0.22, 0.6],
    [0.78, 0.78, 0.6, 0.78], [0.78, 0.78, 0.78, 0.6],
  ];
  if (corners.some(([ax, ay, bx, by]) => segment(x, y, ax, ay, bx, by) < w / 2)) c = [155, 231, 255];
  if (segment(x, y, 0.34, 0.64, 0.66, 0.36) < 0.055) c = [122, 162, 255];
  return [...c, 1];
}

function render(size, ss = 4) {
  const out = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const [cr, cg, cb, ca] = sample((px + (sx + 0.5) / ss) / size, (py + (sy + 0.5) / ss) / size);
          r += cr * ca; g += cg * ca; b += cb * ca; a += ca;
        }
      }
      const i = (py * size + px) * 4;
      const n = ss * ss;
      out[i] = a ? Math.round(r / a) : 0;
      out[i + 1] = a ? Math.round(g / a) : 0;
      out[i + 2] = a ? Math.round(b / a) : 0;
      out[i + 3] = Math.round((a / n) * 255);
    }
  }
  return out;
}

mkdirSync("build", { recursive: true });
writeFileSync("build/icon.png", png(256, render(256)));
writeFileSync("build/tray.png", png(32, render(32)));
console.log("wrote build/icon.png and build/tray.png");
