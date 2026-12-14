import { COUNTRIES, type CountryId, type PropKind, type ZoneTheme } from './board.ts';

export const SQ = 0.72;
export const BASE_YAW = 0.22;

export function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash2(x: number, y: number, seed = 1337): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function packHex(hex: string): number {
  return parseInt(hex.slice(1), 16) >>> 0;
}

export function speck(palette: Array<[string, number]>, rand: () => number): () => number {
  const entries = palette.map(([h, w]) => [packHex(h), w] as const);
  const total = entries.reduce((acc, [, w]) => acc + w, 0);
  return () => {
    let r = rand() * total;
    for (const [col, w] of entries) {
      r -= w;
      if (r <= 0) return col;
    }
    return entries[entries.length - 1][0];
  };
}

export type VoxFlag = 0 | 1 | 2 | 3;

export class Vox {
  readonly sx: number;
  readonly sy: number;
  readonly sz: number;
  readonly col: Uint32Array;
  readonly flg: Uint8Array;

  constructor(sx: number, sy: number, sz: number) {
    this.sx = sx;
    this.sy = sy;
    this.sz = sz;
    const len = sx * sy * sz;
    this.col = new Uint32Array(len);
    this.flg = new Uint8Array(len);
  }

  private idx(x: number, y: number, z: number): number {
    return x + this.sx * (y + this.sy * z);
  }

  inBounds(x: number, y: number, z: number): boolean {
    return x >= 0 && x < this.sx && y >= 0 && y < this.sy && z >= 0 && z < this.sz;
  }

  getFlag(x: number, y: number, z: number): number {
    return this.inBounds(x, y, z) ? this.flg[this.idx(x, y, z)] : 0;
  }

  set(x: number, y: number, z: number, color: number | (() => number), flag: VoxFlag = 1): void {
    if (!this.inBounds(x, y, z)) return;
    const i = this.idx(x, y, z);
    this.flg[i] = flag;
    this.col[i] = flag === 0 ? 0 : typeof color === 'function' ? color() : color;
  }

  box(
    x0: number,
    y0: number,
    z0: number,
    w: number,
    d: number,
    h: number,
    color: number | (() => number),
    flag: VoxFlag = 1,
  ): this {
    for (let z = z0; z < z0 + h; z++) {
      for (let y = y0; y < y0 + d; y++) {
        for (let x = x0; x < x0 + w; x++) {
          this.set(x, y, z, color, flag);
        }
      }
    }
    return this;
  }

  cut(x0: number, y0: number, z0: number, w: number, d: number, h: number): this {
    return this.box(x0, y0, z0, w, d, h, 0, 0);
  }

  ell(
    cx: number,
    cy: number,
    cz: number,
    rx: number,
    ry: number,
    rz: number,
    color: number | (() => number),
    flag: VoxFlag = 1,
  ): this {
    const x0 = Math.floor(cx - rx);
    const x1 = Math.ceil(cx + rx);
    const y0 = Math.floor(cy - ry);
    const y1 = Math.ceil(cy + ry);
    const z0 = Math.floor(cz - rz);
    const z1 = Math.ceil(cz + rz);
    for (let z = z0; z <= z1; z++) {
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const dx = (x - cx) / rx;
          const dy = (y - cy) / ry;
          const dz = (z - cz) / rz;
          if (dx * dx + dy * dy + dz * dz <= 1) {
            this.set(x, y, z, color, flag);
          }
        }
      }
    }
    return this;
  }

  cyl(
    cx: number,
    cy: number,
    z0: number,
    h: number,
    radius: number | ((t: number) => number),
    color: number | (() => number),
    flag: VoxFlag = 1,
  ): this {
    for (let dz = 0; dz < h; dz++) {
      const t = h <= 1 ? 0 : dz / (h - 1);
      const r = typeof radius === 'function' ? radius(t) : radius;
      if (r <= 0) continue;
      const x0 = Math.floor(cx - r);
      const x1 = Math.ceil(cx + r);
      const y0 = Math.floor(cy - r);
      const y1 = Math.ceil(cy + r);
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const dx = x - cx;
          const dy = y - cy;
          if (dx * dx + dy * dy <= r * r) {
            this.set(x, y, z0 + dz, color, flag);
          }
        }
      }
    }
    return this;
  }
}

export type BakedAngle = {
  body: HTMLCanvasElement;
  shadow: HTMLCanvasElement;
  glow: HTMLCanvasElement | null;
  ax: number;
  ay: number;
  sax: number;
  say: number;
};

export type VoxelModel = {
  sx: number;
  sy: number;
  sz: number;
  strip: HTMLCanvasElement;
  glowStrip: HTMLCanvasElement | null;
  silStrip: HTMLCanvasElement;
  soft: boolean;
  hasGlow: boolean;
  cardinal: BakedAngle[];
};

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, w);
  c.height = Math.max(1, h);
  return c;
}

export function toModel(vox: Vox, grain = 0.04, soft = false): VoxelModel {
  const { sx, sy, sz } = vox;
  const strip = makeCanvas(sx * sz, sy);
  const sCtx = strip.getContext('2d')!;
  const img = sCtx.createImageData(sx * sz, sy);
  const data = img.data;

  const silStrip = makeCanvas(sx * sz, sy);
  const silCtx = silStrip.getContext('2d')!;
  const silImg = silCtx.createImageData(sx * sz, sy);
  const silData = silImg.data;

  let hasGlow = false;
  const glowImg = sCtx.createImageData(sx * sz, sy);
  const glowData = glowImg.data;

  const rand = mulberry32(sx * 73 + sy * 151 + sz * 313);
  const lx = -0.55;
  const ly = -0.83;

  for (let z = 0; z < sz; z++) {
    for (let y = 0; y < sy; y++) {
      for (let x = 0; x < sx; x++) {
        const vi = x + sx * (y + sy * z);
        const f = vox.flg[vi];
        if (f === 0) continue;

        const c = vox.col[vi];
        let r = (c >> 16) & 255;
        let g = (c >> 8) & 255;
        let b = c & 255;

        if (f === 1) {
          const topOpen = vox.getFlag(x, y, z + 1) === 0;
          let shade = 1.0;
          if (topOpen) {
            let occluded = false;
            for (let dz = 1; dz <= 3 && !occluded; dz++) {
              if (
                vox.getFlag(x - 1, y, z + dz) > 0 ||
                vox.getFlag(x, y - 1, z + dz) > 0 ||
                vox.getFlag(x + 1, y, z + dz) > 0 ||
                vox.getFlag(x, y + 1, z + dz) > 0
              ) {
                occluded = true;
              }
            }
            shade = occluded ? 0.86 : 1.0;
          } else {
            let nx = 0;
            let ny = 0;
            if (vox.getFlag(x - 1, y, z) === 0) nx -= 1;
            if (vox.getFlag(x + 1, y, z) === 0) nx += 1;
            if (vox.getFlag(x, y - 1, z) === 0) ny -= 1;
            if (vox.getFlag(x, y + 1, z) === 0) ny += 1;
            const len = Math.hypot(nx, ny) || 1;
            const dot = (nx / len) * lx + (ny / len) * ly;
            shade = 0.74 + dot * 0.15;
          }
          shade += (rand() - 0.5) * 2 * grain;
          r = Math.max(0, Math.min(255, Math.round(r * shade)));
          g = Math.max(0, Math.min(255, Math.round(g * shade)));
          b = Math.max(0, Math.min(255, Math.round(b * shade)));
        }

        const px = z * sx + x;
        const pi = (y * (sx * sz) + px) * 4;
        data[pi] = r;
        data[pi + 1] = g;
        data[pi + 2] = b;
        data[pi + 3] = 255;

        silData[pi] = 10;
        silData[pi + 1] = 10;
        silData[pi + 2] = 18;
        silData[pi + 3] = 255;

        if (f === 2) {
          hasGlow = true;
          glowData[pi] = r;
          glowData[pi + 1] = g;
          glowData[pi + 2] = b;
          glowData[pi + 3] = 255;
        }
      }
    }
  }

  sCtx.putImageData(img, 0, 0);
  silCtx.putImageData(silImg, 0, 0);

  let glowStrip: HTMLCanvasElement | null = null;
  if (hasGlow) {
    glowStrip = makeCanvas(sx * sz, sy);
    glowStrip.getContext('2d')!.putImageData(glowImg, 0, 0);
  }

  // shortcut: bake 4 cardinal resting angles instead of 96-angle atlas, upgrade to 32 angles only if free camera orbit is added
  const model: VoxelModel = { sx, sy, sz, strip, glowStrip, silStrip, soft, hasGlow, cardinal: [] };
  model.cardinal = [0, 1, 2, 3].map((q) => bakeAngle(model, BASE_YAW + q * (Math.PI / 2)));
  return model;
}

function hardenAndOutline(canvas: HTMLCanvasElement, soft: boolean): void {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const solid = new Uint8Array(w * h);

  for (let i = 0; i < w * h; i++) {
    if (d[i * 4 + 3] >= 110) {
      d[i * 4 + 3] = 255;
      solid[i] = 1;
    } else {
      d[i * 4 + 3] = 0;
    }
  }

  const outAlpha = soft ? 125 : 220;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (solid[i]) continue;
      if (solid[i - 1] || solid[i + 1] || solid[i - w] || solid[i + w]) {
        const pi = i * 4;
        d[pi] = 22;
        d[pi + 1] = 20;
        d[pi + 2] = 34;
        d[pi + 3] = outAlpha;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

export function bakeAngle(m: VoxelModel, angle: number): BakedAngle {
  const diag = Math.ceil(Math.hypot(m.sx, m.sy)) + 6;
  const bw = diag;
  const bh = Math.ceil(diag * SQ) + m.sz + 6;
  const ax = Math.floor(bw / 2);
  const ay = bh - 4;

  const body = makeCanvas(bw, bh);
  const bCtx = body.getContext('2d')!;
  bCtx.imageSmoothingEnabled = false;

  for (let z = 0; z < m.sz; z++) {
    bCtx.save();
    bCtx.translate(ax, ay - z);
    bCtx.scale(1, SQ);
    bCtx.rotate(angle);
    bCtx.drawImage(m.strip, z * m.sx, 0, m.sx, m.sy, -m.sx / 2, -m.sy / 2, m.sx, m.sy);
    bCtx.restore();
  }
  hardenAndOutline(body, m.soft);

  const sw = diag + Math.ceil(m.sz * 0.7) + 6;
  const sh = Math.ceil(diag * SQ) + Math.ceil(m.sz * 0.45) + 6;
  const sax = Math.floor(diag / 2) + 2;
  const say = Math.floor((diag * SQ) / 2) + 3;
  const shadow = makeCanvas(sw, sh);
  const shCtx = shadow.getContext('2d')!;
  shCtx.imageSmoothingEnabled = false;

  for (let z = 0; z < m.sz; z++) {
    shCtx.save();
    shCtx.translate(sax + z * 0.55, say + z * 0.3);
    shCtx.scale(1, SQ);
    shCtx.rotate(angle);
    shCtx.drawImage(m.silStrip, z * m.sx, 0, m.sx, m.sy, -m.sx / 2, -m.sy / 2, m.sx, m.sy);
    shCtx.restore();
  }

  let glow: HTMLCanvasElement | null = null;
  if (m.glowStrip) {
    glow = makeCanvas(bw, bh);
    const gCtx = glow.getContext('2d')!;
    gCtx.imageSmoothingEnabled = false;
    for (let z = 0; z < m.sz; z++) {
      gCtx.save();
      gCtx.translate(ax, ay - z);
      gCtx.scale(1, SQ);
      gCtx.rotate(angle);
      gCtx.drawImage(m.glowStrip, z * m.sx, 0, m.sx, m.sy, -m.sx / 2, -m.sy / 2, m.sx, m.sy);
      gCtx.restore();
    }
  }

  return { body, shadow, glow, ax, ay, sax, say };
}

export type LiveStackOpts = {
  zLift?: number;
  spread?: number;
  pitch?: number;
  roll?: number;
  maxSlices?: number;
  shadowAlpha?: number;
  glowPass?: boolean;
  scale?: number;
  sq?: number;
  sliceStep?: number;
};

export function drawStackLive(
  ctx: CanvasRenderingContext2D,
  m: VoxelModel,
  sx: number,
  sy: number,
  angle: number,
  opts: LiveStackOpts = {},
): void {
  const sc = opts.scale ?? 1;
  const sq = opts.sq ?? SQ;
  const step = Math.max(1, opts.sliceStep ?? 1);
  const zLift = (opts.zLift ?? 0) * sc;
  const spread = (opts.spread ?? 1) * sc;
  const pitch = (opts.pitch ?? 0) * sc;
  const roll = (opts.roll ?? 0) * sc;
  const slices = Math.max(1, Math.min(m.sz, opts.maxSlices ?? m.sz));
  const shadowAlpha = opts.shadowAlpha ?? 0.26;

  if (opts.glowPass) {
    if (!m.glowStrip) return;
    for (let z = 0; z < slices; z += step) {
      ctx.save();
      ctx.translate(sx + z * roll, sy - zLift - z * spread + z * pitch);
      ctx.scale(sc, sq * sc);
      ctx.rotate(angle);
      ctx.drawImage(m.glowStrip, z * m.sx, 0, m.sx, m.sy, -m.sx / 2, -m.sy / 2, m.sx, m.sy);
      ctx.restore();
    }
    return;
  }

  if (shadowAlpha > 0) {
    ctx.save();
    ctx.globalAlpha *= shadowAlpha;
    for (let z = 0; z < slices; z += 2) {
      ctx.save();
      ctx.translate(sx + (z * sc + zLift) * 0.55, sy + (z * sc + zLift) * 0.3);
      ctx.scale(sc, sq * sc);
      ctx.rotate(angle);
      ctx.drawImage(m.silStrip, z * m.sx, 0, m.sx, m.sy, -m.sx / 2, -m.sy / 2, m.sx, m.sy);
      ctx.restore();
    }
    ctx.restore();
  }

  for (let z = 0; z < slices; z += step) {
    ctx.save();
    ctx.translate(sx + z * roll, sy - zLift - z * spread + z * pitch);
    ctx.scale(sc, sq * sc);
    ctx.rotate(angle);
    ctx.drawImage(m.strip, z * m.sx, 0, m.sx, m.sy, -m.sx / 2, -m.sy / 2, m.sx, m.sy);
    ctx.restore();
  }
}

export type Catalog = {
  tokens: VoxelModel[]; // 6 distinct vehicles
  station: VoxelModel;
  utility: VoxelModel;
  lamp: VoxelModel;
  spectator: [VoxelModel, VoxelModel];
  props: Record<PropKind, VoxelModel>;
  housesFor: (countryId: CountryId) => VoxelModel[][];
};

function buildToken(kind: number): VoxelModel {
  const v = new Vox(10, 12, 10);
  const wheel = packHex('#1b1d26');
  const chrome = packHex('#dfe5ed');
  const lamp = packHex('#fff1a8');

  if (kind === 0) {
    // Slot 0: Hot-orange Rally Scooter
    const body = packHex('#ff5a1f');
    const cream = packHex('#f3f0e6');
    v.box(4, 1, 0, 2, 3, 3, wheel);
    v.box(4, 8, 0, 2, 3, 3, wheel);
    v.box(3, 2, 2, 4, 7, 3, body);
    v.box(3, 8, 4, 4, 2, 4, body);
    v.box(2, 8, 7, 6, 1, 1, chrome);
    v.box(3, 3, 5, 4, 3, 1, cream);
    v.set(4, 10, 6, lamp, 2);
    v.set(5, 10, 6, lamp, 2);
  } else if (kind === 1) {
    // Slot 1: Golden Xích Lô
    const gold = packHex('#ffd23f');
    const hood = packHex('#b8332a');
    v.box(1, 5, 0, 2, 4, 3, wheel);
    v.box(7, 5, 0, 2, 4, 3, wheel);
    v.box(4, 1, 0, 2, 3, 3, wheel);
    v.box(2, 4, 2, 6, 6, 3, gold);
    v.box(2, 4, 5, 6, 3, 4, hood);
    v.box(3, 2, 3, 4, 3, 3, gold);
    v.set(4, 10, 4, lamp, 2);
    v.set(5, 10, 4, lamp, 2);
  } else if (kind === 2) {
    // Slot 2: Emerald Bike
    const green = packHex('#46d98a');
    const seat = packHex('#2b2f3c');
    v.box(4, 1, 0, 2, 3, 3, wheel);
    v.box(4, 8, 0, 2, 3, 3, wheel);
    v.box(3, 2, 2, 4, 8, 3, green);
    v.box(3, 3, 5, 4, 4, 2, seat);
    v.box(2, 8, 6, 6, 1, 2, chrome);
    v.set(4, 10, 6, lamp, 2);
    v.set(5, 10, 6, lamp, 2);
  } else if (kind === 3) {
    // Slot 3: Cyan Startup Van
    const blue = packHex('#63b3ff');
    const boxCol = packHex('#f3f0e6');
    v.box(1, 2, 0, 2, 3, 2, wheel);
    v.box(7, 2, 0, 2, 3, 2, wheel);
    v.box(1, 7, 0, 2, 3, 2, wheel);
    v.box(7, 7, 0, 2, 3, 2, wheel);
    v.box(2, 1, 2, 6, 6, 6, boxCol);
    v.box(2, 7, 2, 6, 4, 5, blue);
    v.box(3, 10, 4, 4, 1, 2, lamp, 2);
    v.box(3, 4, 8, 4, 2, 1, packHex('#ff5a1f'), 2);
  } else if (kind === 4) {
    // Slot 4: Violet Luxury Sedan
    const violet = packHex('#c084fc');
    const glass = packHex('#252938');
    v.box(1, 2, 0, 2, 3, 2, wheel);
    v.box(7, 2, 0, 2, 3, 2, wheel);
    v.box(1, 8, 0, 2, 3, 2, wheel);
    v.box(7, 8, 0, 2, 3, 2, wheel);
    v.box(2, 1, 2, 6, 10, 3, violet);
    v.box(2, 3, 5, 6, 5, 2, glass);
    v.box(3, 3, 7, 4, 5, 1, violet);
    v.set(2, 11, 3, lamp, 2);
    v.set(7, 11, 3, lamp, 2);
  } else {
    // Slot 5: Rose Rally Coupe with Wing
    const rose = packHex('#fb7185');
    const stripe = packHex('#f3f0e6');
    v.box(1, 2, 0, 2, 3, 2, wheel);
    v.box(7, 2, 0, 2, 3, 2, wheel);
    v.box(1, 8, 0, 2, 3, 2, wheel);
    v.box(7, 8, 0, 2, 3, 2, wheel);
    v.box(2, 1, 2, 6, 10, 3, rose);
    v.box(4, 1, 5, 2, 10, 1, stripe);
    v.box(3, 4, 5, 4, 4, 2, rose);
    v.box(1, 1, 6, 8, 2, 1, rose); // rear rally wing
    v.set(2, 11, 3, lamp, 2);
    v.set(7, 11, 3, lamp, 2);
  }
  return toModel(v, 0.03);
}

function buildHouse(zt: ZoneTheme, countryId: CountryId, level: number): VoxelModel {
  const rand = mulberry32(countryId.charCodeAt(0) * 131 + zt.id * 97 + level * 31 + 7);
  const wall = speck(
    [
      [zt.wall[0], 3],
      [zt.wall[1], 5],
      [zt.wall[2], 2],
    ],
    rand,
  );
  const roof = speck(
    [
      [zt.roof[0], 3],
      [zt.roof[1], 5],
      [zt.roof[2], 2],
    ],
    rand,
  );
  const trim = packHex(zt.band[1]);
  const winGlow = packHex('#ffe28a');
  const winDark = packHex('#2b3347');
  const eastAsianEaves = (countryId === 'kr' || countryId === 'jp' || countryId === 'cn') && zt.id < 3;

  if (level === 5) {
    const v = new Vox(14, 14, 25);
    v.box(1, 1, 0, 12, 12, 2, packHex('#444857'));
    v.box(2, 2, 2, 10, 10, 17, wall);
    v.box(1, 1, 10, 12, 12, 1, trim);
    v.box(1, 1, 18, 12, 12, 2, roof);
    if (eastAsianEaves) {
      // Upturned eaves corners
      for (const cx of [0, 13]) {
        for (const cy of [0, 13]) v.set(cx, cy, 20, packHex(zt.roof[2]));
      }
    }
    v.box(3, 3, 20, 8, 8, 3, roof);
    v.box(4, 6, 23, 6, 2, 2, packHex(zt.band[0]), 2);
    v.box(5, 6, 24, 4, 2, 1, winGlow, 2);

    for (let f = 4; f <= 16; f += 3) {
      for (const wx of [4, 7, 9]) {
        const lit = rand() < 0.78;
        v.set(wx, 2, f, lit ? winGlow : winDark, lit ? 2 : 1);
        v.set(wx, 11, f, lit ? winGlow : winDark, lit ? 2 : 1);
        v.set(2, wx, f, lit ? winGlow : winDark, lit ? 2 : 1);
        v.set(11, wx, f, lit ? winGlow : winDark, lit ? 2 : 1);
      }
    }
    return toModel(v, 0.05);
  }

  const bodyH = 4 + level * 3;
  const totalH = bodyH + 5;
  const sz = level >= 3 ? 12 : 10;
  const v = new Vox(sz, sz, totalH);
  const pad = 1;
  const bw = sz - pad * 2;

  v.box(pad, pad, 0, bw, bw, 1, packHex('#3f4352'));
  v.box(pad, pad, 1, bw, bw, bodyH, wall);

  for (let r = 0; r < 3; r++) {
    const rw = bw + 2 - r * 2;
    const ro = pad - 1 + r;
    if (rw > 0) v.box(ro, ro, 1 + bodyH + r, rw, rw, 1, roof);
  }
  if (eastAsianEaves) {
    v.set(0, 0, 2 + bodyH, packHex(zt.roof[2]));
    v.set(sz - 1, 0, 2 + bodyH, packHex(zt.roof[2]));
    v.set(0, sz - 1, 2 + bodyH, packHex(zt.roof[2]));
    v.set(sz - 1, sz - 1, 2 + bodyH, packHex(zt.roof[2]));
  }

  for (let f = 3; f < bodyH; f += 3) {
    for (let wx = pad + 1; wx < pad + bw - 1; wx += 2) {
      const litA = rand() < 0.72;
      const litB = rand() < 0.72;
      v.set(wx, pad, f, litA ? winGlow : winDark, litA ? 2 : 1);
      v.set(wx, pad + bw - 1, f, litB ? winGlow : winDark, litB ? 2 : 1);
      v.set(pad, wx, f, litA ? winGlow : winDark, litA ? 2 : 1);
      v.set(pad + bw - 1, wx, f, litB ? winGlow : winDark, litB ? 2 : 1);
    }
  }
  return toModel(v, 0.05);
}

function buildStation(): VoxelModel {
  const rand = mulberry32(808);
  const v = new Vox(12, 10, 11);
  const roof = speck([['#9e3424', 4], ['#bf4330', 5], ['#d95843', 2]], rand);
  v.box(1, 1, 0, 10, 8, 2, packHex('#737887'));
  v.box(2, 2, 2, 8, 6, 5, packHex('#ebe3d0'));
  v.box(0, 1, 7, 12, 8, 2, roof);
  v.box(4, 3, 9, 4, 4, 2, packHex('#ffd23f'), 2);
  v.set(4, 2, 4, packHex('#ffe28a'), 2);
  v.set(7, 2, 4, packHex('#ffe28a'), 2);
  return toModel(v, 0.04);
}

function buildUtility(): VoxelModel {
  const v = new Vox(10, 10, 14);
  v.box(1, 1, 0, 8, 8, 3, packHex('#586275'));
  v.cyl(4.5, 4.5, 3, 8, 2.8, packHex('#9fb3c8'));
  v.box(3, 3, 11, 4, 4, 2, packHex('#9ee37d'), 2);
  return toModel(v, 0.04);
}

function buildTreeCanopy(seed: number, colors: [string, string, string], trunkHex: string): VoxelModel {
  const rand = mulberry32(seed);
  const leaf = speck([[colors[0], 3], [colors[1], 5], [colors[2], 3]], rand);
  const v = new Vox(12, 12, 16);
  v.cyl(5.5, 5.5, 0, 6, 1.3, packHex(trunkHex));
  v.ell(5.5, 5.5, 10, 4.8, 4.8, 4.2, leaf);
  v.ell(3.5, 6.5, 9, 3.0, 3.0, 2.8, leaf);
  v.ell(7.5, 4.5, 11, 2.8, 2.8, 2.6, leaf);
  return toModel(v, 0.06, true);
}

function buildPine(): VoxelModel {
  const rand = mulberry32(404);
  const leaf = speck([['#1e4a3e', 3], ['#2d6956', 5], ['#458c72', 2]], rand);
  const v = new Vox(10, 10, 18);
  v.cyl(4.5, 4.5, 0, 4, 1.3, packHex('#5e402a'));
  v.cyl(4.5, 4.5, 4, 13, (t) => 4.2 * (1 - t * 0.85), leaf);
  return toModel(v, 0.07, true);
}

function buildPalm(): VoxelModel {
  const rand = mulberry32(505);
  const leaf = speck([['#366929', 3], ['#4f8c39', 5], ['#72b54c', 2]], rand);
  const v = new Vox(11, 11, 15);
  v.cyl(5, 5, 0, 10, 1.1, packHex('#85613e'));
  v.ell(5, 5, 11, 4.6, 4.6, 2.2, leaf);
  v.cut(3, 3, 9, 5, 5, 1);
  return toModel(v, 0.07, true);
}

function buildBamboo(): VoxelModel {
  const rand = mulberry32(512);
  const stalk = speck([['#357a38', 4], ['#4da146', 5], ['#74c45e', 2]], rand);
  const v = new Vox(10, 10, 18);
  for (const [bx, by, bh] of [[3, 3, 15], [6, 4, 17], [4, 7, 13]] as const) {
    v.box(bx, by, 0, 1, 1, bh, stalk);
    v.ell(bx + 0.5, by + 0.5, bh, 2.4, 2.4, 1.6, stalk);
  }
  return toModel(v, 0.05, true);
}

function buildCactus(): VoxelModel {
  const rand = mulberry32(615);
  const green = speck([['#2f6b34', 3], ['#418c44', 5], ['#5cb058', 2]], rand);
  const v = new Vox(11, 9, 15);
  v.box(4, 3, 0, 3, 3, 14, green);
  v.box(1, 4, 5, 3, 2, 2, green);
  v.box(1, 4, 7, 2, 2, 5, green);
  v.box(7, 4, 4, 3, 2, 2, green);
  v.box(8, 4, 6, 2, 2, 4, green);
  return toModel(v, 0.04, true);
}

function buildHut(): VoxelModel {
  const rand = mulberry32(606);
  const thatch = speck([['#8f6b38', 3], ['#b08648', 5], ['#cca05a', 2]], rand);
  const v = new Vox(14, 12, 13);
  for (const [px, py] of [[2, 2], [11, 2], [2, 9], [11, 9]] as const) {
    v.box(px, py, 0, 1, 1, 3, packHex('#593e25'));
  }
  v.box(2, 2, 3, 10, 8, 5, packHex('#c7a777'));
  for (let r = 0; r < 4; r++) {
    v.box(1 + r, 1 + r, 8 + r, 12 - r * 2, 10 - r * 2, 1, thatch);
  }
  v.set(6, 2, 5, packHex('#ffe28a'), 2);
  v.set(7, 2, 5, packHex('#ffe28a'), 2);
  return toModel(v, 0.05);
}

function buildPagodaBridge(): VoxelModel {
  const rand = mulberry32(707);
  const tile = speck([['#633424', 4], ['#7d4330', 4], ['#99553d', 2]], rand);
  const v = new Vox(18, 12, 14);
  v.box(1, 2, 0, 3, 8, 4, packHex('#8c7a65'));
  v.box(14, 2, 0, 3, 8, 4, packHex('#8c7a65'));
  v.box(2, 2, 4, 14, 8, 2, packHex('#c99238'));
  v.box(3, 3, 6, 12, 6, 4, packHex('#e3ab44'));
  v.cut(7, 3, 6, 4, 6, 3);
  v.box(2, 2, 10, 14, 8, 2, tile);
  v.box(5, 3, 12, 8, 6, 2, tile);
  for (const lx of [3, 8, 9, 14]) {
    v.set(lx, 2, 9, packHex('#ff4b24'), 2);
    v.set(lx, 9, 9, packHex('#ff4b24'), 2);
  }
  return toModel(v, 0.05);
}

function buildModernTower(): VoxelModel {
  const rand = mulberry32(909);
  const glass = speck([['#3b5578', 3], ['#4f729e', 5], ['#6d96c7', 2]], rand);
  const v = new Vox(14, 14, 29);
  v.box(2, 2, 0, 10, 10, 13, glass);
  v.box(3, 3, 13, 8, 8, 9, glass);
  v.box(4, 4, 22, 6, 6, 5, glass);
  v.box(6, 6, 27, 2, 2, 2, packHex('#63b3ff'), 2);
  for (let z = 3; z < 25; z += 3) {
    v.set(6, 2, z, packHex('#a6e1ff'), 2);
    v.set(7, 2, z, packHex('#ffe28a'), 2);
    v.set(2, 6, z, packHex('#a6e1ff'), 2);
    v.set(11, 7, z, packHex('#ffe28a'), 2);
  }
  return toModel(v, 0.04);
}

function buildBoat(): VoxelModel {
  const v = new Vox(12, 7, 5);
  v.box(2, 1, 0, 8, 5, 1, packHex('#6e4929'));
  v.box(1, 1, 1, 10, 5, 2, packHex('#8c5e35'));
  v.cut(3, 2, 2, 6, 3, 1);
  v.box(4, 2, 2, 4, 3, 2, packHex('#ccb07a'));
  v.set(10, 3, 3, packHex('#ffd23f'), 2);
  return toModel(v, 0.04);
}

// Japan: Vermilion Shinto Torii Gate
function buildTorii(): VoxelModel {
  const v = new Vox(16, 8, 17);
  const red = packHex('#d92b1e');
  const dark = packHex('#1f1d26');
  v.box(3, 3, 0, 2, 2, 2, dark);
  v.box(11, 3, 0, 2, 2, 2, dark);
  v.box(3, 3, 2, 2, 2, 12, red);
  v.box(11, 3, 2, 2, 2, 12, red);
  v.box(2, 3, 10, 12, 2, 2, red);
  v.box(1, 2, 13, 14, 4, 2, red);
  v.box(0, 2, 15, 16, 4, 1, dark);
  v.set(0, 3, 16, dark);
  v.set(15, 3, 16, dark);
  v.set(7, 3, 11, packHex('#ffd23f'), 2);
  v.set(8, 3, 11, packHex('#ffd23f'), 2);
  return toModel(v, 0.03);
}

// Japan: Snow-capped Mount Fuji
function buildFuji(): VoxelModel {
  const rand = mulberry32(3776);
  const slope = speck([['#2d4663', 3], ['#3d5c80', 5], ['#52769e', 2]], rand);
  const snow = speck([['#dce6f2', 3], ['#eef4fc', 5], ['#ffffff', 3]], rand);
  const v = new Vox(22, 22, 18);
  v.cyl(10.5, 10.5, 0, 11, (t) => 10.2 - t * 4.8, slope);
  v.cyl(10.5, 10.5, 11, 6, (t) => 5.2 - t * 2.5, snow);
  v.cut(9, 9, 16, 3, 3, 1);
  return toModel(v, 0.05);
}

// Japan: Red & White Tokyo Tower
function buildTokyoTower(): VoxelModel {
  const v = new Vox(14, 14, 29);
  const red = packHex('#e02b24');
  const white = packHex('#f3f0e6');
  const glow = packHex('#ffe28a');
  // 4 legs
  for (let z = 0; z < 8; z++) {
    const inset = Math.floor(z / 3);
    const col = z < 5 ? red : white;
    v.box(1 + inset, 1 + inset, z, 2, 2, 1, col);
    v.box(11 - inset, 1 + inset, z, 2, 2, 1, col);
    v.box(1 + inset, 11 - inset, z, 2, 2, 1, col);
    v.box(11 - inset, 11 - inset, z, 2, 2, 1, col);
  }
  v.box(3, 3, 8, 8, 8, 3, white);
  v.box(3, 3, 9, 8, 8, 1, glow, 2);
  for (let z = 11; z < 23; z++) {
    const col = ((z >> 1) & 1) === 0 ? red : white;
    const w = z < 17 ? 4 : 2;
    const o = Math.floor((14 - w) / 2);
    v.box(o, o, z, w, w, 1, col);
  }
  v.box(5, 5, 18, 4, 4, 2, glow, 2);
  v.box(6, 6, 23, 2, 2, 5, red);
  v.box(6, 6, 28, 2, 2, 1, packHex('#ff4b24'), 2);
  return toModel(v, 0.03);
}

// Korea: Curved-roof Hanok Pavilion
function buildHanok(): VoxelModel {
  const rand = mulberry32(820);
  const slate = speck([['#232b38', 4], ['#313d4f', 5], ['#46566e', 2]], rand);
  const v = new Vox(16, 14, 15);
  v.box(1, 1, 0, 14, 12, 2, packHex('#8c857b'));
  v.box(3, 3, 2, 10, 8, 6, packHex('#d9c4a3'));
  v.box(5, 3, 3, 2, 1, 4, packHex('#ffe28a'), 2);
  v.box(9, 3, 3, 2, 1, 4, packHex('#ffe28a'), 2);
  for (let r = 0; r < 4; r++) {
    v.box(r, r, 8 + r, 16 - r * 2, 14 - r * 2, 1, slate);
  }
  v.box(4, 6, 12, 8, 2, 2, slate);
  // Upturned eaves
  for (const [ex, ey] of [[0, 0], [15, 0], [0, 13], [15, 13]] as const) {
    v.set(ex, ey, 9, packHex('#546885'));
  }
  return toModel(v, 0.04);
}

// Korea: Namsan Seoul Tower
function buildNamsanTower(): VoxelModel {
  const v = new Vox(12, 12, 29);
  v.box(2, 2, 0, 8, 8, 4, packHex('#4c5466'));
  v.cyl(5.5, 5.5, 4, 13, 1.8, packHex('#e6ebf2'));
  v.cyl(5.5, 5.5, 17, 4, 3.6, packHex('#3b4866'));
  v.cyl(5.5, 5.5, 18, 2, 3.7, packHex('#ff4da6'), 2);
  v.cyl(5.5, 5.5, 21, 3, 2.2, packHex('#63b3ff'), 2);
  v.box(5, 5, 24, 2, 2, 5, packHex('#dfe6f0'));
  return toModel(v, 0.03);
}

// Korea: Jeju Volcanic Dol Hareubang Statue
function buildDolHareubang(): VoxelModel {
  const rand = mulberry32(990);
  const basalt = speck([['#33353d', 4], ['#474a54', 5], ['#5d616e', 2]], rand);
  const v = new Vox(10, 10, 15);
  v.cyl(4.5, 4.5, 0, 10, 3.2, basalt);
  v.cyl(4.5, 4.5, 10, 3, 3.6, basalt);
  v.cyl(4.5, 4.5, 12, 3, 2.4, basalt);
  v.set(3, 1, 9, packHex('#8a8e9c'));
  v.set(6, 1, 9, packHex('#8a8e9c'));
  return toModel(v, 0.07);
}

// USA: Statue of Liberty with Glowing Torch
function buildLiberty(): VoxelModel {
  const rand = mulberry32(1776);
  const stone = speck([['#7d786d', 3], ['#999386', 5], ['#b5ae9e', 2]], rand);
  const copper = speck([['#3d8c7e', 3], ['#53ad9d', 5], ['#72ccb9', 2]], rand);
  const v = new Vox(14, 14, 28);
  v.box(2, 2, 0, 10, 10, 4, stone);
  v.box(3, 3, 4, 8, 8, 5, stone);
  v.cyl(6.5, 6.5, 9, 11, (t) => 3.2 - t * 0.9, copper);
  v.ell(6.5, 6.5, 21, 2.1, 2.1, 2.1, copper);
  // Crown rays
  v.box(4, 5, 23, 6, 3, 1, copper);
  // Raised torch arm & glowing flame
  v.box(9, 6, 18, 2, 2, 7, copper);
  v.box(9, 6, 25, 2, 2, 3, packHex('#ffd23f'), 2);
  v.set(9, 6, 27, packHex('#ff5a1f'), 2);
  return toModel(v, 0.04);
}

// USA: Layered Red Canyon Mesa
function buildCanyonMesa(): VoxelModel {
  const rand = mulberry32(660);
  const redA = speck([['#78311e', 4], ['#943e27', 5], ['#b04e33', 2]], rand);
  const redB = speck([['#b85c38', 4], ['#d17147', 5], ['#e68a5c', 2]], rand);
  const v = new Vox(18, 14, 16);
  v.cyl(8.5, 6.5, 0, 6, 7.2, redA);
  v.cyl(8.5, 6.5, 6, 4, 5.8, redB);
  v.cyl(7.5, 6.5, 10, 5, 4.3, redA);
  v.cyl(12.5, 7.5, 6, 7, 2.8, redB);
  return toModel(v, 0.06);
}

// USA: Golden Gate Suspension Span
function buildGoldenBridge(): VoxelModel {
  const v = new Vox(20, 10, 19);
  const intlOrange = packHex('#d94126');
  const road = packHex('#444854');
  v.box(0, 3, 4, 20, 4, 2, road);
  v.box(4, 2, 0, 2, 6, 18, intlOrange);
  v.box(14, 2, 0, 2, 6, 18, intlOrange);
  // Cables
  for (let x = 0; x < 20; x++) {
    const dist = Math.min(Math.abs(x - 4.5), Math.abs(x - 14.5));
    const cz = Math.min(17, Math.round(7 + dist * 1.4));
    v.set(x, 2, cz, intlOrange);
    v.set(x, 7, cz, intlOrange);
    if (x % 4 === 0) v.set(x, 4, 6, packHex('#ffe28a'), 2);
  }
  return toModel(v, 0.03);
}

// China: 5-Tier Classical Pagoda
function buildPagoda5(): VoxelModel {
  const rand = mulberry32(888);
  const roof = speck([['#8c261d', 3], ['#b03227', 5], ['#d14336', 2]], rand);
  const gold = packHex('#ffd23f');
  const v = new Vox(16, 16, 26);
  v.box(2, 2, 0, 12, 12, 3, packHex('#8f887d'));
  for (let tier = 0; tier < 4; tier++) {
    const z0 = 3 + tier * 5;
    const w = 10 - tier * 2;
    const o = Math.floor((16 - w) / 2);
    v.box(o, o, z0, w, w, 3, packHex('#e3c598'));
    v.box(o - 1, o - 1, z0 + 3, w + 2, w + 2, 2, roof);
    v.set(o - 1, o - 1, z0 + 2, packHex('#ff4b24'), 2);
    v.set(o + w, o + w, z0 + 2, packHex('#ff4b24'), 2);
  }
  v.box(7, 7, 23, 2, 2, 3, gold, 2);
  return toModel(v, 0.04);
}

// China: Great Wall Watchtower & Battlement
function buildGreatWall(): VoxelModel {
  const rand = mulberry32(1368);
  const brick = speck([['#6e685f', 4], ['#878076', 5], ['#a39b8f', 2]], rand);
  const v = new Vox(18, 12, 16);
  // Wall segment
  v.box(0, 3, 0, 18, 6, 7, brick);
  for (let x = 0; x < 18; x += 2) {
    v.set(x, 3, 7, brick);
    v.set(x, 8, 7, brick);
  }
  // Watchtower in center
  v.box(5, 2, 0, 8, 8, 12, brick);
  for (let x = 5; x < 13; x += 2) {
    v.set(x, 2, 12, brick);
    v.set(x, 9, 12, brick);
  }
  v.box(8, 5, 12, 2, 2, 3, packHex('#ff6b1f'), 2); // Signal beacon fire
  return toModel(v, 0.06);
}

// China: Shanghai Oriental Pearl Tower
function buildPearlTower(): VoxelModel {
  const v = new Vox(14, 14, 30);
  const col = packHex('#cfd8e6');
  const pearl = packHex('#ff4081');
  v.box(2, 2, 0, 2, 2, 6, col);
  v.box(10, 2, 0, 2, 2, 6, col);
  v.box(6, 10, 0, 2, 2, 6, col);
  v.cyl(6.5, 6.5, 4, 21, 1.6, col);
  v.ell(6.5, 6.5, 9, 4.0, 4.0, 3.5, pearl);
  v.box(4, 4, 9, 6, 6, 1, packHex('#ff80ab'), 2);
  v.ell(6.5, 6.5, 19, 2.9, 2.9, 2.6, pearl);
  v.box(5, 5, 19, 4, 4, 1, packHex('#ff80ab'), 2);
  v.box(6, 6, 25, 2, 2, 5, packHex('#ffde00'), 2);
  return toModel(v, 0.03);
}

function buildLamp(): VoxelModel {
  const v = new Vox(5, 5, 12);
  v.box(2, 2, 0, 1, 1, 9, packHex('#363b4a'));
  v.box(1, 1, 9, 3, 3, 2, packHex('#ffe494'), 2);
  return toModel(v, 0.02);
}

function buildSpectator(cheering: boolean): VoxelModel {
  const v = new Vox(5, 5, 8);
  v.box(1, 2, 0, 1, 1, 2, packHex('#2b3040'));
  v.box(3, 2, 0, 1, 1, 2, packHex('#2b3040'));
  v.box(1, 2, 2, 3, 1, 3, packHex('#ff5a1f'));
  v.box(2, 2, 5, 1, 1, 2, packHex('#f2c6a0'));
  if (cheering) {
    v.box(0, 2, 4, 1, 1, 3, packHex('#ff5a1f'));
    v.box(4, 2, 4, 1, 1, 3, packHex('#ff5a1f'));
  } else {
    v.box(0, 2, 2, 1, 1, 2, packHex('#ff5a1f'));
    v.box(4, 2, 2, 1, 1, 2, packHex('#ff5a1f'));
  }
  return toModel(v, 0.02);
}

export function createCatalog(): Catalog {
  const houseCache = new Map<CountryId, VoxelModel[][]>();

  const props: Record<PropKind, VoxelModel> = {
    pine: buildPine(),
    palm: buildPalm(),
    sakura: buildTreeCanopy(303, ['#d96b94', '#ff99be', '#ffd1e1'], '#5c3d36'),
    maple: buildTreeCanopy(409, ['#a6261b', '#db4625', '#f58426'], '#4f3526'),
    bamboo: buildBamboo(),
    cactus: buildCactus(),
    hut: buildHut(),
    pagodaBridge: buildPagodaBridge(),
    tower: buildModernTower(),
    boat: buildBoat(),
    torii: buildTorii(),
    fuji: buildFuji(),
    tokyoTower: buildTokyoTower(),
    hanok: buildHanok(),
    namsanTower: buildNamsanTower(),
    dolHareubang: buildDolHareubang(),
    liberty: buildLiberty(),
    canyonMesa: buildCanyonMesa(),
    goldenBridge: buildGoldenBridge(),
    pagoda5: buildPagoda5(),
    greatWall: buildGreatWall(),
    pearlTower: buildPearlTower(),
  };

  return {
    tokens: [0, 1, 2, 3, 4, 5].map(buildToken),
    station: buildStation(),
    utility: buildUtility(),
    lamp: buildLamp(),
    spectator: [buildSpectator(false), buildSpectator(true)],
    props,
    housesFor(countryId: CountryId): VoxelModel[][] {
      const hit = houseCache.get(countryId);
      if (hit) return hit;
      const pack = COUNTRIES[countryId];
      const built = pack.zones.map((zt) => [1, 2, 3, 4, 5].map((lvl) => buildHouse(zt, countryId, lvl)));
      houseCache.set(countryId, built);
      return built;
    },
  };
}
