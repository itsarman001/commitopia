import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

const ROOT = process.cwd();
const ASSETS_DIR = join(ROOT, "public", "assets");

// --- Minimal lossless RGBA PNG encoder ---

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter type 0 (None)
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", compressed),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// --- Crisp pixel canvas helpers ---

function hash2d(x, y, seed = 1337) {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

function hex(str, a = 255) {
  const clean = str.startsWith("#") ? str.slice(1) : str;
  const n = Number.parseInt(clean, 16);
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff, a];
}

function shadeRgba(color, factor) {
  const [r, g, b, a] = color;
  const adj = (c) =>
    factor < 0
      ? Math.max(0, Math.min(255, Math.round(c * (1 + factor))))
      : Math.max(0, Math.min(255, Math.round(c + (255 - c) * factor)));
  return [adj(r), adj(g), adj(b), a];
}

class PixelCanvas {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.data = Buffer.alloc(width * height * 4);
  }

  setPx(x, y, color) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || iy < 0 || ix >= this.width || iy >= this.height) return;
    const [r, g, b, a] = color;
    if (a === 0) return;
    const idx = (iy * this.width + ix) * 4;
    if (a === 255 || this.data[idx + 3] === 0) {
      this.data[idx] = r;
      this.data[idx + 1] = g;
      this.data[idx + 2] = b;
      this.data[idx + 3] = a;
      return;
    }
    const srcA = a / 255;
    const dstA = this.data[idx + 3] / 255;
    const outA = srcA + dstA * (1 - srcA);
    this.data[idx] = Math.round((r * srcA + this.data[idx] * dstA * (1 - srcA)) / outA);
    this.data[idx + 1] = Math.round((g * srcA + this.data[idx + 1] * dstA * (1 - srcA)) / outA);
    this.data[idx + 2] = Math.round((b * srcA + this.data[idx + 2] * dstA * (1 - srcA)) / outA);
    this.data[idx + 3] = Math.round(outA * 255);
  }

  rect(x, y, w, h, color) {
    for (let py = y; py < y + h; py += 1) {
      for (let px = x; px < x + w; px += 1) {
        this.setPx(px, py, typeof color === "function" ? color(px, py) : color);
      }
    }
  }

  line(x0, y0, x1, y1, color) {
    let ax = Math.round(x0);
    let ay = Math.round(y0);
    const bx = Math.round(x1);
    const by = Math.round(y1);
    const dx = Math.abs(bx - ax);
    const dy = -Math.abs(by - ay);
    const sx = ax < bx ? 1 : -1;
    const sy = ay < by ? 1 : -1;
    let err = dx + dy;
    while (true) {
      this.setPx(ax, ay, color);
      if (ax === bx && ay === by) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        ax += sx;
      }
      if (e2 <= dx) {
        err += dx;
        ay += sy;
      }
    }
  }

  ellipse(cx, cy, rx, ry, color) {
    const minX = Math.floor(cx - rx);
    const maxX = Math.ceil(cx + rx);
    const minY = Math.floor(cy - ry);
    const maxY = Math.ceil(cy + ry);
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const nx = (x - cx) / rx;
        const ny = (y - cy) / ry;
        if (nx * nx + ny * ny <= 1) {
          this.setPx(x, y, typeof color === "function" ? color(x, y) : color);
        }
      }
    }
  }

  poly(points, color) {
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 1; i < points.length; i += 2) {
      minY = Math.min(minY, Math.floor(points[i]));
      maxY = Math.max(maxY, Math.ceil(points[i]));
    }
    const n = points.length / 2;
    for (let y = minY; y <= maxY; y += 1) {
      const scanY = y + 0.5;
      const xs = [];
      for (let i = 0; i < n; i += 1) {
        const j = (i + 1) % n;
        const x1 = points[i * 2];
        const y1 = points[i * 2 + 1];
        const x2 = points[j * 2];
        const y2 = points[j * 2 + 1];
        if ((y1 <= scanY && y2 > scanY) || (y2 <= scanY && y1 > scanY)) {
          xs.push(x1 + ((scanY - y1) * (x2 - x1)) / (y2 - y1));
        }
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const startX = Math.ceil(xs[k] - 0.5);
        const endX = Math.floor(xs[k + 1] - 0.5);
        for (let x = startX; x <= endX; x += 1) {
          this.setPx(x, y, typeof color === "function" ? color(x, y) : color);
        }
      }
    }
  }

  blit(src, dstX, dstY) {
    for (let y = 0; y < src.height; y += 1) {
      const targetRow = (dstY + y) * this.width;
      const srcRow = y * src.width;
      for (let x = 0; x < src.width; x += 1) {
        const si = (srcRow + x) * 4;
        const ti = (targetRow + dstX + x) * 4;
        this.data[ti] = src.data[si];
        this.data[ti + 1] = src.data[si + 1];
        this.data[ti + 2] = src.data[si + 2];
        this.data[ti + 3] = src.data[si + 3];
      }
    }
  }
}

function packAtlas(folder, name, entries) {
  const padding = 2;
  const maxAtlasWidth = 2048;
  let curX = padding;
  let curY = padding;
  let rowH = 0;
  const placements = [];

  for (const entry of entries) {
    const { key, canvas } = entry;
    if (curX + canvas.width + padding > maxAtlasWidth) {
      curX = padding;
      curY += rowH + padding;
      rowH = 0;
    }
    placements.push({ key, canvas, x: curX, y: curY });
    curX += canvas.width + padding;
    rowH = Math.max(rowH, canvas.height);
  }

  // Compute real maxX across placements
  let usedW = 0;
  for (const p of placements) {
    usedW = Math.max(usedW, p.x + p.canvas.width + padding);
  }
  const finalW = Math.min(maxAtlasWidth, usedW);
  const finalH = curY + rowH + padding;

  const atlas = new PixelCanvas(finalW, finalH);
  const frames = {};
  for (const p of placements) {
    atlas.blit(p.canvas, p.x, p.y);
    frames[p.key] = {
      frame: { x: p.x, y: p.y, w: p.canvas.width, h: p.canvas.height },
      rotated: false,
      trimmed: false,
      spriteSourceSize: { x: 0, y: 0, w: p.canvas.width, h: p.canvas.height },
      sourceSize: { w: p.canvas.width, h: p.canvas.height },
    };
  }

  const outDir = join(ASSETS_DIR, folder);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, `${name}.png`), encodePng(finalW, finalH, atlas.data));
  writeFileSync(
    join(outDir, `${name}.json`),
    JSON.stringify(
      {
        frames,
        meta: {
          app: "commitopia-asset-gen",
          version: "1.0",
          image: `${name}.png`,
          format: "RGBA8888",
          size: { w: finalW, h: finalH },
          scale: "1",
        },
      },
      null,
      2,
    ) + "\n",
  );
  console.log(`Generated ${folder}/${name}.png (${finalW}x${finalH}, ${entries.length} sprites)`);
}

// --- 1. Terrain Atlas ---

function drawTerrainTile(kind, variant, elevation = 0) {
  const skirtDepth = kind === "hill" ? elevation * 10 + 6 : kind === "water" ? 5 : 6;
  const w = 64;
  const h = 32 + skirtDepth;
  const c = new PixelCanvas(w, h);
  const top = [32, 0];
  const right = [64, 16];
  const bottom = [32, 32];
  const left = [0, 16];

  const grassPal = [hex("#6f9463"), hex("#668a5a"), hex("#789d6c"), hex("#5e8053")];
  const pathPal = [hex("#cbb28b"), hex("#c1a67e"), hex("#d4bc97"), hex("#b89e76")];
  const waterPal = [hex("#709fb5"), hex("#78a7bd"), hex("#6796ac"), hex("#73a2b8")];
  const hillTop = elevation >= 2 ? hex("#8e9f76") : hex("#83946b");

  const topBase =
    kind === "water"
      ? waterPal[variant % 4]
      : kind === "path"
        ? pathPal[variant % 4]
        : kind === "hill"
          ? hillTop
          : grassPal[variant % 4];

  const leftSkirtBase =
    kind === "water"
      ? hex("#4d7486")
      : kind === "hill"
        ? hex("#756b5a")
        : kind === "path"
          ? hex("#8a7454")
          : hex("#4b6a41");
  const rightSkirtBase =
    kind === "water"
      ? hex("#405f70")
      : kind === "hill"
        ? hex("#60584a")
        : kind === "path"
          ? hex("#705c41")
          : hex("#3e5a35");

  // Left and right extruded skirts
  c.poly(
    [
      left[0],
      left[1],
      bottom[0],
      bottom[1],
      bottom[0],
      bottom[1] + skirtDepth,
      left[0],
      left[1] + skirtDepth,
    ],
    (x, y) => {
      const n = hash2d(x, y, variant + 10);
      if (kind === "hill" && y < 22 + (32 - Math.abs(x - 32)) * 0.5) {
        return n > 0.7 ? shadeRgba(leftSkirtBase, 0.14) : leftSkirtBase;
      }
      if (kind === "hill" && (x + y * 2) % 9 === 0) return shadeRgba(leftSkirtBase, -0.18);
      return n > 0.8 ? shadeRgba(leftSkirtBase, 0.08) : leftSkirtBase;
    },
  );
  c.poly(
    [
      bottom[0],
      bottom[1],
      right[0],
      right[1],
      right[0],
      right[1] + skirtDepth,
      bottom[0],
      bottom[1] + skirtDepth,
    ],
    (x, y) => {
      const n = hash2d(x, y, variant + 20);
      if (kind === "hill" && (x + y) % 8 === 0) return shadeRgba(rightSkirtBase, -0.18);
      return n > 0.8 ? shadeRgba(rightSkirtBase, 0.08) : rightSkirtBase;
    },
  );

  // Top diamond with pixel-art texturing
  c.poly([top[0], top[1], right[0], right[1], bottom[0], bottom[1], left[0], left[1]], (x, y) => {
    const n = hash2d(x, y, variant * 17 + elevation);
    if (kind === "grass") {
      if (n > 0.9) return shadeRgba(topBase, 0.14);
      if (n < 0.09) return shadeRgba(topBase, -0.12);
      return topBase;
    }
    if (kind === "hill") {
      if (n > 0.86) return shadeRgba(topBase, 0.16);
      if (n < 0.1) return shadeRgba(topBase, -0.14);
      return topBase;
    }
    if (kind === "path") {
      // Cobblestone grid pattern
      const stone = ((x + y * 2) % 7 === 0 || (x * 2 - y) % 9 === 0) && n > 0.25;
      if (stone) return shadeRgba(topBase, -0.18);
      if (n > 0.82) return shadeRgba(topBase, 0.12);
      return topBase;
    }
    // Water ripples
    if (y % 4 === 0 && (x + variant * 5) % 13 < 4) return shadeRgba(topBase, 0.16);
    if (n < 0.05) return shadeRgba(topBase, -0.08);
    return topBase;
  });

  // Crisp subtle top bevel
  const bevelLight = kind === "water" ? hex("#a9cbd8", 90) : hex("#ffffff", 48);
  const bevelDark = hex("#0f172a", 60);
  c.line(left[0] + 1, left[1], top[0], top[1], bevelLight);
  c.line(top[0], top[1], right[0] - 1, right[1], bevelLight);
  c.line(left[0] + 1, left[1], bottom[0], bottom[1] - 1, bevelDark);
  c.line(bottom[0], bottom[1] - 1, right[0] - 1, right[1], bevelDark);

  // Moss overhang lip on hills
  if (kind === "hill") {
    c.line(left[0] + 1, left[1] + 1, bottom[0], bottom[1], hex("#6f8a52", 180));
    c.line(bottom[0], bottom[1], right[0] - 1, right[1] + 1, hex("#5d7645", 180));
  }

  return c;
}

function buildTerrainAtlas() {
  const entries = [];
  for (let v = 0; v < 4; v += 1) {
    entries.push({ key: `grass-${v}`, canvas: drawTerrainTile("grass", v) });
    entries.push({ key: `path-${v}`, canvas: drawTerrainTile("path", v) });
    entries.push({ key: `water-${v}`, canvas: drawTerrainTile("water", v) });
  }
  for (let elev = 1; elev <= 3; elev += 1) {
    entries.push({ key: `hill-${elev}`, canvas: drawTerrainTile("hill", elev, elev) });
  }
  packAtlas("terrain", "terrain", entries);
}

// --- 2. Trees & Vegetation Atlas ---

function drawTreeSprite(variant) {
  const w = 36;
  const h = 52;
  const c = new PixelCanvas(w, h);
  const cx = 18;
  const baseY = 48;

  // Ground shadow
  c.ellipse(cx + 2, baseY, 10, 4, hex("#1f2a20", 75));

  // Bark trunk
  const barkDark = hex("#5b4630");
  const barkLight = hex("#7d6247");
  c.rect(cx - 2, baseY - 12, 4, 12, (x) => (x < cx ? barkLight : barkDark));

  if (variant % 2 === 0) {
    // Layered pine/spruce
    const c1 = hex("#2f523d");
    const c2 = hex("#3a6148");
    const c3 = hex("#4f7a5a");
    const c4 = hex("#6a9270");
    const tiers = [
      { topY: baseY - 34, botY: baseY - 9, halfW: 13 },
      { topY: baseY - 42, botY: baseY - 19, halfW: 10 },
      { topY: baseY - 49, botY: baseY - 29, halfW: 7 },
    ];
    for (const tier of tiers) {
      c.poly(
        [cx, tier.topY, cx + tier.halfW, tier.botY, cx, tier.botY + 3, cx - tier.halfW, tier.botY],
        (x, y) => {
          const n = hash2d(x, y, variant + 30);
          if (x < cx - 2) return n > 0.72 ? c4 : c3;
          if (x > cx + 2) return n < 0.35 ? c1 : c2;
          return n > 0.6 ? c3 : c2;
        },
      );
    }
  } else {
    // Round leafy oak canopy
    const dark = hex("#2f523d");
    const mid = hex("#3f684e");
    const lit = hex("#5c8767");
    const hi = hex("#86ab8c");
    c.ellipse(cx, baseY - 22, 13, 12, (x, y) => {
      const n = hash2d(x, y, variant + 50);
      if (x > cx + 4 || y > baseY - 16) return n < 0.5 ? dark : mid;
      if (x < cx - 3 && y < baseY - 24) return n > 0.45 ? hi : lit;
      return n > 0.7 ? lit : mid;
    });
    c.ellipse(cx - 4, baseY - 29, 7, 6, (x, y) => (hash2d(x, y, 7) > 0.5 ? hi : lit));
  }

  return c;
}

function drawBushSprite(variant) {
  const c = new PixelCanvas(24, 20);
  c.ellipse(12, 16, 9, 3.5, hex("#1f2a20", 65));
  const dark = variant === 0 ? hex("#2f523d") : hex("#3a6148");
  const mid = variant === 0 ? hex("#3f684e") : hex("#4c7759");
  const lit = hex("#6a9270");
  c.ellipse(8, 12, 5, 4.5, mid);
  c.ellipse(16, 12, 5, 4.5, dark);
  c.ellipse(12, 9, 6, 5.5, (x, y) => (y < 8 && x < 13 ? lit : mid));
  return c;
}

function drawFlowerSprite(variant) {
  const c = new PixelCanvas(16, 16);
  const petals = [hex("#e0a0aa"), hex("#e3c56f"), hex("#8fb8cf"), hex("#d69a70")];
  const p = petals[variant % 4];
  const center = hex("#f2e2a8");
  const stem = hex("#4f7a5a");
  c.line(8, 14, 8, 8, stem);
  c.line(5, 13, 5, 10, stem);
  c.line(11, 13, 11, 10, stem);
  for (const [fx, fy] of [
    [8, 6],
    [4, 9],
    [12, 9],
  ]) {
    c.setPx(fx - 1, fy, p);
    c.setPx(fx + 1, fy, p);
    c.setPx(fx, fy - 1, p);
    c.setPx(fx, fy + 1, p);
    c.setPx(fx, fy, center);
  }
  return c;
}

function drawGrassTuftSprite() {
  const c = new PixelCanvas(16, 14);
  const base = hex("#5f8254");
  const tip = hex("#a9c4a1");
  c.line(5, 12, 3, 6, base);
  c.setPx(3, 5, tip);
  c.line(8, 12, 8, 5, base);
  c.setPx(8, 4, tip);
  c.line(11, 12, 13, 6, base);
  c.setPx(13, 5, tip);
  return c;
}

function buildTreesAtlas() {
  const entries = [
    { key: "tree-0", canvas: drawTreeSprite(0) },
    { key: "tree-1", canvas: drawTreeSprite(1) },
    { key: "tree-2", canvas: drawTreeSprite(2) },
    { key: "tree-3", canvas: drawTreeSprite(3) },
    { key: "bush-0", canvas: drawBushSprite(0) },
    { key: "bush-1", canvas: drawBushSprite(1) },
    { key: "flower-0", canvas: drawFlowerSprite(0) },
    { key: "flower-1", canvas: drawFlowerSprite(1) },
    { key: "flower-2", canvas: drawFlowerSprite(2) },
    { key: "flower-3", canvas: drawFlowerSprite(3) },
    { key: "grass-tuft-0", canvas: drawGrassTuftSprite() },
  ];
  packAtlas("trees", "trees", entries);
}

// --- 3. Modular Tintable Buildings Atlas ---

const BUILDING_STYLES = [
  "glass-tower",
  "neon-studio",
  "observatory-lab",
  "iron-foundry",
  "brick-workshop",
  "stone-keep",
  "steel-monolith",
  "timber-lodge",
  "timber-spire",
  "artisan-villa",
  "coastal-pavilion",
  "cottage",
];

const FOOTPRINTS = [
  { name: "small", side: 2, halfW: 55, halfH: 27 },
  { name: "medium", side: 3, halfW: 83, halfH: 41 },
  { name: "large", side: 4, halfW: 110, halfH: 55 },
];

const FLOOR_H = 14;

function drawBuildingWallSlice(style, fp) {
  const { halfW, halfH, side } = fp;
  const w = halfW * 2 + 4;
  const h = halfH * 2 + FLOOR_H + 4;
  const cx = Math.floor(w / 2);
  const c = new PixelCanvas(w, h);

  const bTop = [cx, 2];
  const bRight = [cx + halfW, 2 + halfH];
  const bBottom = [cx, 2 + halfH * 2];
  const bLeft = [cx - halfW, 2 + halfH];

  // Bright neutral grayscale shading so Pixi tint colors cleanly
  const leftBase = hex("#eaeaea");
  const rightBase = hex("#b8b8b8");
  const edgeDark = hex("#404040", 140);

  const textureFn = (base, isRight) => (x, y) => {
    const n = hash2d(x, y, style.length * 31 + (isRight ? 7 : 3));
    if (style === "brick-workshop" || style === "artisan-villa") {
      if (y % 4 === 0 || (x + (Math.floor(y / 4) % 2) * 3) % 6 === 0) {
        return shadeRgba(base, -0.14);
      }
    } else if (style === "stone-keep") {
      if (y % 5 === 0 || (x + (Math.floor(y / 5) % 2) * 4) % 9 === 0) {
        return shadeRgba(base, -0.18);
      }
    } else if (style === "timber-lodge" || style === "timber-spire") {
      if (y % 3 === 0) return shadeRgba(base, -0.12);
    } else if (style === "glass-tower" || style === "steel-monolith") {
      if (x % 6 === 0) return shadeRgba(base, 0.09);
    } else if (style === "iron-foundry") {
      if (x % 8 === 0 && y % 4 === 0) return shadeRgba(base, -0.2);
    }
    return n > 0.85 ? shadeRgba(base, 0.06) : base;
  };

  // Left wall slice
  c.poly(
    [
      bLeft[0],
      bLeft[1],
      bBottom[0],
      bBottom[1],
      bBottom[0],
      bBottom[1] + FLOOR_H,
      bLeft[0],
      bLeft[1] + FLOOR_H,
    ],
    textureFn(leftBase, false),
  );
  // Right wall slice
  c.poly(
    [
      bBottom[0],
      bBottom[1],
      bRight[0],
      bRight[1],
      bRight[0],
      bRight[1] + FLOOR_H,
      bBottom[0],
      bBottom[1] + FLOOR_H,
    ],
    textureFn(rightBase, true),
  );

  // Wall corner and base outlines
  c.line(bBottom[0], bBottom[1], bBottom[0], bBottom[1] + FLOOR_H, edgeDark);
  c.line(bLeft[0], bLeft[1], bLeft[0], bLeft[1] + FLOOR_H, edgeDark);
  c.line(bRight[0], bRight[1], bRight[0], bRight[1] + FLOOR_H, edgeDark);

  // Dark recessed window frames (window pane sprite renders inside!)
  const cols = Math.max(2, side);
  const frameColor = hex("#303030", 190);
  const drawFrames = (ax, ay, bx, by) => {
    for (let col = 0; col < cols; col += 1) {
      const u0 = (col + 0.25) / cols;
      const u1 = (col + 0.75) / cols;
      const p0x = ax + (bx - ax) * u0;
      const p0y = ay + (by - ay) * u0;
      const p1x = ax + (bx - ax) * u1;
      const p1y = ay + (by - ay) * u1;
      c.poly([p0x, p0y + 3, p1x, p1y + 3, p1x, p1y + 11, p0x, p0y + 11], frameColor);
    }
  };
  drawFrames(bLeft[0], bLeft[1], bBottom[0], bBottom[1]);
  drawFrames(bBottom[0], bBottom[1], bRight[0], bRight[1]);

  // Keep bTop reference unused warning away cleanly
  void bTop;
  return c;
}

function drawBuildingWindowSlice(fp) {
  const { halfW, halfH, side } = fp;
  const w = halfW * 2 + 4;
  const h = halfH * 2 + FLOOR_H + 4;
  const cx = Math.floor(w / 2);
  const c = new PixelCanvas(w, h);

  const bRight = [cx + halfW, 2 + halfH];
  const bBottom = [cx, 2 + halfH * 2];
  const bLeft = [cx - halfW, 2 + halfH];

  const cols = Math.max(2, side);
  const drawPanes = (ax, ay, bx, by, bright) => {
    for (let col = 0; col < cols; col += 1) {
      const u0 = (col + 0.3) / cols;
      const u1 = (col + 0.7) / cols;
      const p0x = ax + (bx - ax) * u0;
      const p0y = ay + (by - ay) * u0;
      const p1x = ax + (bx - ax) * u1;
      const p1y = ay + (by - ay) * u1;
      c.poly(
        [p0x, p0y + 4, p1x, p1y + 4, p1x, p1y + 10, p0x, p0y + 10],
        bright ? hex("#ffffff", 245) : hex("#dcdcdc", 230),
      );
    }
  };
  drawPanes(bLeft[0], bLeft[1], bBottom[0], bBottom[1], true);
  drawPanes(bBottom[0], bBottom[1], bRight[0], bRight[1], false);
  return c;
}

function drawBuildingRoof(style, fp) {
  const { halfW, halfH } = fp;
  const headroom = 34;
  const w = halfW * 2 + 4;
  const h = halfH * 2 + headroom + 4;
  const cx = Math.floor(w / 2);
  const baseY = headroom;
  const c = new PixelCanvas(w, h);

  const rTop = [cx, baseY];
  const rRight = [cx + halfW, baseY + halfH];
  const rBottom = [cx, baseY + halfH * 2];
  const rLeft = [cx - halfW, baseY + halfH];
  const roofCenter = [cx, baseY + halfH];

  const roofTopCol = hex("#f7f7f7");
  const roofLeftCol = hex("#dedede");
  const roofRightCol = hex("#b4b4b4");
  const trimCol = hex("#ffffff", 210);
  const darkCol = hex("#505050", 180);

  if (
    style === "cottage" ||
    style === "brick-workshop" ||
    style === "timber-lodge" ||
    style === "artisan-villa"
  ) {
    // Pitched hip/gable roof
    const peakH = style === "timber-lodge" ? 22 : 16;
    const peak = [cx, baseY + halfH - peakH];
    c.poly([rLeft[0], rLeft[1], rTop[0], rTop[1], peak[0], peak[1]], roofTopCol);
    c.poly([rTop[0], rTop[1], rRight[0], rRight[1], peak[0], peak[1]], roofLeftCol);
    c.poly([rLeft[0], rLeft[1], peak[0], peak[1], rBottom[0], rBottom[1]], roofLeftCol);
    c.poly([peak[0], peak[1], rRight[0], rRight[1], rBottom[0], rBottom[1]], roofRightCol);
    c.line(rLeft[0], rLeft[1], peak[0], peak[1], trimCol);
    c.line(peak[0], peak[1], rRight[0], rRight[1], trimCol);
    c.line(peak[0], peak[1], rBottom[0], rBottom[1], darkCol);
    // Chimney
    c.rect(cx + Math.floor(halfW * 0.25), peak[1] - 4, 6, 10, hex("#a8a8a8"));
    c.rect(cx + Math.floor(halfW * 0.25) - 1, peak[1] - 5, 8, 2, hex("#d4d4d4"));
  } else if (style === "timber-spire") {
    const peak = [cx, baseY + halfH - 30];
    c.poly([rLeft[0], rLeft[1], rTop[0], rTop[1], peak[0], peak[1]], roofTopCol);
    c.poly([rTop[0], rTop[1], rRight[0], rRight[1], peak[0], peak[1]], roofLeftCol);
    c.poly([rLeft[0], rLeft[1], peak[0], peak[1], rBottom[0], rBottom[1]], roofLeftCol);
    c.poly([peak[0], peak[1], rRight[0], rRight[1], rBottom[0], rBottom[1]], roofRightCol);
    c.line(cx, peak[1], cx, peak[1] - 5, hex("#ffffff"));
  } else if (style === "observatory-lab") {
    c.poly(
      [rTop[0], rTop[1], rRight[0], rRight[1], rBottom[0], rBottom[1], rLeft[0], rLeft[1]],
      roofLeftCol,
    );
    const domeR = Math.floor(halfW * 0.42);
    c.ellipse(roofCenter[0], roofCenter[1] - 6, domeR, Math.floor(domeR * 0.72), (x, y) =>
      x < roofCenter[0] && y < roofCenter[1] - 6 ? roofTopCol : roofRightCol,
    );
    c.line(
      roofCenter[0] + 4,
      roofCenter[1] - 10,
      roofCenter[0] + 15,
      roofCenter[1] - 22,
      hex("#e5e5e5"),
    );
  } else if (style === "stone-keep") {
    c.poly(
      [rTop[0], rTop[1], rRight[0], rRight[1], rBottom[0], rBottom[1], rLeft[0], rLeft[1]],
      roofLeftCol,
    );
    // Crenelated parapet merlons along front edges
    for (let i = 0; i <= 4; i += 1) {
      const t = i / 4;
      const lx = rLeft[0] + (rBottom[0] - rLeft[0]) * t;
      const ly = rLeft[1] + (rBottom[1] - rLeft[1]) * t;
      c.rect(lx - 2, ly - 5, 5, 5, roofTopCol);
      const rx = rBottom[0] + (rRight[0] - rBottom[0]) * t;
      const ry = rBottom[1] + (rRight[1] - rBottom[1]) * t;
      c.rect(rx - 2, ry - 5, 5, 5, roofRightCol);
    }
  } else if (style === "iron-foundry") {
    // Industrial flat roof with twin smokestacks
    c.poly(
      [rTop[0], rTop[1], rRight[0], rRight[1], rBottom[0], rBottom[1], rLeft[0], rLeft[1]],
      roofLeftCol,
    );
    c.rect(cx - 12, roofCenter[1] - 24, 6, 20, hex("#949494"));
    c.rect(cx + 6, roofCenter[1] - 20, 6, 16, hex("#848484"));
    c.rect(cx - 13, roofCenter[1] - 25, 8, 2, hex("#e5e5e5"));
    c.rect(cx + 5, roofCenter[1] - 21, 8, 2, hex("#e5e5e5"));
  } else if (style === "coastal-pavilion") {
    // Flared pavilion roof
    const peak = [cx, baseY + halfH - 14];
    c.poly([rLeft[0] - 2, rLeft[1] + 1, rTop[0], rTop[1] - 2, peak[0], peak[1]], roofTopCol);
    c.poly([rTop[0], rTop[1] - 2, rRight[0] + 2, rRight[1] + 1, peak[0], peak[1]], roofLeftCol);
    c.poly([rLeft[0] - 2, rLeft[1] + 1, peak[0], peak[1], rBottom[0], rBottom[1] + 2], roofLeftCol);
    c.poly(
      [peak[0], peak[1], rRight[0] + 2, rRight[1] + 1, rBottom[0], rBottom[1] + 2],
      roofRightCol,
    );
  } else {
    // Modern flat / stepped crown (`glass-tower`, `neon-studio`, `steel-monolith`)
    c.poly(
      [rTop[0], rTop[1], rRight[0], rRight[1], rBottom[0], rBottom[1], rLeft[0], rLeft[1]],
      roofTopCol,
    );
    const s = 0.52;
    const pTop = [cx, roofCenter[1] - halfH * s - 6];
    const pRight = [cx + halfW * s, roofCenter[1] - 6];
    const pBottom = [cx, roofCenter[1] + halfH * s - 6];
    const pLeft = [cx - halfW * s, roofCenter[1] - 6];
    c.poly(
      [
        pLeft[0],
        pLeft[1],
        pBottom[0],
        pBottom[1],
        pBottom[0],
        pBottom[1] + 6,
        pLeft[0],
        pLeft[1] + 6,
      ],
      roofLeftCol,
    );
    c.poly(
      [
        pBottom[0],
        pBottom[1],
        pRight[0],
        pRight[1],
        pRight[0],
        pRight[1] + 6,
        pBottom[0],
        pBottom[1] + 6,
      ],
      roofRightCol,
    );
    c.poly(
      [pTop[0], pTop[1], pRight[0], pRight[1], pBottom[0], pBottom[1], pLeft[0], pLeft[1]],
      hex("#ffffff"),
    );
    if (style === "glass-tower") {
      c.line(cx, pTop[1] + 4, cx, pTop[1] - 14, hex("#ffffff"));
    } else if (style === "neon-studio") {
      c.line(pLeft[0], pLeft[1], pBottom[0], pBottom[1], hex("#ffffff"));
      c.line(pBottom[0], pBottom[1], pRight[0], pRight[1], hex("#ffffff"));
    }
  }

  // Crisp roof rim
  c.line(rLeft[0], rLeft[1], rTop[0], rTop[1], trimCol);
  c.line(rTop[0], rTop[1], rRight[0], rRight[1], trimCol);
  c.line(rLeft[0], rLeft[1], rBottom[0], rBottom[1], darkCol);
  c.line(rBottom[0], rBottom[1], rRight[0], rRight[1], darkCol);

  return c;
}

function buildBuildingsAtlas() {
  const entries = [];
  for (const fp of FOOTPRINTS) {
    entries.push({ key: `win-${fp.name}`, canvas: drawBuildingWindowSlice(fp) });
    for (const style of BUILDING_STYLES) {
      entries.push({ key: `wall-${style}-${fp.name}`, canvas: drawBuildingWallSlice(style, fp) });
      entries.push({ key: `roof-${style}-${fp.name}`, canvas: drawBuildingRoof(style, fp) });
    }
  }
  packAtlas("buildings", "buildings", entries);
}

// --- 4. Decorations Atlas (Landmarks, Community Structures, Particles) ---

function isoDiamondCanvas(widthTiles, heightTiles, headroom) {
  const w = (widthTiles + heightTiles) * 32 + 8;
  const h = (widthTiles + heightTiles) * 16 + headroom + 8;
  // Top vertex of grid (0, 0) in local sprite space:
  const originX = heightTiles * 32 + 4;
  const originY = headroom + 2;
  const pt = (gx, gy) => [originX + (gx - gy) * 32, originY + (gx + gy) * 16];
  return { c: new PixelCanvas(w, h), pt, originX, originY };
}

function drawLandmarkSprite(kind, widthTiles, heightTiles) {
  const headroom =
    kind === "grand-citadel"
      ? 96
      : kind === "monument-spire"
        ? 88
        : kind === "stellar-observatory"
          ? 60
          : 40;
  const { c, pt } = isoDiamondCanvas(widthTiles, heightTiles, headroom);
  const top = pt(0, 0);
  const right = pt(widthTiles, 0);
  const bottom = pt(widthTiles, heightTiles);
  const left = pt(0, heightTiles);
  const cx = (top[0] + bottom[0]) / 2;
  const cy = (top[1] + bottom[1]) / 2;

  // Stone courtyard plinth
  c.poly([top[0], top[1], right[0], right[1], bottom[0], bottom[1], left[0], left[1]], (x, y) =>
    hash2d(x, y, 91) > 0.85 ? hex("#e2e8f0") : hex("#cbd5e1"),
  );
  c.line(left[0], left[1], bottom[0], bottom[1], hex("#64748b"));
  c.line(bottom[0], bottom[1], right[0], right[1], hex("#475569"));

  if (kind === "starlight-fountain") {
    c.ellipse(cx, cy, 24, 12, hex("#94a3b8"));
    c.ellipse(cx, cy - 2, 18, 9, hex("#7fa8b8"));
    c.ellipse(cx, cy - 4, 11, 5, hex("#a9cbd8"));
    c.poly([cx, cy - 34, cx + 5, cy - 6, cx, cy - 2, cx - 5, cy - 6], hex("#fef08a"));
  } else if (kind === "stellar-observatory") {
    c.poly([cx - 26, cy, cx, cy + 13, cx, cy - 9, cx - 26, cy - 22], hex("#64748b"));
    c.poly([cx, cy + 13, cx + 26, cy, cx + 26, cy - 22, cx, cy - 9], hex("#475569"));
    c.ellipse(cx, cy - 22, 22, 18, (x) => (x < cx ? hex("#2563eb") : hex("#1e3a8a")));
    c.line(cx + 6, cy - 28, cx + 22, cy - 44, hex("#fbbf24"));
    c.line(cx + 6, cy - 27, cx + 22, cy - 43, hex("#fef08a"));
  } else {
    const baseW = kind === "grand-citadel" ? 34 : 22;
    const spireH = kind === "grand-citadel" ? 86 : 78;
    c.poly(
      [cx - baseW, cy, cx, cy + baseW * 0.5, cx + baseW, cy, cx, cy - baseW * 0.5],
      hex("#94a3b8"),
    );
    c.poly([cx, cy - spireH, cx, cy + baseW * 0.28, cx - baseW * 0.55, cy], hex("#fbbf24"));
    c.poly([cx, cy - spireH, cx + baseW * 0.55, cy, cx, cy + baseW * 0.28], hex("#d97706"));
    c.ellipse(cx, cy - spireH, 4, 4, hex("#fef9c3"));
  }
  return c;
}

function drawCommunitySprite(kind, widthTiles, heightTiles) {
  const headroom = kind === "grand-amphitheater" ? 48 : kind === "guild-hall" ? 42 : 30;
  const { c, pt } = isoDiamondCanvas(widthTiles, heightTiles, headroom);
  const top = pt(0, 0);
  const right = pt(widthTiles, 0);
  const bottom = pt(widthTiles, heightTiles);
  const left = pt(0, heightTiles);
  const cx = (top[0] + bottom[0]) / 2;
  const cy = (top[1] + bottom[1]) / 2;

  // Paved plaza
  c.poly([top[0], top[1], right[0], right[1], bottom[0], bottom[1], left[0], left[1]], (x, y) =>
    (x + y) % 6 === 0 ? hex("#d6b98b") : hex("#e6cc9f"),
  );
  c.line(left[0], left[1], bottom[0], bottom[1], hex("#9a7b4f"));
  c.line(bottom[0], bottom[1], right[0], right[1], hex("#7c603a"));

  if (kind === "town-plaza") {
    c.ellipse(cx, cy, 20, 10, hex("#f43f5e"));
    c.ellipse(cx, cy - 3, 14, 7, hex("#fda4af"));
    c.rect(cx - 2, cy - 22, 4, 18, hex("#334155"));
    c.ellipse(cx, cy - 24, 4, 4, hex("#fef08a"));
  } else if (kind === "market-stall") {
    c.poly([cx - 18, cy, cx, cy + 9, cx + 18, cy, cx, cy - 9], hex("#78350f"));
    c.rect(cx - 16, cy - 16, 2, 16, hex("#78350f"));
    c.rect(cx + 14, cy - 16, 2, 16, hex("#78350f"));
    c.poly([cx - 20, cy - 16, cx, cy - 26, cx + 20, cy - 16, cx, cy - 6], (x) =>
      Math.floor(x / 4) % 2 === 0 ? hex("#fb7185") : hex("#fff1f2"),
    );
  } else {
    const roofPeak = kind === "grand-amphitheater" ? 42 : 36;
    c.poly([cx - 28, cy, cx, cy + 14, cx, cy - 8, cx - 28, cy - 22], hex("#be123c"));
    c.poly([cx, cy + 14, cx + 28, cy, cx + 28, cy - 22, cx, cy - 8], hex("#9f1239"));
    c.poly([cx - 30, cy - 22, cx, cy - roofPeak, cx + 30, cy - 22, cx, cy - 8], hex("#f43f5e"));
  }
  return c;
}

function drawSmokeSprite(variant) {
  const c = new PixelCanvas(16, 16);
  const r = variant === 0 ? 5 : 4;
  c.ellipse(8, 8, r, r - 1, hex("#e2e8f0", 160));
  c.ellipse(7, 7, r - 2, r - 2, hex("#ffffff", 210));
  return c;
}

function drawSparkleSprite() {
  const c = new PixelCanvas(10, 10);
  const col = hex("#cfe3ea", 230);
  c.line(5, 1, 5, 9, col);
  c.line(1, 5, 9, 5, col);
  c.setPx(5, 5, hex("#ffffff"));
  return c;
}

function drawTwinkleSprite() {
  const c = new PixelCanvas(12, 12);
  c.ellipse(6, 6, 4, 4, hex("#fef08a", 150));
  c.ellipse(6, 6, 2, 2, hex("#ffffff", 240));
  return c;
}

function buildDecorationsAtlas() {
  const entries = [
    { key: "starlight-fountain", canvas: drawLandmarkSprite("starlight-fountain", 2, 2) },
    { key: "stellar-observatory", canvas: drawLandmarkSprite("stellar-observatory", 3, 3) },
    { key: "monument-spire", canvas: drawLandmarkSprite("monument-spire", 3, 3) },
    { key: "grand-citadel", canvas: drawLandmarkSprite("grand-citadel", 4, 4) },
    { key: "town-plaza", canvas: drawCommunitySprite("town-plaza", 3, 2) },
    { key: "market-stall", canvas: drawCommunitySprite("market-stall", 2, 2) },
    { key: "guild-hall", canvas: drawCommunitySprite("guild-hall", 3, 3) },
    { key: "grand-amphitheater", canvas: drawCommunitySprite("grand-amphitheater", 4, 3) },
    { key: "smoke-0", canvas: drawSmokeSprite(0) },
    { key: "smoke-1", canvas: drawSmokeSprite(1) },
    { key: "sparkle-0", canvas: drawSparkleSprite() },
    { key: "twinkle-0", canvas: drawTwinkleSprite() },
  ];
  packAtlas("decorations", "decorations", entries);
}

buildTerrainAtlas();
buildTreesAtlas();
buildBuildingsAtlas();
buildDecorationsAtlas();
