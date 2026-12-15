import { COUNTRIES, type CountryId, type PropKind, type ZoneTheme } from './board.ts';

export const SQ = 0.72;
export const BASE_YAW = 0.22;

const SLICE_SCALE = 2; // 2x texel density per slice with smooth corner chamfering
const BAKE_RES = 2.4; // Supersampled 2.5D miniature sprite resolution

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
  ax: number; // in world units (already divided by res)
  ay: number;
  sax: number;
  say: number;
  res: number;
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
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
}

export function toModel(vox: Vox, grain = 0.04, soft = false): VoxelModel {
  const { sx, sy, sz } = vox;
  const sw = sx * SLICE_SCALE;
  const sh = sy * SLICE_SCALE;
  const strip = makeCanvas(sw * sz, sh);
  const sCtx = strip.getContext('2d')!;

  const silStrip = makeCanvas(sw * sz, sh);
  const silCtx = silStrip.getContext('2d')!;
  silCtx.fillStyle = '#0a0c14';

  let hasGlow = false;
  const glowCanvas = makeCanvas(sw * sz, sh);
  const gCtx = glowCanvas.getContext('2d')!;

  const rand = mulberry32(sx * 73 + sy * 151 + sz * 313);
  const lx = -0.58;
  const ly = -0.78;

  for (let z = 0; z < sz; z++) {
    const heightGrad = 0.93 + (z / Math.max(1, sz - 1)) * 0.12;
    const sliceX0 = z * sw;

    for (let y = 0; y < sy; y++) {
      for (let x = 0; x < sx; x++) {
        const vi = x + sx * (y + sy * z);
        const f = vox.flg[vi];
        if (f === 0) continue;

        const c = vox.col[vi];
        let r = (c >> 16) & 255;
        let g = (c >> 8) & 255;
        let b = c & 255;

        const openL = vox.getFlag(x - 1, y, z) === 0;
        const openR = vox.getFlag(x + 1, y, z) === 0;
        const openU = vox.getFlag(x, y - 1, z) === 0;
        const openD = vox.getFlag(x, y + 1, z) === 0;

        if (f === 1) {
          const topOpen = vox.getFlag(x, y, z + 1) === 0;
          let shade = 1.0;

          // Smooth ambient occlusion from surrounding upper & adjacent neighbors
          let occ = 0;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dy === 0) continue;
              if (vox.getFlag(x + dx, y + dy, z + 1) > 0) occ += 1;
              if (z === 0) occ += 0.35;
            }
          }
          const ao = Math.max(0.76, 1 - occ * 0.032);

          if (topOpen) {
            // Subtle warm sunlight boost on open tops + rim highlight on sun-facing edges
            const sunEdge = (openL ? 0.04 : 0) + (openU ? 0.04 : 0) - (openR ? 0.02 : 0) - (openD ? 0.02 : 0);
            shade = (1.03 + sunEdge) * ao * heightGrad;
          } else {
            let nx = 0;
            let ny = 0;
            if (openL) nx -= 1;
            if (openR) nx += 1;
            if (openU) ny -= 1;
            if (openD) ny += 1;
            const len = Math.hypot(nx, ny) || 1;
            const dot = (nx / len) * lx + (ny / len) * ly;
            shade = (0.76 + dot * 0.18) * ao * heightGrad;
          }
          // Subtle material micro-variation (70% smoother than raw pixel speckle)
          shade += (rand() - 0.5) * grain * 0.65;
          r = Math.max(0, Math.min(255, Math.round(r * shade + (topOpen ? 4 : 0))));
          g = Math.max(0, Math.min(255, Math.round(g * shade + (topOpen ? 3 : 0))));
          b = Math.max(0, Math.min(255, Math.round(b * shade)));
        }

        const px = sliceX0 + x * SLICE_SCALE;
        const py = y * SLICE_SCALE;

        // Smooth chamfered outer corners so miniatures look sculpted rather than jagged blocks
        const radTL = openL && openU ? 0.85 : 0;
        const radTR = openR && openU ? 0.85 : 0;
        const radBR = openR && openD ? 0.85 : 0;
        const radBL = openL && openD ? 0.85 : 0;

        sCtx.fillStyle = `rgb(${r},${g},${b})`;
        if (radTL || radTR || radBR || radBL) {
          sCtx.beginPath();
          sCtx.roundRect(px, py, SLICE_SCALE + 0.15, SLICE_SCALE + 0.15, [radTL, radTR, radBR, radBL]);
          sCtx.fill();

          silCtx.beginPath();
          silCtx.roundRect(px, py, SLICE_SCALE + 0.15, SLICE_SCALE + 0.15, [radTL, radTR, radBR, radBL]);
          silCtx.fill();
        } else {
          sCtx.fillRect(px, py, SLICE_SCALE + 0.2, SLICE_SCALE + 0.2);
          silCtx.fillRect(px, py, SLICE_SCALE + 0.2, SLICE_SCALE + 0.2);
        }

        if (f === 2) {
          hasGlow = true;
          gCtx.fillStyle = `rgb(${r},${g},${b})`;
          gCtx.fillRect(px, py, SLICE_SCALE, SLICE_SCALE);
        }
      }
    }
  }

  const glowStrip = hasGlow ? glowCanvas : null;
  const model: VoxelModel = { sx, sy, sz, strip, glowStrip, silStrip, soft, hasGlow, cardinal: [] };
  model.cardinal = [0, 1, 2, 3].map((q) => bakeAngle(model, BASE_YAW + q * (Math.PI / 2)));
  return model;
}

export function bakeAngle(m: VoxelModel, angle: number): BakedAngle {
  const res = BAKE_RES;
  const diag = Math.ceil(Math.hypot(m.sx, m.sy)) + 6;
  const bwWorld = diag;
  const bhWorld = Math.ceil(diag * SQ) + m.sz + 6;
  const axWorld = bwWorld * 0.5;
  const ayWorld = bhWorld - 4;

  const rawBody = makeCanvas(bwWorld * res, bhWorld * res);
  const rCtx = rawBody.getContext('2d')!;
  rCtx.imageSmoothingEnabled = true;
  rCtx.imageSmoothingQuality = 'high';

  const sw = m.sx * SLICE_SCALE;
  const sh = m.sy * SLICE_SCALE;

  // Sub-step each voxel layer (0.5 increments) so vertical walls are silky-smooth 2.5D surfaces
  for (let z = 0; z < m.sz; z += 0.5) {
    const zi = Math.floor(z);
    rCtx.save();
    rCtx.translate(axWorld * res, (ayWorld - z) * res);
    rCtx.scale(res, SQ * res);
    rCtx.rotate(angle);
    rCtx.drawImage(m.strip, zi * sw, 0, sw, sh, -m.sx / 2, -m.sy / 2, m.sx, m.sy);
    rCtx.restore();
  }

  // Composite with a soft miniature ambient-occlusion contour instead of jagged 1px pixel outline
  const body = makeCanvas(rawBody.width, rawBody.height);
  const bCtx = body.getContext('2d')!;
  bCtx.save();
  bCtx.shadowColor = m.soft ? 'rgba(18, 22, 30, 0.34)' : 'rgba(16, 18, 28, 0.58)';
  bCtx.shadowBlur = m.soft ? 1.4 : 1.8;
  bCtx.shadowOffsetY = 0.6;
  bCtx.drawImage(rawBody, 0, 0);
  bCtx.restore();
  bCtx.drawImage(rawBody, 0, 0);

  // Soft Gaussian-feathered tabletop cast shadow
  const swWorld = diag + Math.ceil(m.sz * 0.8) + 10;
  const shWorld = Math.ceil(diag * SQ) + Math.ceil(m.sz * 0.5) + 10;
  const saxWorld = diag * 0.5 + 4;
  const sayWorld = (diag * SQ) * 0.5 + 4;

  const shadow = makeCanvas(swWorld * res, shWorld * res);
  const shCtx = shadow.getContext('2d')!;
  shCtx.imageSmoothingEnabled = true;
  try {
    shCtx.filter = `blur(${(1.6 * res).toFixed(1)}px)`;
  } catch {
    // Fallback if canvas filter unsupported
  }
  for (let z = 0; z < m.sz; z++) {
    shCtx.save();
    shCtx.translate((saxWorld + z * 0.56) * res, (sayWorld + z * 0.31) * res);
    shCtx.scale(res, SQ * res);
    shCtx.rotate(angle);
    shCtx.drawImage(m.silStrip, z * sw, 0, sw, sh, -m.sx / 2, -m.sy / 2, m.sx, m.sy);
    shCtx.restore();
  }

  let glow: HTMLCanvasElement | null = null;
  if (m.glowStrip) {
    glow = makeCanvas(rawBody.width, rawBody.height);
    const gCtx = glow.getContext('2d')!;
    gCtx.imageSmoothingEnabled = true;
    gCtx.shadowColor = 'rgba(255, 196, 92, 0.85)';
    gCtx.shadowBlur = 3.5 * res;
    for (let z = 0; z < m.sz; z++) {
      gCtx.save();
      gCtx.translate(axWorld * res, (ayWorld - z) * res);
      gCtx.scale(res, SQ * res);
      gCtx.rotate(angle);
      gCtx.drawImage(m.glowStrip, z * sw, 0, sw, sh, -m.sx / 2, -m.sy / 2, m.sx, m.sy);
      gCtx.restore();
    }
  }

  return { body, shadow, glow, ax: axWorld, ay: ayWorld, sax: saxWorld, say: sayWorld, res };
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
  const step = opts.sliceStep ?? 0.5;
  const zLift = (opts.zLift ?? 0) * sc;
  const spread = (opts.spread ?? 1) * sc;
  const pitch = (opts.pitch ?? 0) * sc;
  const roll = (opts.roll ?? 0) * sc;
  const slices = Math.max(1, Math.min(m.sz, opts.maxSlices ?? m.sz));
  const shadowAlpha = opts.shadowAlpha ?? 0.26;
  const sw = m.sx * SLICE_SCALE;
  const sh = m.sy * SLICE_SCALE;

  const prevSmooth = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (opts.glowPass) {
    if (!m.glowStrip) {
      ctx.imageSmoothingEnabled = prevSmooth;
      return;
    }
    ctx.save();
    ctx.shadowColor = 'rgba(255, 196, 92, 0.8)';
    ctx.shadowBlur = 4 * sc;
    for (let z = 0; z < slices; z += Math.max(1, step)) {
      const zi = Math.floor(z);
      ctx.save();
      ctx.translate(sx + z * roll, sy - zLift - z * spread + z * pitch);
      ctx.scale(sc, sq * sc);
      ctx.rotate(angle);
      ctx.drawImage(m.glowStrip, zi * sw, 0, sw, sh, -m.sx / 2, -m.sy / 2, m.sx, m.sy);
      ctx.restore();
    }
    ctx.restore();
    ctx.imageSmoothingEnabled = prevSmooth;
    return;
  }

  // Smooth soft radial ground shadow under dynamic live-stacked models
  if (shadowAlpha > 0) {
    const shX = sx + zLift * 0.52 + slices * sc * 0.22;
    const shY = sy + zLift * 0.28 + slices * sc * 0.12;
    const rx = Math.max(3, Math.hypot(m.sx, m.sy) * sc * 0.44);
    const ry = Math.max(2, rx * sq);
    ctx.save();
    const grad = ctx.createRadialGradient(shX, shY, rx * 0.15, shX, shY, rx);
    grad.addColorStop(0, `rgba(10, 12, 20, ${(shadowAlpha * 1.15).toFixed(2)})`);
    grad.addColorStop(0.65, `rgba(10, 12, 20, ${(shadowAlpha * 0.55).toFixed(2)})`);
    grad.addColorStop(1, 'rgba(10, 12, 20, 0)');
    ctx.fillStyle = grad;
    ctx.translate(shX, shY);
    ctx.scale(1, ry / rx);
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  for (let z = 0; z < slices; z += step) {
    const zi = Math.floor(z);
    ctx.save();
    ctx.translate(sx + z * roll, sy - zLift - z * spread + z * pitch);
    ctx.scale(sc, sq * sc);
    ctx.rotate(angle);
    ctx.drawImage(m.strip, zi * sw, 0, sw, sh, -m.sx / 2, -m.sy / 2, m.sx, m.sy);
    ctx.restore();
  }

  ctx.imageSmoothingEnabled = prevSmooth;
}

export type Catalog = {
  tokens: VoxelModel[];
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
    const rose = packHex('#fb7185');
    const stripe = packHex('#f3f0e6');
    v.box(1, 2, 0, 2, 3, 2, wheel);
    v.box(7, 2, 0, 2, 3, 2, wheel);
    v.box(1, 8, 0, 2, 3, 2, wheel);
    v.box(7, 8, 0, 2, 3, 2, wheel);
    v.box(2, 1, 2, 6, 10, 3, rose);
    v.box(4, 1, 5, 2, 10, 1, stripe);
    v.box(3, 4, 5, 4, 4, 2, rose);
    v.box(1, 1, 6, 8, 2, 1, rose);
    v.set(2, 11, 3, lamp, 2);
    v.set(7, 11, 3, lamp, 2);
  }
  return toModel(v, 0.02);
}

function buildHouse(zt: ZoneTheme, countryId: CountryId, level: number): VoxelModel {
  const rand = mulberry32(countryId.charCodeAt(0) * 131 + zt.id * 97 + level * 31 + 7);
  const wall = speck(
    [
      [zt.wall[0], 2],
      [zt.wall[1], 6],
      [zt.wall[2], 2],
    ],
    rand,
  );
  const roof = speck(
    [
      [zt.roof[0], 2],
      [zt.roof[1], 6],
      [zt.roof[2], 2],
    ],
    rand,
  );
  const trim = packHex(zt.band[1]);
  const winGlow = packHex('#ffe494');
  const winDark = packHex('#2b3347');
  const eastAsianEaves = (countryId === 'kr' || countryId === 'jp' || countryId === 'cn') && zt.id < 3;

  if (level === 5) {
    const v = new Vox(14, 14, 25);
    v.box(1, 1, 0, 12, 12, 2, packHex('#444857'));
    v.box(2, 2, 2, 10, 10, 17, wall);
    v.box(1, 1, 10, 12, 12, 1, trim);
    v.box(1, 1, 18, 12, 12, 2, roof);
    if (eastAsianEaves) {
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
    return toModel(v, 0.03);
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
  return toModel(v, 0.03);
}

function buildStation(): VoxelModel {
  const rand = mulberry32(808);
  const v = new Vox(12, 10, 11);
  const roof = speck([['#9e3424', 3], ['#bf4330', 6], ['#d95843', 2]], rand);
  v.box(1, 1, 0, 10, 8, 2, packHex('#737887'));
  v.box(2, 2, 2, 8, 6, 5, packHex('#ebe3d0'));
  v.box(0, 1, 7, 12, 8, 2, roof);
  v.box(4, 3, 9, 4, 4, 2, packHex('#ffd23f'), 2);
  v.set(4, 2, 4, packHex('#ffe28a'), 2);
  v.set(7, 2, 4, packHex('#ffe28a'), 2);
  return toModel(v, 0.03);
}

function buildUtility(): VoxelModel {
  const v = new Vox(10, 10, 14);
  v.box(1, 1, 0, 8, 8, 3, packHex('#586275'));
  v.cyl(4.5, 4.5, 3, 8, 2.8, packHex('#9fb3c8'));
  v.box(3, 3, 11, 4, 4, 2, packHex('#9ee37d'), 2);
  return toModel(v, 0.03);
}

function buildTreeCanopy(seed: number, colors: [string, string, string], trunkHex: string): VoxelModel {
  const rand = mulberry32(seed);
  const leaf = speck([[colors[0], 3], [colors[1], 5], [colors[2], 3]], rand);
  const v = new Vox(12, 12, 16);
  v.cyl(5.5, 5.5, 0, 6, 1.3, packHex(trunkHex));
  v.ell(5.5, 5.5, 10, 4.8, 4.8, 4.2, leaf);
  v.ell(3.5, 6.5, 9, 3.0, 3.0, 2.8, leaf);
  v.ell(7.5, 4.5, 11, 2.8, 2.8, 2.6, leaf);
  return toModel(v, 0.04, true);
}

function buildPine(): VoxelModel {
  const rand = mulberry32(404);
  const leaf = speck([['#1e4a3e', 3], ['#2d6956', 5], ['#458c72', 2]], rand);
  const v = new Vox(10, 10, 18);
  v.cyl(4.5, 4.5, 0, 4, 1.3, packHex('#5e402a'));
  v.cyl(4.5, 4.5, 4, 13, (t) => 4.2 * (1 - t * 0.85), leaf);
  return toModel(v, 0.04, true);
}

function buildPalm(): VoxelModel {
  const rand = mulberry32(505);
  const leaf = speck([['#366929', 3], ['#4f8c39', 5], ['#72b54c', 2]], rand);
  const v = new Vox(11, 11, 15);
  v.cyl(5, 5, 0, 10, 1.1, packHex('#85613e'));
  v.ell(5, 5, 11, 4.6, 4.6, 2.2, leaf);
  v.cut(3, 3, 9, 5, 5, 1);
  return toModel(v, 0.04, true);
}

function buildBamboo(): VoxelModel {
  const rand = mulberry32(512);
  const stalk = speck([['#357a38', 4], ['#4da146', 5], ['#74c45e', 2]], rand);
  const v = new Vox(10, 10, 18);
  for (const [bx, by, bh] of [[3, 3, 15], [6, 4, 17], [4, 7, 13]] as const) {
    v.box(bx, by, 0, 1, 1, bh, stalk);
    v.ell(bx + 0.5, by + 0.5, bh, 2.4, 2.4, 1.6, stalk);
  }
  return toModel(v, 0.04, true);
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
  return toModel(v, 0.03, true);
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
  return toModel(v, 0.03);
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
  return toModel(v, 0.03);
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
  return toModel(v, 0.03);
}

function buildBoat(): VoxelModel {
  const v = new Vox(12, 7, 5);
  v.box(2, 1, 0, 8, 5, 1, packHex('#6e4929'));
  v.box(1, 1, 1, 10, 5, 2, packHex('#8c5e35'));
  v.cut(3, 2, 2, 6, 3, 1);
  v.box(4, 2, 2, 4, 3, 2, packHex('#ccb07a'));
  v.set(10, 3, 3, packHex('#ffd23f'), 2);
  return toModel(v, 0.03);
}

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
  return toModel(v, 0.02);
}

function buildFuji(): VoxelModel {
  const rand = mulberry32(3776);
  const slope = speck([['#2d4663', 2], ['#3d5c80', 6], ['#52769e', 2]], rand);
  const snow = speck([['#e2ecf7', 2], ['#f2f7fd', 6], ['#ffffff', 3]], rand);
  const v = new Vox(22, 22, 18);
  v.cyl(10.5, 10.5, 0, 11, (t) => 10.2 - t * 4.8, slope);
  v.cyl(10.5, 10.5, 11, 6, (t) => 5.2 - t * 2.5, snow);
  v.cut(9, 9, 16, 3, 3, 1);
  return toModel(v, 0.03, true);
}

function buildTokyoTower(): VoxelModel {
  const v = new Vox(14, 14, 29);
  const red = packHex('#e02b24');
  const white = packHex('#f3f0e6');
  const glow = packHex('#ffe28a');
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
  return toModel(v, 0.02);
}

function buildHanok(): VoxelModel {
  const rand = mulberry32(820);
  const slate = speck([['#232b38', 3], ['#313d4f', 6], ['#46566e', 2]], rand);
  const v = new Vox(16, 14, 15);
  v.box(1, 1, 0, 14, 12, 2, packHex('#8c857b'));
  v.box(3, 3, 2, 10, 8, 6, packHex('#d9c4a3'));
  v.box(5, 3, 3, 2, 1, 4, packHex('#ffe28a'), 2);
  v.box(9, 3, 3, 2, 1, 4, packHex('#ffe28a'), 2);
  for (let r = 0; r < 4; r++) {
    v.box(r, r, 8 + r, 16 - r * 2, 14 - r * 2, 1, slate);
  }
  v.box(4, 6, 12, 8, 2, 2, slate);
  for (const [ex, ey] of [[0, 0], [15, 0], [0, 13], [15, 13]] as const) {
    v.set(ex, ey, 9, packHex('#546885'));
  }
  return toModel(v, 0.03);
}

function buildNamsanTower(): VoxelModel {
  const v = new Vox(12, 12, 29);
  v.box(2, 2, 0, 8, 8, 4, packHex('#4c5466'));
  v.cyl(5.5, 5.5, 4, 13, 1.8, packHex('#e6ebf2'));
  v.cyl(5.5, 5.5, 17, 4, 3.6, packHex('#3b4866'));
  v.cyl(5.5, 5.5, 18, 2, 3.7, packHex('#ff4da6'), 2);
  v.cyl(5.5, 5.5, 21, 3, 2.2, packHex('#63b3ff'), 2);
  v.box(5, 5, 24, 2, 2, 5, packHex('#dfe6f0'));
  return toModel(v, 0.02);
}

function buildDolHareubang(): VoxelModel {
  const rand = mulberry32(990);
  const basalt = speck([['#33353d', 3], ['#474a54', 6], ['#5d616e', 2]], rand);
  const v = new Vox(10, 10, 15);
  v.cyl(4.5, 4.5, 0, 10, 3.2, basalt);
  v.cyl(4.5, 4.5, 10, 3, 3.6, basalt);
  v.cyl(4.5, 4.5, 12, 3, 2.4, basalt);
  v.set(3, 1, 9, packHex('#8a8e9c'));
  v.set(6, 1, 9, packHex('#8a8e9c'));
  return toModel(v, 0.04);
}

function buildLiberty(): VoxelModel {
  const rand = mulberry32(1776);
  const stone = speck([['#7d786d', 3], ['#999386', 6], ['#b5ae9e', 2]], rand);
  const copper = speck([['#3d8c7e', 3], ['#53ad9d', 6], ['#72ccb9', 2]], rand);
  const v = new Vox(14, 14, 28);
  v.box(2, 2, 0, 10, 10, 4, stone);
  v.box(3, 3, 4, 8, 8, 5, stone);
  v.cyl(6.5, 6.5, 9, 11, (t) => 3.2 - t * 0.9, copper);
  v.ell(6.5, 6.5, 21, 2.1, 2.1, 2.1, copper);
  v.box(4, 5, 23, 6, 3, 1, copper);
  v.box(9, 6, 18, 2, 2, 7, copper);
  v.box(9, 6, 25, 2, 2, 3, packHex('#ffd23f'), 2);
  v.set(9, 6, 27, packHex('#ff5a1f'), 2);
  return toModel(v, 0.03);
}

function buildCanyonMesa(): VoxelModel {
  const rand = mulberry32(660);
  const redA = speck([['#78311e', 3], ['#943e27', 6], ['#b04e33', 2]], rand);
  const redB = speck([['#b85c38', 3], ['#d17147', 6], ['#e68a5c', 2]], rand);
  const v = new Vox(18, 14, 16);
  v.cyl(8.5, 6.5, 0, 6, 7.2, redA);
  v.cyl(8.5, 6.5, 6, 4, 5.8, redB);
  v.cyl(7.5, 6.5, 10, 5, 4.3, redA);
  v.cyl(12.5, 7.5, 6, 7, 2.8, redB);
  return toModel(v, 0.04, true);
}

function buildGoldenBridge(): VoxelModel {
  const v = new Vox(20, 10, 19);
  const intlOrange = packHex('#d94126');
  const road = packHex('#444854');
  v.box(0, 3, 4, 20, 4, 2, road);
  v.box(4, 2, 0, 2, 6, 18, intlOrange);
  v.box(14, 2, 0, 2, 6, 18, intlOrange);
  for (let x = 0; x < 20; x++) {
    const dist = Math.min(Math.abs(x - 4.5), Math.abs(x - 14.5));
    const cz = Math.min(17, Math.round(7 + dist * 1.4));
    v.set(x, 2, cz, intlOrange);
    v.set(x, 7, cz, intlOrange);
    if (x % 4 === 0) v.set(x, 4, 6, packHex('#ffe28a'), 2);
  }
  return toModel(v, 0.02);
}

function buildPagoda5(): VoxelModel {
  const rand = mulberry32(888);
  const roof = speck([['#8c261d', 3], ['#b03227', 6], ['#d14336', 2]], rand);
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
  return toModel(v, 0.03);
}

function buildGreatWall(): VoxelModel {
  const rand = mulberry32(1368);
  const brick = speck([['#6e685f', 3], ['#878076', 6], ['#a39b8f', 2]], rand);
  const v = new Vox(18, 12, 16);
  v.box(0, 3, 0, 18, 6, 7, brick);
  for (let x = 0; x < 18; x += 2) {
    v.set(x, 3, 7, brick);
    v.set(x, 8, 7, brick);
  }
  v.box(5, 2, 0, 8, 8, 12, brick);
  for (let x = 5; x < 13; x += 2) {
    v.set(x, 2, 12, brick);
    v.set(x, 9, 12, brick);
  }
  v.box(8, 5, 12, 2, 2, 3, packHex('#ff6b1f'), 2);
  return toModel(v, 0.04);
}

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
  return toModel(v, 0.02);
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
