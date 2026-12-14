import {
  COUNTRIES,
  GROUP_META,
  edgeCountsForTotal,
  type CountryId,
  type Tile,
} from './board.ts';
import type { RoadbookItem, State } from './rules.ts';
import {
  BASE_YAW,
  SQ,
  createCatalog,
  drawStackLive,
  hash2,
  hexToRgb,
  type BakedAngle,
  type Catalog,
  type VoxelModel,
} from './vox.ts';

export type TimeMode = 'auto' | 'day' | 'sunset' | 'dusk' | 'night';
export type ViewMode = 'diorama' | 'fpv';

const U = 18;
const SKIRT_PAD = 46; // Generous outer diorama landscape around all 4 sides of the board
const MAX_GAME_PIXELS = 680_000;

export type TileRect = {
  index: number;
  cx: number;
  cy: number;
  w: number;
  h: number;
  edge: number;
  isCorner: boolean;
  bx: number;
  by: number;
};

export function buildTileRects(totalTiles: number): {
  rects: TileRect[];
  halfW: number;
  halfH: number;
} {
  const [e0, e1, e2, e3] = edgeCountsForTotal(totalTiles);
  const nx = e0 - 1;
  const ny = e1 - 1;
  const halfW = ((nx + 4) * U) / 2;
  const halfH = ((ny + 4) * U) / 2;

  const rects: TileRect[] = [];
  let idx = 0;

  // Edge 0 (Bottom: right -> left)
  for (let k = 0; k < e0; k++) {
    const isCorner = k === 0;
    const cy = halfH - U;
    const cx = isCorner ? halfW - U : halfW - 2 * U - (k - 0.5) * U;
    const w = isCorner ? 2 * U : U;
    const h = 2 * U;
    rects.push({ index: idx++, cx, cy, w, h, edge: 0, isCorner, bx: cx, by: cy - 5.5 });
  }
  // Edge 1 (Left: bottom -> top)
  for (let k = 0; k < e1; k++) {
    const isCorner = k === 0;
    const cx = -halfW + U;
    const cy = isCorner ? halfH - U : halfH - 2 * U - (k - 0.5) * U;
    const w = 2 * U;
    const h = isCorner ? 2 * U : U;
    rects.push({ index: idx++, cx, cy, w, h, edge: 1, isCorner, bx: cx + 5.5, by: cy });
  }
  // Edge 2 (Top: left -> right)
  for (let k = 0; k < e2; k++) {
    const isCorner = k === 0;
    const cy = -halfH + U;
    const cx = isCorner ? -halfW + U : -halfW + 2 * U + (k - 0.5) * U;
    const w = isCorner ? 2 * U : U;
    const h = 2 * U;
    rects.push({ index: idx++, cx, cy, w, h, edge: 2, isCorner, bx: cx, by: cy + 5.5 });
  }
  // Edge 3 (Right: top -> bottom)
  for (let k = 0; k < e3; k++) {
    const isCorner = k === 0;
    const cx = halfW - U;
    const cy = isCorner ? -halfH + U : -halfH + 2 * U + (k - 0.5) * U;
    const w = 2 * U;
    const h = isCorner ? 2 * U : U;
    rects.push({ index: idx++, cx, cy, w, h, edge: 3, isCorner, bx: cx - 5.5, by: cy });
  }

  return { rects, halfW, halfH };
}

const BAYER4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

const PAT_STROKES = ['#ff5a1f', '#ffd23f', '#46d98a', '#63b3ff', '#c084fc', '#fb7185'];

export type HopOverride = {
  who: string;
  wx: number;
  wy: number;
  zLift: number;
  spread: number;
  pitch: number;
};

export type RisingOverride = {
  tile: number;
  level: number;
  progress: number;
};

export type DiceThrowState = {
  d: [number, number];
  t: number; // 0..1 (1 = landed & resting in courtyard)
  fromEdge: number;
  isDoubles: boolean;
  bounced1: boolean;
  bounced2: boolean;
};

export type FlyingCoin = {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  t: number;
  dur: number;
  delay: number;
};

type SceneryProp = {
  wx: number;
  wy: number;
  model: VoxelModel;
  qOffset: number;
  isSpectator?: boolean;
};

const MAX_PARTICLES = 480;
const P_STRIDE = 12;

// Exact Euler target angles [rx, ry] that orient cube face `val` (1..6) straight up (+Z)
const FACE_UP_EULER: Record<number, [number, number]> = {
  1: [0, 0],
  6: [Math.PI, 0],
  2: [-Math.PI / 2, 0],
  5: [Math.PI / 2, 0],
  3: [0, -Math.PI / 2],
  4: [0, Math.PI / 2],
};

// 6 Cube faces: [normal, uAxis, vAxis, 4 vertex indices, faceValue (opposite faces sum to 7!)]
type DieFaceDef = {
  val: number;
  n: [number, number, number];
  u: [number, number, number];
  v: [number, number, number];
  verts: [number, number, number, number];
};

const CUBE_VERTS: Array<[number, number, number]> = [
  [-1, -1, -1],
  [1, -1, -1],
  [1, 1, -1],
  [-1, 1, -1],
  [-1, -1, 1],
  [1, -1, 1],
  [1, 1, 1],
  [-1, 1, 1],
];

const DIE_FACES: DieFaceDef[] = [
  { val: 1, n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], verts: [4, 5, 6, 7] },
  { val: 6, n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0], verts: [1, 0, 3, 2] },
  { val: 2, n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1], verts: [7, 6, 2, 3] },
  { val: 5, n: [0, -1, 0], u: [-1, 0, 0], v: [0, 0, -1], verts: [5, 4, 0, 1] },
  { val: 3, n: [1, 0, 0], u: [0, 1, 0], v: [0, 0, -1], verts: [5, 1, 2, 6] },
  { val: 4, n: [-1, 0, 0], u: [0, -1, 0], v: [0, 0, -1], verts: [7, 3, 0, 4] },
];

const PIP_UV: Record<number, Array<[number, number]>> = {
  1: [[0, 0]],
  2: [
    [-0.46, -0.46],
    [0.46, 0.46],
  ],
  3: [
    [-0.48, -0.48],
    [0, 0],
    [0.48, 0.48],
  ],
  4: [
    [-0.46, -0.46],
    [0.46, -0.46],
    [-0.46, 0.46],
    [0.46, 0.46],
  ],
  5: [
    [-0.48, -0.48],
    [0.48, -0.48],
    [0, 0],
    [-0.48, 0.48],
    [0.48, 0.48],
  ],
  6: [
    [-0.46, -0.5],
    [0.46, -0.5],
    [-0.46, 0],
    [0.46, 0],
    [-0.46, 0.5],
    [0.46, 0.5],
  ],
};

function rot3D(
  x: number,
  y: number,
  z: number,
  rx: number,
  ry: number,
  rz: number,
): [number, number, number] {
  // Rx -> Ry -> Rz so at rx=targetRx, ry=targetRy, local face normal aligns with +Z before Rz yaw!
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  const y1 = y * cx - z * sx;
  const z1 = y * sx + z * cx;

  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const x2 = x * cy + z1 * sy;
  const z2 = -x * sy + z1 * cy;

  const cz = Math.cos(rz);
  const sz = Math.sin(rz);
  const x3 = x2 * cz - y1 * sz;
  const y3 = x2 * sz + y1 * cz;
  return [x3, y3, z2];
}

export class DioramaRenderer {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  readonly catalog: Catalog;

  rects: TileRect[] = [];
  private halfW = 117;
  private halfH = 117;
  private groundW = 326;
  private groundH = 326;
  private zoom = 1;
  private countryId: CountryId = 'vn';

  private groundCanvas: HTMLCanvasElement;
  private groundCtx: CanvasRenderingContext2D;
  private groundPixels: Uint32Array = new Uint32Array(0);
  private fpvFloorImg: ImageData | null = null;
  private lightCanvas: HTMLCanvasElement;
  private lightCtx: CanvasRenderingContext2D;

  private gw = 480;
  private gh = 360;
  private scaleK = 2;

  viewMode: ViewMode = 'diorama';
  private fpvX = 100;
  private fpvY = 100;
  private fpvZ = 14;
  private fpvYaw = Math.PI;
  private fpvBank = 0;
  fpvLookOffset = 0; // Free 360-deg head-turn offset in FPV (drag or arrow keys)
  private fpvInit = false;
  private fpvSignHits: Array<{ x: number; y: number; w: number; h: number; tile: number }> = [];

  quarter = 0;
  private camAngle = BASE_YAW;
  private targetAngle = BASE_YAW;
  private rotStart = BASE_YAW;
  private rotProgress = 1;

  shake = 0;
  cheerTimer = 0;
  timeMode: TimeMode = 'auto';
  hoveredTile: number | null = null;
  selectedTile: number | null = null;

  hop: HopOverride | null = null;
  rising: RisingOverride | null = null;
  diceThrow: DiceThrowState | null = null;
  private coins: FlyingCoin[] = [];

  private pData = new Float32Array(MAX_PARTICLES * P_STRIDE);
  private pCount = 0;
  private props: SceneryProp[] = [];
  private lampCoords: Array<[number, number]> = [];

  constructor(canvas: HTMLCanvasElement, countryId: CountryId, board: Tile[]) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.catalog = createCatalog();

    this.groundCanvas = document.createElement('canvas');
    this.groundCtx = this.groundCanvas.getContext('2d')!;
    this.lightCanvas = document.createElement('canvas');
    this.lightCtx = this.lightCanvas.getContext('2d')!;

    this.configureBoard(countryId, board);
    this.resize();
  }

  configureBoard(countryId: CountryId, board: Tile[]): void {
    this.countryId = countryId;
    const layout = buildTileRects(board.length);
    this.rects = layout.rects;
    this.halfW = layout.halfW;
    this.halfH = layout.halfH;
    this.groundW = Math.ceil((this.halfW + SKIRT_PAD) * 2);
    this.groundH = Math.ceil((this.halfH + SKIRT_PAD) * 2);
    this.groundCanvas.width = this.groundW;
    this.groundCanvas.height = this.groundH;
    this.updateZoom();
    this.paintBaseGround(board);
    this.populateScenery();
  }

  private updateZoom(): void {
    const maxSpan = Math.max(this.groundW, this.groundH);
    const fitW = (this.gw * 0.88) / (maxSpan * 1.16);
    const fitH = (this.gh * 0.84) / (maxSpan * SQ * 1.18);
    this.zoom = Math.max(0.42, Math.min(1.06, Math.min(fitW, fitH)));
  }

  resize(): void {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const targetH = vw > vh ? 420 : 480;
    let k = Math.max(1, Math.floor(vh / targetH));
    let gw = Math.ceil(vw / k);
    let gh = Math.ceil(vh / k);
    while (gw * gh > MAX_GAME_PIXELS && k < 8) {
      k++;
      gw = Math.ceil(vw / k);
      gh = Math.ceil(vh / k);
    }
    this.scaleK = k;
    this.gw = gw;
    this.gh = gh;
    this.canvas.width = gw;
    this.canvas.height = gh;
    this.canvas.style.width = `${gw * k}px`;
    this.canvas.style.height = `${gh * k}px`;
    this.lightCanvas.width = gw;
    this.lightCanvas.height = gh;
    this.fpvFloorImg = this.ctx.createImageData(gw, gh);
    this.updateZoom();
  }

  private paintBaseGround(board: Tile[]): void {
    const pack = COUNTRIES[this.countryId];
    const g = this.groundCtx;
    const W = this.groundW;
    const H = this.groundH;
    const cx0 = W / 2;
    const cy0 = H / 2;
    const img = g.createImageData(W, H);
    const d = img.data;

    const zoneRamps = pack.zones.map((z) => z.ground.map(hexToRgb));
    const waterRamp = pack.water.map(hexToRgb);
    const shoreRamp = pack.shore.map(hexToRgb);
    const innerW = Math.max(24, this.halfW - 2 * U);
    const innerH = Math.max(24, this.halfH - 2 * U);
    const lakeR = Math.min(innerW, innerH) * 0.42;

    for (let py = 0; py < H; py++) {
      const wy = py - cy0;
      for (let px = 0; px < W; px++) {
        const wx = px - cx0;
        const angle = Math.atan2(wy / this.halfH, wx / this.halfW);
        let zoneIdx = 0;
        if (angle >= Math.PI * 0.25 && angle < Math.PI * 0.75) zoneIdx = 0;
        else if (angle >= Math.PI * 0.75 || angle < -Math.PI * 0.75) zoneIdx = 1;
        else if (angle >= -Math.PI * 0.75 && angle < -Math.PI * 0.25) zoneIdx = 2;
        else zoneIdx = 3;

        const lakeDist = Math.hypot(wx * 0.94, wy * 1.08) + (hash2(px >> 2, py >> 2, 91) - 0.5) * 9;
        const n = hash2(px >> 3, py >> 3, 17) * 0.6 + hash2(px >> 1, py >> 1, 53) * 0.4;
        const bayer = BAYER4[py & 3][px & 3] / 16 - 0.5;
        const stepIdx = Math.max(0, Math.min(3, Math.floor((n + bayer * 0.28) * 4)));

        let rgb = zoneRamps[zoneIdx][stepIdx];
        const inCourtyard = Math.abs(wx) < innerW - 4 && Math.abs(wy) < innerH - 4;
        const dicePadDist = Math.hypot(wx, wy - 4);
        if (inCourtyard && dicePadDist < 20) {
          // Dedicated central stone dice-rolling island surrounded by the lake
          rgb = shoreRamp[Math.min(3, stepIdx + 1)];
        } else if (inCourtyard && lakeDist < lakeR) {
          const wIdx = Math.max(0, Math.min(3, Math.floor((lakeDist / lakeR + bayer * 0.2) * 4)));
          rgb = waterRamp[wIdx];
        } else if (inCourtyard && lakeDist < lakeR + 6) {
          rgb = shoreRamp[stepIdx];
        }

        // Decorative outer coastal water moat corners for island/harbor vibe
        const outerEdgeDist = Math.max(Math.abs(wx) - (this.halfW + SKIRT_PAD - 10), Math.abs(wy) - (this.halfH + SKIRT_PAD - 10));
        if (outerEdgeDist > 0) {
          rgb = waterRamp[Math.min(3, stepIdx)];
        }

        const i = (py * W + px) * 4;
        d[i] = rgb[0];
        d[i + 1] = rgb[1];
        d[i + 2] = rgb[2];
        d[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);

    const temp = document.createElement('canvas');
    temp.width = W;
    temp.height = H;
    temp.getContext('2d')!.putImageData(img, 0, 0);

    g.save();
    g.translate(cx0, cy0);
    g.fillStyle = '#181a24';
    g.fillRect(-this.halfW - 3, -this.halfH - 3, this.halfW * 2 + 6, this.halfH * 2 + 6);
    g.restore();

    // Restore inner courtyard terrain
    g.drawImage(
      temp,
      cx0 - innerW,
      cy0 - innerH,
      innerW * 2,
      innerH * 2,
      cx0 - innerW,
      cy0 - innerH,
      innerW * 2,
      innerH * 2,
    );

    g.save();
    g.translate(cx0, cy0);
    g.strokeStyle = '#181a24';
    g.lineWidth = 2;
    g.strokeRect(-innerW, -innerH, innerW * 2, innerH * 2);

    for (let i = 0; i < board.length; i++) {
      const t = board[i];
      const r = this.rects[i];
      const x0 = r.cx - r.w / 2;
      const y0 = r.cy - r.h / 2;

      g.fillStyle = r.isCorner ? '#e8e2cf' : '#f3f0e6';
      g.fillRect(x0 + 1, y0 + 1, r.w - 2, r.h - 2);

      g.fillStyle = '#8e897c';
      g.fillRect(x0 + 2, y0 + 2, 1, 1);
      g.fillRect(x0 + r.w - 3, y0 + 2, 1, 1);
      g.fillRect(x0 + 2, y0 + r.h - 3, 1, 1);
      g.fillRect(x0 + r.w - 3, y0 + r.h - 3, 1, 1);

      if ('group' in t) {
        g.fillStyle = GROUP_META[t.group]?.color ?? '#9ba1ae';
        const band = 5;
        if (r.edge === 0) g.fillRect(x0 + 1, y0 + 1, r.w - 2, band);
        else if (r.edge === 1) g.fillRect(x0 + r.w - 1 - band, y0 + 1, band, r.h - 2);
        else if (r.edge === 2) g.fillRect(x0 + 1, y0 + r.h - 1 - band, r.w - 2, band);
        else g.fillRect(x0 + 1, y0 + 1, band, r.h - 2);
      } else if (t.kind === 'go') {
        g.fillStyle = '#ff5a1f';
        g.fillRect(x0 + 4, y0 + 4, r.w - 8, r.h - 8);
        g.fillStyle = '#f3f0e6';
        g.fillRect(x0 + 8, y0 + 8, r.w - 16, r.h - 16);
      } else if (t.kind === 'jail' || t.kind === 'gotojail') {
        g.fillStyle = '#272b38';
        for (let b = 5; b < r.w - 5; b += 4) {
          g.fillRect(x0 + b, y0 + 5, 2, r.h - 10);
        }
      } else if (t.kind === 'chance' || t.kind === 'chest') {
        g.fillStyle = t.kind === 'chance' ? '#ff5a1f' : '#ffd23f';
        g.fillRect(x0 + 3, y0 + 3, r.w - 6, r.h - 6);
        g.fillStyle = '#f3f0e6';
        g.fillRect(x0 + 5, y0 + 5, r.w - 10, r.h - 10);
      } else if (t.kind === 'tax') {
        g.fillStyle = '#ff5a5a';
        g.fillRect(x0 + 3, y0 + r.h / 2 - 2, r.w - 6, 4);
      }
    }
    g.restore();
    this.refreshGroundPixels();
  }

  private refreshGroundPixels(): void {
    const raw = this.groundCtx.getImageData(0, 0, this.groundW, this.groundH);
    this.groundPixels = new Uint32Array(raw.data.buffer);
  }

  stampFootprint(tileIdx: number): void {
    const r = this.rects[tileIdx];
    if (!r) return;
    const g = this.groundCtx;
    g.save();
    g.translate(this.groundW / 2 + r.cx, this.groundH / 2 + r.cy);
    g.fillStyle = 'rgba(58, 46, 34, 0.08)';
    for (let i = 0; i < 4; i++) {
      const ox = (Math.random() - 0.5) * (r.w * 0.5);
      const oy = (Math.random() - 0.5) * (r.h * 0.5);
      g.fillRect(Math.round(ox), Math.round(oy), 2, 2);
    }
    g.restore();
    this.refreshGroundPixels();
  }

  private populateScenery(): void {
    const pack = COUNTRIES[this.countryId];
    const P = this.catalog.props;
    const innerW = Math.max(30, this.halfW - 2 * U);
    const innerH = Math.max(30, this.halfH - 2 * U);

    const list: SceneryProp[] = [];
    // 1. Center lake landmark positioned behind the stone dice pad so 2.5D dice never clip into tall monuments
    list.push({ wx: -2, wy: -25, model: P[pack.centerProp], qOffset: 0 });
    if (pack.centerProp !== 'boat') {
      list.push({ wx: 26, wy: -10, model: P.boat, qOffset: 1 });
    }

    // 2. Four inner courtyard regional landmarks + regional flora clusters
    const qAnchors: Array<[number, number, number]> = [
      [innerW * 0.25, innerH * 0.66, 0], // Zone 0 (South)
      [-innerW * 0.66, innerH * 0.14, 1], // Zone 1 (West)
      [-innerW * 0.16, -innerH * 0.66, 2], // Zone 2 (North)
      [innerW * 0.66, -innerH * 0.14, 3], // Zone 3 (East)
    ];

    for (const [ax, ay, z] of qAnchors) {
      list.push({ wx: ax, wy: ay, model: P[pack.zoneLandmarks[z]], qOffset: z });
      const flora = P[pack.zoneFlora[z]];
      list.push({ wx: ax - 20, wy: ay + (z % 2 === 0 ? 4 : -18), model: flora, qOffset: (z + 1) & 3 });
      list.push({ wx: ax + 20, wy: ay + (z % 2 === 0 ? -4 : 18), model: flora, qOffset: (z + 2) & 3 });
    }

    // 3. Inner corner streetlamps & cheering townsfolk
    const lx = innerW - 8;
    const ly = innerH - 8;
    this.lampCoords = [
      [lx, ly],
      [-lx, ly],
      [-lx, -ly],
      [lx, -ly],
    ];
    for (const [x, y] of this.lampCoords) {
      list.push({ wx: x, wy: y, model: this.catalog.lamp, qOffset: 0 });
    }
    list.push({ wx: 0, wy: innerH - 7, model: this.catalog.spectator[0], qOffset: 0, isSpectator: true });
    list.push({ wx: -innerW + 7, wy: -12, model: this.catalog.spectator[0], qOffset: 1, isSpectator: true });
    list.push({ wx: 12, wy: -innerH + 7, model: this.catalog.spectator[0], qOffset: 2, isSpectator: true });
    list.push({ wx: innerW - 7, wy: 16, model: this.catalog.spectator[0], qOffset: 3, isSpectator: true });

    // 4. Outer Map Skirt Scenery around ALL 4 sides outside the board!
    const outX = this.halfW + 19;
    const outY = this.halfH + 19;
    const stepSpanX = Math.max(36, (this.halfW * 1.7) / 4);
    const stepSpanY = Math.max(36, (this.halfH * 1.7) / 4);

    // South outer skirt (Zone 0)
    for (let x = -this.halfW + 20, k = 0; x <= this.halfW - 20; x += stepSpanX, k++) {
      const m = k === 2 ? P[pack.zoneLandmarks[0]] : P[pack.zoneFlora[0]];
      list.push({ wx: x, wy: outY + (k % 2) * 7, model: m, qOffset: k & 3 });
    }
    // North outer skirt (Zone 2)
    for (let x = -this.halfW + 24, k = 0; x <= this.halfW - 20; x += stepSpanX, k++) {
      const m = k === 1 ? P[pack.zoneLandmarks[2]] : P[pack.zoneFlora[2]];
      list.push({ wx: x, wy: -outY - (k % 2) * 7, model: m, qOffset: (k + 2) & 3 });
    }
    // West outer skirt (Zone 1)
    for (let y = -this.halfH + 24, k = 0; y <= this.halfH - 24; y += stepSpanY, k++) {
      const m = k === 2 ? P[pack.zoneLandmarks[1]] : P[pack.zoneFlora[1]];
      list.push({ wx: -outX - (k % 2) * 7, wy: y, model: m, qOffset: 1 });
    }
    // East outer skirt (Zone 3)
    for (let y = -this.halfH + 24, k = 0; y <= this.halfH - 24; y += stepSpanY, k++) {
      const m = k === 1 ? P[pack.zoneLandmarks[3]] : P[pack.zoneFlora[3]];
      list.push({ wx: outX + (k % 2) * 7, wy: y, model: m, qOffset: 3 });
    }
    // 4 Outer corners flora/lamps
    for (const [cx, cy, z] of [
      [outX - 4, outY - 4, 0],
      [-outX + 4, outY - 4, 1],
      [-outX + 4, -outY + 4, 2],
      [outX - 4, -outY + 4, 3],
    ] as const) {
      list.push({ wx: cx, wy: cy, model: P[pack.zoneFlora[z]], qOffset: z });
      this.lampCoords.push([cx * 0.9, cy * 0.9]);
    }

    this.props = list;
  }

  rotateToQuarter(nextQ: number, reducedMotion: boolean): void {
    const q = ((nextQ % 4) + 4) % 4;
    if (q === this.quarter && this.rotProgress >= 1) return;
    this.quarter = q;
    const dest = BASE_YAW - q * (Math.PI / 2);
    let diff = dest - this.camAngle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;

    if (reducedMotion) {
      this.camAngle = this.camAngle + diff;
      this.targetAngle = this.camAngle;
      this.rotProgress = 1;
      return;
    }
    this.rotStart = this.camAngle;
    this.targetAngle = this.camAngle + diff;
    this.rotProgress = 0;
  }

  addShake(amount: number, reducedMotion: boolean): void {
    if (reducedMotion) return;
    this.shake = Math.min(1, this.shake + amount);
  }

  triggerCheer(seconds = 1.6): void {
    this.cheerTimer = Math.max(this.cheerTimer, seconds);
  }

  startDiceThrow(d: [number, number], fromEdge: number): void {
    this.diceThrow = {
      d,
      t: 0,
      fromEdge,
      isDoubles: d[0] === d[1],
      bounced1: false,
      bounced2: false,
    };
  }

  toggleViewMode(reducedMotion = false): ViewMode {
    this.viewMode = this.viewMode === 'diorama' ? 'fpv' : 'diorama';
    this.fpvLookOffset = 0;
    this.fpvInit = false;
    if (this.viewMode === 'diorama' && reducedMotion) {
      this.rotProgress = 1;
    }
    return this.viewMode;
  }

  panFpvLook(deltaRad: number): void {
    this.fpvLookOffset += deltaRad;
  }

  resetFpvLook(): void {
    this.fpvLookOffset = 0;
  }

  private get fpvHorizon(): number {
    return Math.floor(this.gh * 0.4);
  }

  private get fpvFocal(): number {
    return this.gw * 0.66;
  }

  projectFpv(wx: number, wy: number, wz = 0): [number, number, number, number] | null {
    const yaw = this.fpvYaw + this.fpvLookOffset;
    const dirX = Math.cos(yaw);
    const dirY = Math.sin(yaw);
    const rightX = -dirY;
    const rightY = dirX;

    const dx = wx - this.fpvX;
    const dy = wy - this.fpvY;
    const dz = wz - this.fpvZ;
    const depth = dx * dirX + dy * dirY;
    if (depth <= 2.2) return null;
    const lat = dx * rightX + dy * rightY;
    const scale = this.fpvFocal / depth;
    const sx = this.gw * 0.5 + lat * scale;
    const sy = this.fpvHorizon - dz * scale;
    return [sx, sy, depth, scale];
  }

  private get centerScreen(): [number, number] {
    return [Math.floor(this.gw / 2), Math.floor(this.gh * 0.5)];
  }

  worldToScreen(wx: number, wy: number, wz = 0): [number, number] {
    if (this.viewMode === 'fpv') {
      const p = this.projectFpv(wx, wy, wz);
      if (p) return [p[0], p[1]];
      return [this.gw * 0.5, this.gh * 0.84];
    }
    const cos = Math.cos(this.camAngle);
    const sin = Math.sin(this.camAngle);
    const rx = (wx * cos - wy * sin) * this.zoom;
    const ry = (wx * sin + wy * cos) * SQ * this.zoom;
    const [cx, cy] = this.centerScreen;
    return [cx + rx, cy + ry - wz * this.zoom];
  }

  worldToDom(wx: number, wy: number, wz = 0): [number, number] {
    const [sx, sy] = this.worldToScreen(wx, wy, wz);
    return [sx * this.scaleK, sy * this.scaleK];
  }

  tileToDom(tileIdx: number): [number, number] {
    const r = this.rects[tileIdx] ?? this.rects[0];
    return this.worldToDom(r.cx, r.cy, 8);
  }

  screenDomToTile(clientX: number, clientY: number): number | null {
    const rect = this.canvas.getBoundingClientRect();
    const sx = (clientX - rect.left) / this.scaleK;
    const sy = (clientY - rect.top) / this.scaleK;

    if (this.viewMode === 'fpv') {
      for (let i = this.fpvSignHits.length - 1; i >= 0; i--) {
        const h = this.fpvSignHits[i];
        if (sx >= h.x && sx <= h.x + h.w && sy >= h.y && sy <= h.y + h.h) {
          return h.tile;
        }
      }
      const hor = this.fpvHorizon;
      if (sy <= hor + 1) return null;
      const focal = this.fpvFocal;
      const depth = (this.fpvZ * focal) / (sy - hor);
      if (depth > 480) return null;
      const lat = ((sx - this.gw * 0.5) * depth) / focal;
      const yaw = this.fpvYaw + this.fpvLookOffset;
      const dirX = Math.cos(yaw);
      const dirY = Math.sin(yaw);
      const wx = this.fpvX + dirX * depth - dirY * lat;
      const wy = this.fpvY + dirY * depth + dirX * lat;
      for (const r of this.rects) {
        if (Math.abs(wx - r.cx) <= r.w / 2 && Math.abs(wy - r.cy) <= r.h / 2) {
          return r.index;
        }
      }
      return null;
    }

    const [cx, cy] = this.centerScreen;
    const rx = (sx - cx) / this.zoom;
    const ry = (sy - cy) / (SQ * this.zoom);
    const cos = Math.cos(-this.camAngle);
    const sin = Math.sin(-this.camAngle);
    const wx = rx * cos - ry * sin;
    const wy = rx * sin + ry * cos;

    for (const r of this.rects) {
      if (Math.abs(wx - r.cx) <= r.w / 2 && Math.abs(wy - r.cy) <= r.h / 2) {
        return r.index;
      }
    }
    return null;
  }

  tokenWorldPos(tileIdx: number, slot: number): [number, number] {
    const r = this.rects[tileIdx] ?? this.rects[0];
    const offsets: Array<[number, number]> = [
      [-4.2, 4.0],
      [4.2, 4.0],
      [-4.2, -0.5],
      [4.2, -0.5],
      [-2.5, -4.5],
      [2.5, -4.5],
    ];
    const [ox, oy] = offsets[slot % 6];
    return [r.cx + ox, r.cy + oy];
  }

  spawnDust(wx: number, wy: number, zoneId: number, count = 5): void {
    const pack = COUNTRIES[this.countryId];
    const [r, g, b] = hexToRgb(pack.zones[zoneId]?.road[2] ?? '#b59772');
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 8 + Math.random() * 18;
      this.pushParticle(wx, wy, 1, Math.cos(a) * spd, Math.sin(a) * spd, 12 + Math.random() * 14, r, g, b, 0.38, 0);
    }
  }

  spawnDiceSparks(wx: number, wy: number, golden: boolean): void {
    const [r, g, b] = golden ? [255, 210, 63] : [243, 240, 230];
    for (let i = 0; i < (golden ? 14 : 7); i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 16 + Math.random() * 44;
      this.pushParticle(
        wx,
        wy,
        2,
        Math.cos(a) * spd,
        Math.sin(a) * spd,
        35 + Math.random() * 55,
        r,
        g,
        b,
        0.45 + Math.random() * 0.25,
        1,
      );
    }
  }

  spawnShatter(tileIdx: number, colorHex: string): void {
    const rect = this.rects[tileIdx];
    if (!rect) return;
    const [r, g, b] = hexToRgb(colorHex);
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 24 + Math.random() * 65;
      this.pushParticle(
        rect.bx,
        rect.by,
        4 + Math.random() * 10,
        Math.cos(a) * spd,
        Math.sin(a) * spd,
        65 + Math.random() * 95,
        r,
        g,
        b,
        0.95 + Math.random() * 0.4,
        1,
      );
    }
  }

  spawnCoins(fromTile: number, toTile: number | null, count: number): void {
    const a = this.rects[fromTile] ?? this.rects[0];
    const bx = toTile !== null && this.rects[toTile] ? this.rects[toTile].cx : 0;
    const by = toTile !== null && this.rects[toTile] ? this.rects[toTile].cy : 0;
    for (let i = 0; i < count; i++) {
      this.coins.push({
        ax: a.cx,
        ay: a.cy,
        bx,
        by,
        t: 0,
        dur: 0.42,
        delay: i * 0.04,
      });
    }
  }

  private pushParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    r: number,
    g: number,
    b: number,
    life: number,
    kind: number,
  ): void {
    const slot = this.pCount < MAX_PARTICLES ? this.pCount++ : (Math.random() * MAX_PARTICLES) | 0;
    const o = slot * P_STRIDE;
    this.pData[o] = x;
    this.pData[o + 1] = y;
    this.pData[o + 2] = z;
    this.pData[o + 3] = vx;
    this.pData[o + 4] = vy;
    this.pData[o + 5] = vz;
    this.pData[o + 6] = r;
    this.pData[o + 7] = g;
    this.pData[o + 8] = b;
    this.pData[o + 9] = life;
    this.pData[o + 10] = life;
    this.pData[o + 11] = kind;
  }

  update(dt: number): void {
    if (this.rotProgress < 1) {
      this.rotProgress = Math.min(1, this.rotProgress + dt / 0.6);
      const t = this.rotProgress;
      const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      this.camAngle = this.rotStart + (this.targetAngle - this.rotStart) * ease;
    }
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 3.2);
    }
    if (this.cheerTimer > 0) {
      this.cheerTimer = Math.max(0, this.cheerTimer - dt);
    }

    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      if (c.delay > 0) {
        c.delay -= dt;
        continue;
      }
      c.t += dt / c.dur;
      if (c.t >= 1) {
        this.coins[i] = this.coins[this.coins.length - 1];
        this.coins.pop();
      }
    }

    let i = 0;
    while (i < this.pCount) {
      const o = i * P_STRIDE;
      this.pData[o + 9] -= dt;
      if (this.pData[o + 9] <= 0) {
        this.pCount--;
        if (i < this.pCount) {
          this.pData.copyWithin(o, this.pCount * P_STRIDE, (this.pCount + 1) * P_STRIDE);
        }
        continue;
      }
      const kind = this.pData[o + 11];
      this.pData[o] += this.pData[o + 3] * dt;
      this.pData[o + 1] += this.pData[o + 4] * dt;
      this.pData[o + 2] += this.pData[o + 5] * dt;
      if (kind === 1) {
        this.pData[o + 5] -= 420 * dt;
        if (this.pData[o + 2] < 0) {
          this.pData[o + 2] = 0;
          this.pData[o + 5] = -this.pData[o + 5] * 0.45;
          this.pData[o + 3] *= 0.7;
          this.pData[o + 4] *= 0.7;
        }
      } else {
        this.pData[o + 3] *= 0.92;
        this.pData[o + 4] *= 0.92;
      }
      i++;
    }
  }

  activeTimeOfDay(round: number, parRounds = 30): 'day' | 'sunset' | 'dusk' | 'night' {
    if (this.timeMode !== 'auto') return this.timeMode;
    const ratio = (round - 1) / Math.max(1, parRounds);
    if (ratio < 0.27) return 'day';
    if (ratio < 0.53) return 'sunset';
    if (ratio < 0.76) return 'dusk';
    return 'night';
  }

  render(s: State, rb: RoadbookItem[], dt = 1 / 60, reducedMotion = false): void {
    if (s.countryId !== this.countryId || s.board.length !== this.rects.length) {
      this.configureBoard(s.countryId, s.board);
    }

    const tod = this.activeTimeOfDay(s.round, s.parRounds);
    const shadowAlpha = tod === 'day' ? 0.3 : tod === 'sunset' ? 0.26 : tod === 'dusk' ? 0.2 : 0.16;

    if (this.viewMode === 'fpv') {
      this.syncFpvCamera(s, dt, reducedMotion);
      this.renderFpv(s, rb, tod, shadowAlpha);
      return;
    }

    const ctx = this.ctx;
    const isRotating = this.rotProgress < 1;
    const z = this.zoom;

    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#11131a';
    ctx.fillRect(0, 0, this.gw, this.gh);

    const shakeMag = this.shake * this.shake * 7;
    const sxOff = shakeMag > 0 ? Math.round((Math.random() - 0.5) * 2 * shakeMag) : 0;
    const syOff = shakeMag > 0 ? Math.round((Math.random() - 0.5) * 2 * shakeMag) : 0;

    ctx.save();
    ctx.translate(sxOff, syOff);

    const [cx, cy] = this.centerScreen;

    // Diorama pedestal thickness
    for (const [dy, col, pad] of [
      [5, '#090a0f', 2],
      [3, '#1f2330', 0],
    ] as const) {
      ctx.save();
      ctx.translate(cx, cy + dy);
      ctx.scale(z, SQ * z);
      ctx.rotate(this.camAngle);
      ctx.fillStyle = col;
      ctx.fillRect(-this.groundW / 2 - pad, -this.groundH / 2 - pad, this.groundW + pad * 2, this.groundH + pad * 2);
      ctx.restore();
    }

    // Ground + board plates
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(z, SQ * z);
    ctx.rotate(this.camAngle);
    ctx.drawImage(this.groundCanvas, -this.groundW / 2, -this.groundH / 2);
    this.drawBoardOverlays(ctx, s, rb);
    ctx.restore();

    type DrawItem = {
      sy: number;
      sx: number;
      model: VoxelModel;
      qIndex: number | null;
      angle: number;
      live?: { zLift?: number; spread?: number; pitch?: number; roll?: number; maxSlices?: number };
    };
    const items: DrawItem[] = [];
    const houses = this.catalog.housesFor(s.countryId);

    const cheering = this.cheerTimer > 0 && Math.floor(performance.now() / 160) % 2 === 0;
    for (const p of this.props) {
      const [px, py] = this.worldToScreen(p.wx, p.wy);
      const model = p.isSpectator ? this.catalog.spectator[cheering ? 1 : 0] : p.model;
      const cardIdx = isRotating ? null : (((p.qOffset - this.quarter) % 4) + 4) % 4;
      items.push({
        sx: Math.round(px),
        sy: Math.round(py),
        model,
        qIndex: cardIdx,
        angle: this.camAngle + p.qOffset * (Math.PI / 2),
      });
    }

    for (let i = 0; i < s.board.length; i++) {
      const owner = s.owner[i];
      if (!owner) continue;
      const t = s.board[i];
      const r = this.rects[i];
      const [px, py] = this.worldToScreen(r.bx, r.by);
      const edgeRot = r.edge;
      const cardIdx = isRotating ? null : (((edgeRot - this.quarter) % 4) + 4) % 4;
      const worldAngle = this.camAngle + edgeRot * (Math.PI / 2);

      if (t.kind === 'lot') {
        const lvl = this.rising && this.rising.tile === i ? this.rising.level : s.houses[i] || 0;
        if (lvl > 0) {
          const model = houses[t.zone][lvl - 1];
          if (this.rising && this.rising.tile === i) {
            const slices = Math.max(1, Math.ceil(model.sz * Math.min(1, this.rising.progress)));
            items.push({
              sx: Math.round(px),
              sy: Math.round(py),
              model,
              qIndex: null,
              angle: worldAngle,
              live: { maxSlices: slices },
            });
          } else {
            items.push({ sx: Math.round(px), sy: Math.round(py), model, qIndex: cardIdx, angle: worldAngle });
          }
        }
      } else if (t.kind === 'station' && !s.mortgaged[i]) {
        items.push({
          sx: Math.round(px),
          sy: Math.round(py),
          model: this.catalog.station,
          qIndex: cardIdx,
          angle: worldAngle,
        });
      } else if (t.kind === 'utility' && !s.mortgaged[i]) {
        items.push({
          sx: Math.round(px),
          sy: Math.round(py),
          model: this.catalog.utility,
          qIndex: cardIdx,
          angle: worldAngle,
        });
      }
    }

    // Up to 6 player tokens
    const tokenItems: DrawItem[] = [];
    for (let pIdx = 0; pIdx < s.players.length; pIdx++) {
      const pl = s.players[pIdx];
      if (pl.out) continue;
      let wx: number;
      let wy: number;
      let zLift = 0;
      let spread = 1;
      let pitch = 0;
      if (this.hop && this.hop.who === pl.id) {
        wx = this.hop.wx;
        wy = this.hop.wy;
        zLift = this.hop.zLift;
        spread = this.hop.spread;
        pitch = this.hop.pitch;
      } else {
        [wx, wy] = this.tokenWorldPos(pl.pos, pIdx);
      }
      const [px, py] = this.worldToScreen(wx, wy, 0);
      const edge = this.rects[pl.pos]?.edge ?? 0;
      const heading = this.camAngle + [Math.PI, -Math.PI / 2, 0, Math.PI / 2][edge];
      const di: DrawItem = {
        sx: Math.round(px),
        sy: Math.round(py),
        model: this.catalog.tokens[pl.pat % this.catalog.tokens.length],
        qIndex: null,
        angle: heading,
        live: { zLift, spread, pitch },
      };
      items.push(di);
      tokenItems.push(di);
    }

    items.sort((a, b) => a.sy - b.sy);

    // Shadow pass
    for (const it of items) {
      if (it.qIndex !== null) {
        const b: BakedAngle = it.model.cardinal[it.qIndex];
        ctx.save();
        ctx.globalAlpha = shadowAlpha;
        ctx.drawImage(
          b.shadow,
          Math.round(it.sx - b.sax * z),
          Math.round(it.sy - b.say * z),
          Math.round(b.shadow.width * z),
          Math.round(b.shadow.height * z),
        );
        ctx.restore();
      }
    }

    // Body pass
    for (const it of items) {
      if (it.qIndex !== null) {
        const b = it.model.cardinal[it.qIndex];
        ctx.drawImage(
          b.body,
          Math.round(it.sx - b.ax * z),
          Math.round(it.sy - b.ay * z),
          Math.round(b.body.width * z),
          Math.round(b.body.height * z),
        );
      } else {
        drawStackLive(ctx, it.model, it.sx, it.sy, it.angle, { ...it.live, shadowAlpha, scale: z });
      }
    }

    // 28% see-through token silhouette
    ctx.save();
    ctx.globalAlpha = 0.28;
    for (const tk of tokenItems) {
      drawStackLive(ctx, tk.model, tk.sx, tk.sy, tk.angle, { ...tk.live, shadowAlpha: 0, scale: z });
    }
    ctx.restore();

    // Vivid 2.5D Tumbling & Bouncing Dice in Courtyard!
    this.drawDice25D(ctx);

    this.drawParticlesAndCoins(ctx);

    if (tod !== 'day') {
      this.applyLighting(ctx, s, tod, items);
    }

    ctx.restore();
  }

  private diceBounceCurve(t: number): { zLift: number; squash: number } {
    if (t < 0.46) {
      const u = t / 0.46;
      // High launch arc peaking around u = 0.45
      return { zLift: Math.sin(u * Math.PI) * 38 + (1 - u) * 10, squash: 0 };
    }
    if (t < 0.51) {
      // Impact 1 squash!
      const u = (t - 0.46) / 0.05;
      return { zLift: 0, squash: Math.sin(u * Math.PI) * 0.24 };
    }
    if (t < 0.75) {
      const u = (t - 0.51) / 0.24;
      return { zLift: Math.sin(u * Math.PI) * 16, squash: 0 };
    }
    if (t < 0.79) {
      // Impact 2 squash
      const u = (t - 0.75) / 0.04;
      return { zLift: 0, squash: Math.sin(u * Math.PI) * 0.14 };
    }
    if (t < 0.93) {
      const u = (t - 0.79) / 0.14;
      return { zLift: Math.sin(u * Math.PI) * 5.5, squash: 0 };
    }
    const u = (t - 0.93) / 0.07;
    return { zLift: 0, squash: Math.sin(Math.min(1, u) * Math.PI) * 0.06 };
  }

  private drawDice25D(ctx: CanvasRenderingContext2D): void {
    const dt = this.diceThrow;
    if (!dt) return;

    const t = Math.max(0, Math.min(1, dt.t));
    // Launch origin from active roller's edge toward center courtyard
    const launchVectors: Array<[number, number]> = [
      [10, this.halfH * 0.62],
      [-this.halfW * 0.62, 10],
      [-10, -this.halfH * 0.62],
      [this.halfW * 0.62, -10],
    ];
    const [ox, oy] = launchVectors[dt.fromEdge & 3];
    const landSpots: Array<[number, number]> = [
      [-15, 9],
      [15, -5],
    ];

    // Landing shockwave ring (especially bold golden-orange double wave on Doubles!)
    if (t > 0.46 && t < 0.98) {
      const ringT = (t - 0.46) / 0.52;
      const [rcx, rcy] = this.worldToScreen(0, 2, 0);
      ctx.save();
      ctx.globalAlpha = (1 - ringT) * (dt.isDoubles ? 0.85 : 0.45);
      ctx.strokeStyle = dt.isDoubles ? '#ffd23f' : '#f3f0e6';
      ctx.lineWidth = dt.isDoubles ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.ellipse(rcx, rcy, 12 + ringT * 36, (12 + ringT * 36) * SQ, 0, 0, Math.PI * 2);
      ctx.stroke();
      if (dt.isDoubles && ringT > 0.12) {
        ctx.strokeStyle = '#ff5a1f';
        ctx.beginPath();
        ctx.ellipse(rcx, rcy, 6 + ringT * 26, (6 + ringT * 26) * SQ, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    for (let idx = 0; idx < 2; idx++) {
      const val = dt.d[idx];
      const [lx, ly] = landSpots[idx];
      // Stagger second die slightly by 5% for natural organic double-clatter!
      const localT = idx === 0 ? t : Math.max(0, Math.min(1, (t - 0.04) / 0.96));
      const moveEase = 1 - Math.pow(1 - localT, 2.4);
      const spinEase = 1 - Math.pow(1 - localT, 3.1);

      const startX = ox + (idx === 0 ? -12 : 12);
      const startY = oy + (idx === 0 ? 8 : -8);
      // Slight mid-air collision bow outward around t=0.45
      const bow = Math.sin(moveEase * Math.PI) * (idx === 0 ? -7 : 7);
      const wx = startX + (lx - startX) * moveEase + bow;
      const wy = startY + (ly - startY) * moveEase - bow * 0.5;

      const { zLift, squash } = this.diceBounceCurve(localT);
      const [tRx, tRy] = FACE_UP_EULER[val] ?? [0, 0];
      const tRz = this.camAngle + (idx === 0 ? 0.28 : -0.42);
      const dir = idx === 0 ? 1 : -1;

      const rx = tRx + (1 - spinEase) * Math.PI * 4 * dir;
      const ry = tRy + (1 - spinEase) * Math.PI * 2 * -dir;
      const rz = tRz + (1 - spinEase) * Math.PI * 3 * dir;

      // Ground shadow under die
      const [shx, shy] = this.worldToScreen(wx + zLift * 0.35, wy + zLift * 0.22, 0);
      const shScale = Math.max(0.45, 1 - zLift / 75) * (8.5 * Math.max(0.82, this.zoom));
      ctx.save();
      ctx.fillStyle = `rgba(10, 11, 18, ${(0.34 * Math.max(0.35, 1 - zLift / 65)).toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(shx, shy, shScale, shScale * SQ, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Airborne motion trail ghost while flying fast
      if (localT > 0.04 && localT < 0.68) {
        const prevT = Math.max(0, localT - 0.055);
        const pm = 1 - Math.pow(1 - prevT, 2.4);
        const ps = 1 - Math.pow(1 - prevT, 3.1);
        const pb = this.diceBounceCurve(prevT);
        const gwx = startX + (lx - startX) * pm;
        const gwy = startY + (ly - startY) * pm;
        const [gsx, gsy] = this.worldToScreen(gwx, gwy, pb.zLift);
        ctx.save();
        ctx.globalAlpha = 0.22;
        this.renderSingleCube25D(
          ctx,
          gsx,
          gsy,
          tRx + (1 - ps) * Math.PI * 4 * dir,
          tRy + (1 - ps) * Math.PI * 2 * -dir,
          tRz + (1 - ps) * Math.PI * 3 * dir,
          0,
          false,
        );
        ctx.restore();
      }

      const [sx, sy] = this.worldToScreen(wx, wy, zLift);
      this.renderSingleCube25D(ctx, sx, sy, rx, ry, rz, squash, true);
    }
  }

  private renderSingleCube25D(
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    rx: number,
    ry: number,
    rz: number,
    squash: number,
    drawPips: boolean,
  ): void {
    // Chunky, bold tabletop size so pips read crisply on both mobile & desktop
    const halfSize = 7.4 * Math.max(0.84, this.zoom);
    const stretchXY = 1 + squash * 0.55;
    const scaleZ = 1 - squash;

    const projVerts: Array<[number, number, number]> = CUBE_VERTS.map(([vx, vy, vz]) => {
      const [x3, y3, z3] = rot3D(vx, vy, vz, rx, ry, rz);
      const px = sx + x3 * halfSize * stretchXY;
      const py = sy + y3 * halfSize * stretchXY * SQ - z3 * halfSize * scaleZ;
      const depth = z3 * 0.72 - y3 * 0.68; // camera looks from +Y/+Z down
      return [px, py, depth];
    });

    // View vector in rotated 3D space: camera sees faces whose normal points toward +Z (up) or +Y (front toward viewer)
    const viewX = 0;
    const viewY = Math.sqrt(1 - SQ * SQ); // ~0.694
    const viewZ = SQ; // 0.72

    const visible: Array<{ face: DieFaceDef; depth: number; shade: number }> = [];
    for (const face of DIE_FACES) {
      const [nx, ny, nz] = rot3D(face.n[0], face.n[1], face.n[2], rx, ry, rz);
      const facing = nx * viewX + ny * viewY + nz * viewZ;
      if (facing <= 0.02) continue;
      const lightDot = nx * -0.45 + ny * -0.35 + nz * 0.82;
      const shade = Math.max(0.68, Math.min(1.04, 0.84 + lightDot * 0.2));
      const depth =
        (projVerts[face.verts[0]][2] +
          projVerts[face.verts[1]][2] +
          projVerts[face.verts[2]][2] +
          projVerts[face.verts[3]][2]) *
        0.25;
      visible.push({ face, depth, shade });
    }

    visible.sort((a, b) => a.depth - b.depth);

    for (const { face, shade } of visible) {
      const p0 = projVerts[face.verts[0]];
      const p1 = projVerts[face.verts[1]];
      const p2 = projVerts[face.verts[2]];
      const p3 = projVerts[face.verts[3]];

      const r = Math.min(255, Math.round(244 * shade));
      const g = Math.min(255, Math.round(240 * shade));
      const b = Math.min(255, Math.round(226 * shade));

      ctx.beginPath();
      ctx.moveTo(p0[0], p0[1]);
      ctx.lineTo(p1[0], p1[1]);
      ctx.lineTo(p2[0], p2[1]);
      ctx.lineTo(p3[0], p3[1]);
      ctx.closePath();

      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgb(22, 20, 34)';
      ctx.stroke();

      if (!drawPips) continue;

      const [ux, uy, uz] = rot3D(face.u[0], face.u[1], face.u[2], rx, ry, rz);
      const [vx, vy, vz] = rot3D(face.v[0], face.v[1], face.v[2], rx, ry, rz);
      const [nx, ny, nz] = rot3D(face.n[0], face.n[1], face.n[2], rx, ry, rz);

      const fcx = sx + nx * halfSize * stretchXY;
      const fcy = sy + ny * halfSize * stretchXY * SQ - nz * halfSize * scaleZ;

      const isRed = face.val === 1 || face.val === 4;
      const pipR = (face.val === 1 ? 2.25 : 1.35) * Math.max(0.84, this.zoom);

      ctx.fillStyle = isRed ? '#d92b1e' : '#161822';
      for (const [pu, pv] of PIP_UV[face.val]) {
        const wx = ux * pu + vx * pv;
        const wy = uy * pu + vy * pv;
        const wz = uz * pu + vz * pv;
        const px = fcx + wx * halfSize * stretchXY;
        const py = fcy + wy * halfSize * stretchXY * SQ - wz * halfSize * scaleZ;

        ctx.beginPath();
        ctx.ellipse(px, py, pipR, pipR * 0.86, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private drawBoardOverlays(ctx: CanvasRenderingContext2D, s: State, rb: RoadbookItem[]): void {
    for (let i = 0; i < s.board.length; i++) {
      const r = this.rects[i];
      const x0 = r.cx - r.w / 2;
      const y0 = r.cy - r.h / 2;
      const ownerId = s.owner[i];

      if (ownerId) {
        const pl = s.players.find((p) => p.id === ownerId);
        const pat = pl ? pl.pat : 0;
        const col = PAT_STROKES[pat % PAT_STROKES.length];
        ctx.save();
        if (s.mortgaged[i]) ctx.globalAlpha = 0.38;

        ctx.fillStyle = col;
        let sx = x0 + 1;
        let sy = y0 + r.h - 5;
        let sw = r.w - 2;
        let sh = 4;
        if (r.edge === 1) {
          sx = x0 + 1;
          sy = y0 + 1;
          sw = 4;
          sh = r.h - 2;
        } else if (r.edge === 2) {
          sx = x0 + 1;
          sy = y0 + 1;
          sw = r.w - 2;
          sh = 4;
        } else if (r.edge === 3) {
          sx = x0 + r.w - 5;
          sy = y0 + 1;
          sw = 4;
          sh = r.h - 2;
        }
        ctx.fillRect(sx, sy, sw, sh);

        ctx.fillStyle = '#11131a';
        if (pat === 1) {
          for (let k = 2; k < Math.max(sw, sh) - 1; k += 4) {
            if (sw > sh) ctx.fillRect(sx + k, sy, 2, sh);
            else ctx.fillRect(sx, sy + k, sw, 2);
          }
        } else if (pat === 2) {
          for (let k = 2; k < Math.max(sw, sh) - 1; k += 3) {
            if (sw > sh) ctx.fillRect(sx + k, sy + 1, 1, 2);
            else ctx.fillRect(sx + 1, sy + k, 2, 1);
          }
        } else if (pat === 3) {
          for (let k = 1; k < Math.max(sw, sh) - 1; k += 2) {
            const off = (k >> 1) & 1;
            if (sw > sh) ctx.fillRect(sx + k, sy + off * 2, 1, 2);
            else ctx.fillRect(sx + off * 2, sy + k, 2, 1);
          }
        } else if (pat === 4) {
          for (let k = 1; k < Math.max(sw, sh) - 1; k += 5) {
            if (sw > sh) ctx.fillRect(sx + k, sy, 1, sh);
            else ctx.fillRect(sx, sy + k, sw, 1);
          }
        } else if (pat === 5) {
          if (sw > sh) ctx.fillRect(sx + 2, sy + 1, sw - 4, 1);
          else ctx.fillRect(sx + 1, sy + 2, 1, sh - 4);
        }

        if (s.mortgaged[i]) {
          ctx.strokeStyle = '#11131a';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(x0 + 3, y0 + 3);
          ctx.lineTo(x0 + r.w - 3, y0 + r.h - 3);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    const activePlayer = s.players[s.turn];
    if (s.phase === 'roll' && activePlayer && !activePlayer.isAi) {
      for (const item of rb) {
        if (item.status !== 'danger' && item.status !== 'free') continue;
        const r = this.rects[item.tile];
        ctx.fillStyle = item.status === 'danger' ? 'rgba(255, 90, 90, 0.38)' : 'rgba(70, 217, 138, 0.2)';
        ctx.fillRect(r.cx - r.w / 2 + 2, r.cy - r.h / 2 + 2, r.w - 4, r.h - 4);
      }
    }

    for (const idx of [this.hoveredTile, this.selectedTile]) {
      if (idx === null || !this.rects[idx]) continue;
      const r = this.rects[idx];
      ctx.strokeStyle = idx === this.selectedTile ? '#ffd23f' : '#ff5a1f';
      ctx.lineWidth = 2;
      ctx.strokeRect(r.cx - r.w / 2 + 0.5, r.cy - r.h / 2 + 0.5, r.w - 1, r.h - 1);
    }
  }

  private drawParticlesAndCoins(ctx: CanvasRenderingContext2D): void {
    for (let i = 0; i < this.pCount; i++) {
      const o = i * P_STRIDE;
      const [sx, sy] = this.worldToScreen(this.pData[o], this.pData[o + 1], this.pData[o + 2]);
      const ratio = Math.max(0, this.pData[o + 9] / this.pData[o + 10]);
      const kind = this.pData[o + 11];
      ctx.save();
      ctx.globalAlpha = kind === 0 ? ratio * 0.75 : Math.min(1, ratio * 2);
      ctx.fillStyle = `rgb(${this.pData[o + 6] | 0},${this.pData[o + 7] | 0},${this.pData[o + 8] | 0})`;
      const sz = kind === 0 ? Math.ceil((1 - ratio) * 3 + 1.5) : 3;
      ctx.fillRect(Math.round(sx - sz / 2), Math.round(sy - sz / 2), sz, sz);
      ctx.restore();
    }

    for (const c of this.coins) {
      if (c.delay > 0) continue;
      const t = Math.min(1, c.t);
      const wx = c.ax + (c.bx - c.ax) * t;
      const wy = c.ay + (c.by - c.ay) * t;
      const wz = 34 * t * (1 - t);
      const [sx, sy] = this.worldToScreen(wx, wy, wz);
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      const [shx, shy] = this.worldToScreen(wx, wy, 0);
      ctx.fillRect(Math.round(shx - 1), Math.round(shy - 1), 3, 2);

      ctx.fillStyle = '#181a24';
      ctx.fillRect(Math.round(sx - 2), Math.round(sy - 2), 5, 5);
      ctx.fillStyle = '#ffd23f';
      ctx.fillRect(Math.round(sx - 1), Math.round(sy - 1), 3, 3);
    }
  }

  private applyLighting(
    ctx: CanvasRenderingContext2D,
    s: State,
    tod: 'sunset' | 'dusk' | 'night',
    items: Array<{
      sx: number;
      sy: number;
      model: VoxelModel;
      qIndex: number | null;
      angle: number;
      live?: { zLift?: number; spread?: number; pitch?: number; roll?: number; maxSlices?: number };
    }>,
  ): void {
    if (tod === 'sunset') {
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = 'rgb(255, 198, 152)';
      ctx.fillRect(0, 0, this.gw, this.gh);
      ctx.restore();

      ctx.save();
      const grad = ctx.createLinearGradient(0, 0, this.gw * 0.75, this.gh * 0.85);
      grad.addColorStop(0, 'rgba(255, 134, 54, 0.22)');
      grad.addColorStop(0.6, 'rgba(255, 90, 31, 0.06)');
      grad.addColorStop(1, 'rgba(20, 16, 36, 0.14)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, this.gw, this.gh);
      ctx.restore();
      return;
    }

    const z = this.zoom;
    const lc = this.lightCtx;
    lc.globalCompositeOperation = 'source-over';
    lc.fillStyle = tod === 'dusk' ? 'rgb(154, 150, 186)' : 'rgb(78, 88, 146)';
    lc.fillRect(0, 0, this.gw, this.gh);

    lc.globalCompositeOperation = 'lighter';
    const addPool = (wx: number, wy: number, wz: number, radius: number, rgba: string) => {
      const [sx, sy] = this.worldToScreen(wx, wy, wz);
      const rad = Math.max(8, radius * z);
      const g = lc.createRadialGradient(sx, sy, 1, sx, sy, rad);
      g.addColorStop(0, rgba);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      lc.fillStyle = g;
      lc.fillRect(sx - rad, sy - rad, rad * 2, rad * 2);
    };

    for (const [lx, ly] of this.lampCoords) {
      addPool(lx, ly, 8, 34, 'rgba(255, 200, 120, 0.52)');
    }
    addPool(0, 0, 10, 42, 'rgba(255, 196, 130, 0.35)');

    for (let i = 0; i < s.board.length; i++) {
      if (!s.owner[i] || s.mortgaged[i]) continue;
      const r = this.rects[i];
      const lvl = s.houses[i] || 0;
      const rad = 18 + lvl * 6;
      const strength = tod === 'night' ? 0.45 + lvl * 0.1 : 0.3 + lvl * 0.07;
      addPool(r.cx, r.cy, 4 + lvl * 2, rad, `rgba(255, 212, 132, ${Math.min(0.95, strength)})`);
    }

    for (let pIdx = 0; pIdx < s.players.length; pIdx++) {
      const pl = s.players[pIdx];
      if (pl.out) continue;
      const [wx, wy] =
        this.hop && this.hop.who === pl.id ? [this.hop.wx, this.hop.wy] : this.tokenWorldPos(pl.pos, pIdx);
      addPool(wx, wy, 4, 24, 'rgba(255, 236, 175, 0.55)');
    }

    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(this.lightCanvas, 0, 0);
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = tod === 'dusk' ? 0.72 : 1;
    for (const it of items) {
      if (!it.model.hasGlow) continue;
      if (it.qIndex !== null) {
        const b = it.model.cardinal[it.qIndex];
        if (b.glow) {
          ctx.drawImage(
            b.glow,
            Math.round(it.sx - b.ax * z),
            Math.round(it.sy - b.ay * z),
            Math.round(b.glow.width * z),
            Math.round(b.glow.height * z),
          );
        }
      } else {
        drawStackLive(ctx, it.model, it.sx, it.sy, it.angle, { ...it.live, glowPass: true, scale: z });
      }
    }
    ctx.restore();
  }

  private povPlayerIndex(s: State): number {
    const cur = s.players[s.turn];
    if (cur && !cur.isAi && !cur.out) return s.turn;
    const humanIdx = s.players.findIndex((p) => !p.isAi && !p.out);
    return humanIdx >= 0 ? humanIdx : s.turn;
  }

  private syncFpvCamera(s: State, dt: number, reducedMotion: boolean): void {
    const povIdx = this.povPlayerIndex(s);
    const pov = s.players[povIdx] ?? s.players[0];
    const r = this.rects[pov.pos] ?? this.rects[0];
    const edge = r.edge;
    const edgeYaws = [Math.PI, -Math.PI / 2, 0, Math.PI / 2];
    const baseEdgeYaw = edgeYaws[edge];
    const targetYaw = baseEdgeYaw + 0.11; // Subtle inward gaze frames both street ahead & courtyard landmarks

    let tx = r.cx;
    let ty = r.cy;
    let hopZ = 0;
    if (this.hop && this.hop.who === pov.id) {
      tx = this.hop.wx;
      ty = this.hop.wy;
      hopZ = this.hop.zLift;
    }

    // Sit slightly behind the player's tile along street direction at elevated driver eye height
    const camTargetX = tx - Math.cos(baseEdgeYaw) * 11;
    const camTargetY = ty - Math.sin(baseEdgeYaw) * 11;
    const camTargetZ = 14.2 + hopZ * 0.65;

    if (!this.fpvInit || reducedMotion) {
      this.fpvX = camTargetX;
      this.fpvY = camTargetY;
      this.fpvZ = camTargetZ;
      this.fpvYaw = targetYaw;
      this.fpvBank = 0;
      this.fpvInit = true;
      return;
    }

    const k = Math.min(1, dt * 8.5);
    this.fpvX += (camTargetX - this.fpvX) * k;
    this.fpvY += (camTargetY - this.fpvY) * k;
    this.fpvZ += (camTargetZ - this.fpvZ) * Math.min(1, dt * 14);

    let dYaw = targetYaw - this.fpvYaw;
    while (dYaw > Math.PI) dYaw -= Math.PI * 2;
    while (dYaw < -Math.PI) dYaw += Math.PI * 2;
    this.fpvYaw += dYaw * Math.min(1, dt * 6.5);
    this.fpvBank = Math.max(-0.08, Math.min(0.08, dYaw * 0.12));
  }

  private renderFpv(
    s: State,
    rb: RoadbookItem[],
    tod: 'day' | 'sunset' | 'dusk' | 'night',
    shadowAlpha: number,
  ): void {
    const ctx = this.ctx;
    const gw = this.gw;
    const gh = this.gh;
    const hor = this.fpvHorizon;
    const focal = this.fpvFocal;
    const yaw = this.fpvYaw + this.fpvLookOffset;
    const dirX = Math.cos(yaw);
    const dirY = Math.sin(yaw);
    const rightX = -dirY;
    const rightY = dirX;
    const pack = COUNTRIES[this.countryId];

    const shakeMag = this.shake * this.shake * 6;
    const sxOff = shakeMag > 0 ? Math.round((Math.random() - 0.5) * 2 * shakeMag) : 0;
    const syOff = shakeMag > 0 ? Math.round((Math.random() - 0.5) * 2 * shakeMag) : 0;

    ctx.imageSmoothingEnabled = false;

    // 1. Atmospheric Sky, Celestial Body & Parallax Horizon Hills
    const sky = ctx.createLinearGradient(0, 0, 0, hor + 2);
    let fogR = 140;
    let fogG = 188;
    let fogB = 224;
    let mulR = 1;
    let mulG = 1;
    let mulB = 1;

    if (tod === 'day') {
      sky.addColorStop(0, '#1f5a96');
      sky.addColorStop(0.65, '#4c8ec7');
      sky.addColorStop(1, '#98c7e8');
      fogR = 148;
      fogG = 196;
      fogB = 230;
    } else if (tod === 'sunset') {
      sky.addColorStop(0, '#2c1e4a');
      sky.addColorStop(0.48, '#9e3842');
      sky.addColorStop(0.82, '#e87338');
      sky.addColorStop(1, '#ffc478');
      fogR = 236;
      fogG = 142;
      fogB = 88;
      mulR = 1.04;
      mulG = 0.82;
      mulB = 0.64;
    } else if (tod === 'dusk') {
      sky.addColorStop(0, '#14162b');
      sky.addColorStop(0.6, '#2f2d54');
      sky.addColorStop(1, '#6e4e6e');
      fogR = 88;
      fogG = 72;
      fogB = 108;
      mulR = 0.66;
      mulG = 0.64;
      mulB = 0.8;
    } else {
      sky.addColorStop(0, '#090b17');
      sky.addColorStop(0.65, '#131936');
      sky.addColorStop(1, '#222d57');
      fogR = 28;
      fogG = 38;
      fogB = 74;
      mulR = 0.4;
      mulG = 0.46;
      mulB = 0.72;
    }
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, gw, hor + 4);

    // Stars at dusk/night, or sun/moon disc
    if (tod === 'night' || tod === 'dusk') {
      ctx.fillStyle = tod === 'night' ? 'rgba(243,240,230,0.85)' : 'rgba(243,240,230,0.4)';
      for (let st = 0; st < 42; st++) {
        const starAz = hash2(st, 3, 77) * Math.PI * 2;
        let dAz = starAz - yaw;
        while (dAz > Math.PI) dAz -= Math.PI * 2;
        while (dAz < -Math.PI) dAz += Math.PI * 2;
        const sx = gw * 0.5 + dAz * (focal * 0.9);
        const sy = 8 + hash2(st, 9, 77) * (hor - 24);
        if (sx >= 0 && sx < gw) ctx.fillRect(Math.round(sx), Math.round(sy), 1, 1);
      }
    }
    // Celestial disc (Sun or Moon)
    {
      const sunAz = tod === 'sunset' ? -0.9 : 0.8;
      let dAz = sunAz - yaw;
      while (dAz > Math.PI) dAz -= Math.PI * 2;
      while (dAz < -Math.PI) dAz += Math.PI * 2;
      const sunX = gw * 0.5 + dAz * focal;
      const sunY = tod === 'sunset' ? hor - 16 : Math.floor(hor * 0.36);
      if (sunX > -30 && sunX < gw + 30) {
        ctx.fillStyle = tod === 'sunset' ? '#ffd23f' : tod === 'night' ? '#e8eefc' : '#fff4c2';
        ctx.beginPath();
        ctx.arc(sunX, sunY, tod === 'sunset' ? 13 : 8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Distant parallax mountain/city horizon ridge
    ctx.fillStyle =
      tod === 'day'
        ? '#5b88ab'
        : tod === 'sunset'
          ? '#5e2b3d'
          : tod === 'dusk'
            ? '#24223d'
            : '#11162e';
    ctx.beginPath();
    ctx.moveTo(0, hor + 2);
    for (let x = 0; x <= gw; x += 8) {
      const worldAz = yaw + (x - gw * 0.5) / focal;
      const h =
        Math.sin(worldAz * 3) * 6 +
        Math.cos(worldAz * 7 + 1.3) * 4 +
        Math.sin(worldAz * 13) * 2 +
        10;
      ctx.lineTo(x, Math.round(hor - Math.max(2, h)));
    }
    ctx.lineTo(gw, hor + 2);
    ctx.closePath();
    ctx.fill();

    // 2. Mode-7 Perspective Scanline Ground Plane from this.groundPixels
    if (this.fpvFloorImg && this.groundPixels.length > 0) {
      const dst = this.fpvFloorImg.data;
      const src32 = this.groundPixels;
      const gW = this.groundW;
      const gH = this.groundH;
      const halfGW = gW * 0.5;
      const halfGH = gH * 0.5;
      const seaRgb = hexToRgb(pack.water[0]);
      const seaRgb2 = hexToRgb(pack.water[1]);

      for (let sy = hor; sy < gh; sy++) {
        const rowDenom = Math.max(0.8, sy - hor + 0.6);
        const depth = (this.fpvZ * focal) / rowDenom;
        const fogT = Math.max(0, Math.min(0.92, (depth - 90) / 340));
        const invFog = 1 - fogT;

        const baseLat = (-gw * 0.5 * depth) / focal;
        const stepLat = depth / focal;
        let wx = this.fpvX + dirX * depth + rightX * baseLat;
        let wy = this.fpvY + dirY * depth + rightY * baseLat;
        const stepWX = rightX * stepLat;
        const stepWY = rightY * stepLat;

        let pi = sy * gw * 4;
        for (let sx = 0; sx < gw; sx++) {
          const gx = (wx + halfGW) | 0;
          const gy = (wy + halfGH) | 0;
          let r: number;
          let g: number;
          let b: number;

          if (gx >= 0 && gx < gW && gy >= 0 && gy < gH) {
            const c32 = src32[gy * gW + gx];
            r = c32 & 255;
            g = (c32 >> 8) & 255;
            b = (c32 >> 16) & 255;
          } else {
            const wave = (((wx >> 3) + (wy >> 3)) & 1) === 0 ? seaRgb : seaRgb2;
            r = wave[0];
            g = wave[1];
            b = wave[2];
          }

          let lr = mulR;
          let lg = mulG;
          let lb = mulB;
          if (tod === 'night' || tod === 'dusk') {
            // Boost warm streetlight illumination along the board track perimeter
            const onTrack =
              Math.abs(wx) <= this.halfW + 4 &&
              Math.abs(wy) <= this.halfH + 4 &&
              (Math.abs(wx) >= this.halfW - 2 * U - 4 || Math.abs(wy) >= this.halfH - 2 * U - 4);
            if (onTrack) {
              lr = Math.min(1.05, lr + 0.42);
              lg = Math.min(0.98, lg + 0.34);
              lb = Math.min(0.92, lb + 0.18);
            }
          }

          dst[pi] = Math.round(r * lr * invFog + fogR * fogT);
          dst[pi + 1] = Math.round(g * lg * invFog + fogG * fogT);
          dst[pi + 2] = Math.round(b * lb * invFog + fogB * fogT);
          dst[pi + 3] = 255;

          wx += stepWX;
          wy += stepWY;
          pi += 4;
        }
      }
      ctx.putImageData(this.fpvFloorImg, sxOff, syOff, 0, hor, gw, gh - hor);
    }

    ctx.save();
    ctx.translate(sxOff, syOff);
    if (Math.abs(this.fpvBank) > 0.002) {
      ctx.translate(gw * 0.5, hor);
      ctx.rotate(this.fpvBank);
      ctx.translate(-gw * 0.5, -hor);
    }

    // 3. 3D Floor Overlays: Owner bands, Roadbook highlights, Selected/Hovered tile outlines
    this.drawFpvFloorOverlays(ctx, s, rb);

    // 4. Collect & Depth-Sort 3D Perspective Voxel Objects (far -> near)
    type FpvItem = {
      depth: number;
      sx: number;
      sy: number;
      pScale: number;
      model: VoxelModel;
      localAngle: number;
      maxSlices?: number;
      spread?: number;
    };
    const fpvItems: FpvItem[] = [];
    const houses = this.catalog.housesFor(s.countryId);
    const cheering = this.cheerTimer > 0 && Math.floor(performance.now() / 160) % 2 === 0;

    for (const p of this.props) {
      const proj = this.projectFpv(p.wx, p.wy, 0);
      if (!proj) continue;
      const [sx, sy, depth, pScale] = proj;
      if (depth > 430 || sx < -130 || sx > gw + 130) continue;
      const model = p.isSpectator ? this.catalog.spectator[cheering ? 1 : 0] : p.model;
      fpvItems.push({
        depth,
        sx,
        sy,
        pScale,
        model,
        localAngle: -(yaw + Math.PI / 2) + p.qOffset * (Math.PI / 2),
      });
    }

    for (let i = 0; i < s.board.length; i++) {
      const owner = s.owner[i];
      if (!owner) continue;
      const t = s.board[i];
      const r = this.rects[i];
      const proj = this.projectFpv(r.bx, r.by, 0);
      if (!proj) continue;
      const [sx, sy, depth, pScale] = proj;
      if (depth > 430 || sx < -130 || sx > gw + 130) continue;
      const localAngle = -(yaw + Math.PI / 2) + r.edge * (Math.PI / 2);

      if (t.kind === 'lot') {
        const lvl = this.rising && this.rising.tile === i ? this.rising.level : s.houses[i] || 0;
        if (lvl > 0) {
          const model = houses[t.zone][lvl - 1];
          const maxSlices =
            this.rising && this.rising.tile === i
              ? Math.max(1, Math.ceil(model.sz * Math.min(1, this.rising.progress)))
              : undefined;
          fpvItems.push({ depth, sx, sy, pScale, model, localAngle, maxSlices });
        }
      } else if (t.kind === 'station' && !s.mortgaged[i]) {
        fpvItems.push({ depth, sx, sy, pScale, model: this.catalog.station, localAngle });
      } else if (t.kind === 'utility' && !s.mortgaged[i]) {
        fpvItems.push({ depth, sx, sy, pScale, model: this.catalog.utility, localAngle });
      }
    }

    const povIdx = this.povPlayerIndex(s);
    const showOwnBody = Math.abs(this.fpvLookOffset) > 0.85;
    for (let pIdx = 0; pIdx < s.players.length; pIdx++) {
      if (pIdx === povIdx && !showOwnBody) continue;
      const pl = s.players[pIdx];
      if (pl.out) continue;
      let wx: number;
      let wy: number;
      let zLift = 0;
      let spread = 1;
      if (this.hop && this.hop.who === pl.id) {
        wx = this.hop.wx;
        wy = this.hop.wy;
        zLift = this.hop.zLift;
        spread = this.hop.spread;
      } else {
        [wx, wy] = this.tokenWorldPos(pl.pos, pIdx);
      }
      const proj = this.projectFpv(wx, wy, zLift);
      if (!proj) continue;
      const [sx, sy, depth, pScale] = proj;
      if (depth > 420 || sx < -120 || sx > gw + 120) continue;
      const edge = this.rects[pl.pos]?.edge ?? 0;
      const worldHeading = [Math.PI, -Math.PI / 2, 0, Math.PI / 2][edge];
      fpvItems.push({
        depth,
        sx,
        sy,
        pScale,
        model: this.catalog.tokens[pl.pat % this.catalog.tokens.length],
        localAngle: -(yaw + Math.PI / 2) + worldHeading,
        spread,
      });
    }

    fpvItems.sort((a, b) => b.depth - a.depth);

    for (const it of fpvItems) {
      const sc = Math.min(4.2, it.pScale * 0.96);
      const sqLocal = Math.max(0.38, Math.min(0.68, (this.fpvZ * 1.6) / it.depth));
      const step = it.depth > 210 ? 2 : 1;

      // Ground contact shadow
      ctx.save();
      ctx.fillStyle = `rgba(10, 11, 18, ${shadowAlpha.toFixed(2)})`;
      const radX = Math.max(2, it.model.sx * sc * 0.48);
      const radY = Math.max(1.2, radX * sqLocal);
      ctx.beginPath();
      ctx.ellipse(it.sx + sc * 1.4, it.sy + sc * 0.6, radX, radY, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Slight atmospheric fade on very distant structures
      const distAlpha = it.depth > 250 ? Math.max(0.35, 1 - (it.depth - 250) / 220) : 1;
      ctx.save();
      if (distAlpha < 1) ctx.globalAlpha = distAlpha;
      drawStackLive(ctx, it.model, Math.round(it.sx), Math.round(it.sy), it.localAngle, {
        scale: sc,
        sq: sqLocal,
        spread: it.spread ?? 0.96,
        maxSlices: it.maxSlices,
        shadowAlpha: 0,
        sliceStep: step,
      });
      if ((tod === 'dusk' || tod === 'night') && it.model.hasGlow) {
        ctx.globalAlpha = tod === 'dusk' ? 0.75 * distAlpha : distAlpha;
        drawStackLive(ctx, it.model, Math.round(it.sx), Math.round(it.sy), it.localAngle, {
          scale: sc,
          sq: sqLocal,
          spread: it.spread ?? 0.96,
          maxSlices: it.maxSlices,
          shadowAlpha: 0,
          sliceStep: step,
          glowPass: true,
        });
      }
      ctx.restore();
    }

    // 5. True 3D Perspective Dice on Center Island
    this.drawDiceFpv(ctx);

    // 6. 3D Particles & Flying Coins
    this.drawParticlesAndCoins(ctx);

    // 7. Floating 3D Street Signposts for upcoming tiles ahead
    this.drawFpvSignposts(ctx, s);

    // 8. First-Person Vehicle Hood / Handlebar Nose at bottom center when looking ahead
    if (!showOwnBody && s.players[povIdx] && !s.players[povIdx].out) {
      const pov = s.players[povIdx];
      const bob = this.hop && this.hop.who === pov.id ? this.hop.zLift * 0.45 : 0;
      const hoodModel = this.catalog.tokens[pov.pat % this.catalog.tokens.length];
      const steerOffset = -this.fpvLookOffset * 28;
      drawStackLive(ctx, hoodModel, Math.round(gw * 0.5 + steerOffset), Math.round(gh + 12 - bob), Math.PI, {
        scale: 2.35,
        sq: 0.48,
        spread: 0.95,
        shadowAlpha: 0,
      });
    }

    ctx.restore();
  }

  private fillQuadFpv(
    ctx: CanvasRenderingContext2D,
    corners: Array<[number, number]>,
    fill: string | null,
    stroke: string | null,
    lineW = 1.5,
  ): void {
    const pts: Array<[number, number]> = [];
    for (const [wx, wy] of corners) {
      const p = this.projectFpv(wx, wy, 0.15);
      if (!p) return;
      pts.push([p[0], p[1]]);
    }
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    ctx.lineTo(pts[1][0], pts[1][1]);
    ctx.lineTo(pts[2][0], pts[2][1]);
    ctx.lineTo(pts[3][0], pts[3][1]);
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineW;
      ctx.stroke();
    }
  }

  private drawFpvFloorOverlays(ctx: CanvasRenderingContext2D, s: State, rb: RoadbookItem[]): void {
    for (let i = 0; i < s.board.length; i++) {
      const ownerId = s.owner[i];
      if (!ownerId) continue;
      const r = this.rects[i];
      const pl = s.players.find((p) => p.id === ownerId);
      const col = PAT_STROKES[(pl ? pl.pat : 0) % PAT_STROKES.length];
      const x0 = r.cx - r.w / 2;
      const y0 = r.cy - r.h / 2;
      let sx = x0 + 1;
      let sy = y0 + r.h - 5;
      let sw = r.w - 2;
      let sh = 4;
      if (r.edge === 1) {
        sx = x0 + 1;
        sy = y0 + 1;
        sw = 4;
        sh = r.h - 2;
      } else if (r.edge === 2) {
        sx = x0 + 1;
        sy = y0 + 1;
        sw = r.w - 2;
        sh = 4;
      } else if (r.edge === 3) {
        sx = x0 + r.w - 5;
        sy = y0 + 1;
        sw = 4;
        sh = r.h - 2;
      }
      ctx.save();
      if (s.mortgaged[i]) ctx.globalAlpha = 0.4;
      this.fillQuadFpv(
        ctx,
        [
          [sx, sy],
          [sx + sw, sy],
          [sx + sw, sy + sh],
          [sx, sy + sh],
        ],
        col,
        '#11131a',
        1,
      );
      ctx.restore();
    }

    const activePlayer = s.players[s.turn];
    if (s.phase === 'roll' && activePlayer && !activePlayer.isAi) {
      for (const item of rb) {
        if (item.status !== 'danger' && item.status !== 'free') continue;
        const r = this.rects[item.tile];
        const x0 = r.cx - r.w / 2 + 2;
        const y0 = r.cy - r.h / 2 + 2;
        const w = r.w - 4;
        const h = r.h - 4;
        this.fillQuadFpv(
          ctx,
          [
            [x0, y0],
            [x0 + w, y0],
            [x0 + w, y0 + h],
            [x0, y0 + h],
          ],
          item.status === 'danger' ? 'rgba(255, 90, 90, 0.36)' : 'rgba(70, 217, 138, 0.22)',
          null,
        );
      }
    }

    for (const idx of [this.hoveredTile, this.selectedTile]) {
      if (idx === null || !this.rects[idx]) continue;
      const r = this.rects[idx];
      const x0 = r.cx - r.w / 2 + 0.5;
      const y0 = r.cy - r.h / 2 + 0.5;
      this.fillQuadFpv(
        ctx,
        [
          [x0, y0],
          [x0 + r.w - 1, y0],
          [x0 + r.w - 1, y0 + r.h - 1],
          [x0, y0 + r.h - 1],
        ],
        'rgba(255, 210, 63, 0.16)',
        idx === this.selectedTile ? '#ffd23f' : '#ff5a1f',
        2,
      );
    }
  }

  private drawDiceFpv(ctx: CanvasRenderingContext2D): void {
    const dt = this.diceThrow;
    if (!dt) return;

    const t = Math.max(0, Math.min(1, dt.t));
    const launchVectors: Array<[number, number]> = [
      [10, this.halfH * 0.62],
      [-this.halfW * 0.62, 10],
      [-10, -this.halfH * 0.62],
      [this.halfW * 0.62, -10],
    ];
    const [ox, oy] = launchVectors[dt.fromEdge & 3];
    const landSpots: Array<[number, number]> = [
      [-15, 9],
      [15, -5],
    ];

    for (let idx = 0; idx < 2; idx++) {
      const val = dt.d[idx];
      const [lx, ly] = landSpots[idx];
      const localT = idx === 0 ? t : Math.max(0, Math.min(1, (t - 0.04) / 0.96));
      const moveEase = 1 - Math.pow(1 - localT, 2.4);
      const spinEase = 1 - Math.pow(1 - localT, 3.1);

      const startX = ox + (idx === 0 ? -12 : 12);
      const startY = oy + (idx === 0 ? 8 : -8);
      const bow = Math.sin(moveEase * Math.PI) * (idx === 0 ? -7 : 7);
      const wx = startX + (lx - startX) * moveEase + bow;
      const wy = startY + (ly - startY) * moveEase - bow * 0.5;
      const { zLift, squash } = this.diceBounceCurve(localT);

      const centerProj = this.projectFpv(wx, wy, zLift + 5);
      if (!centerProj) continue;
      const [, , centerDepth, pScale] = centerProj;
      if (centerDepth > 360) continue;

      const [tRx, tRy] = FACE_UP_EULER[val] ?? [0, 0];
      const tRz = idx === 0 ? 0.28 : -0.42;
      const dir = idx === 0 ? 1 : -1;
      const rx = tRx + (1 - spinEase) * Math.PI * 4 * dir;
      const ry = tRy + (1 - spinEase) * Math.PI * 2 * -dir;
      const rz = tRz + (1 - spinEase) * Math.PI * 3 * dir;

      const rCube = 5.4;
      const stretchXY = 1 + squash * 0.5;
      const scaleZ = 1 - squash;
      const zCenter = zLift + rCube * scaleZ;

      // Ground shadow
      const shProj = this.projectFpv(wx, wy, 0.1);
      if (shProj) {
        const shR = Math.max(2, rCube * shProj[3] * Math.max(0.4, 1 - zLift / 75));
        ctx.save();
        ctx.fillStyle = 'rgba(10, 11, 18, 0.34)';
        ctx.beginPath();
        ctx.ellipse(shProj[0], shProj[1], shR, shR * 0.45, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      const projVerts: Array<[number, number, number] | null> = CUBE_VERTS.map(([vx, vy, vz]) => {
        const [x3, y3, z3] = rot3D(vx, vy, vz, rx, ry, rz);
        const p = this.projectFpv(wx + x3 * rCube * stretchXY, wy + y3 * rCube * stretchXY, zCenter + z3 * rCube * scaleZ);
        return p ? [p[0], p[1], p[2]] : null;
      });
      if (projVerts.some((v) => v === null)) continue;
      const pv = projVerts as Array<[number, number, number]>;

      // Camera-to-die view vector for accurate 3D backface culling
      const vxCam = this.fpvX - wx;
      const vyCam = this.fpvY - wy;
      const vzCam = this.fpvZ - zCenter;
      const vLen = Math.hypot(vxCam, vyCam, vzCam) || 1;

      const visible: Array<{ face: DieFaceDef; depth: number; shade: number }> = [];
      for (const face of DIE_FACES) {
        const [nx, ny, nz] = rot3D(face.n[0], face.n[1], face.n[2], rx, ry, rz);
        const dot = (nx * vxCam + ny * vyCam + nz * vzCam) / vLen;
        if (dot <= 0.04) continue;
        const lightDot = nx * -0.45 + ny * -0.35 + nz * 0.82;
        const shade = Math.max(0.68, Math.min(1.04, 0.84 + lightDot * 0.2));
        const dAvg = (pv[face.verts[0]][2] + pv[face.verts[1]][2] + pv[face.verts[2]][2] + pv[face.verts[3]][2]) * 0.25;
        visible.push({ face, depth: dAvg, shade });
      }
      visible.sort((a, b) => b.depth - a.depth);

      for (const { face, shade } of visible) {
        const p0 = pv[face.verts[0]];
        const p1 = pv[face.verts[1]];
        const p2 = pv[face.verts[2]];
        const p3 = pv[face.verts[3]];
        ctx.beginPath();
        ctx.moveTo(p0[0], p0[1]);
        ctx.lineTo(p1[0], p1[1]);
        ctx.lineTo(p2[0], p2[1]);
        ctx.lineTo(p3[0], p3[1]);
        ctx.closePath();
        ctx.fillStyle = `rgb(${Math.min(255, Math.round(244 * shade))},${Math.min(255, Math.round(240 * shade))},${Math.min(255, Math.round(226 * shade))})`;
        ctx.fill();
        ctx.lineWidth = Math.max(1, Math.min(2.2, pScale * 0.45));
        ctx.strokeStyle = 'rgb(22, 20, 34)';
        ctx.stroke();

        const [ux, uy, uz] = rot3D(face.u[0], face.u[1], face.u[2], rx, ry, rz);
        const [vx, vy, vz] = rot3D(face.v[0], face.v[1], face.v[2], rx, ry, rz);
        const [nx, ny, nz] = rot3D(face.n[0], face.n[1], face.n[2], rx, ry, rz);
        const isRed = face.val === 1 || face.val === 4;
        const pipRad = Math.max(0.9, (face.val === 1 ? 1.55 : 0.95) * pScale);
        ctx.fillStyle = isRed ? '#d92b1e' : '#161822';
        for (const [pu, pvCoord] of PIP_UV[face.val]) {
          const pxW = wx + (nx + ux * pu + vx * pvCoord) * rCube * stretchXY;
          const pyW = wy + (ny + uy * pu + vy * pvCoord) * rCube * stretchXY;
          const pzW = zCenter + (nz + uz * pu + vz * pvCoord) * rCube * scaleZ;
          const pp = this.projectFpv(pxW, pyW, pzW);
          if (!pp) continue;
          ctx.beginPath();
          ctx.arc(pp[0], pp[1], pipRad, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  private drawFpvSignposts(ctx: CanvasRenderingContext2D, s: State): void {
    this.fpvSignHits = [];
    const candidates: Array<{ idx: number; sx: number; sy: number; topY: number; depth: number }> = [];

    for (let i = 0; i < s.board.length; i++) {
      const r = this.rects[i];
      const baseP = this.projectFpv(r.cx, r.cy, 0);
      if (!baseP) continue;
      const [sx, sy, depth] = baseP;
      const priority = i === this.selectedTile || i === this.hoveredTile;
      if ((!priority && (depth < 14 || depth > 135)) || sx < 34 || sx > this.gw - 34) continue;
      const lvl = s.houses[i] || 0;
      const postWorldZ = lvl > 0 ? 12 + lvl * 3.5 : 11;
      const topP = this.projectFpv(r.cx, r.cy, postWorldZ);
      if (!topP) continue;
      candidates.push({ idx: i, sx, sy, topY: topP[1], depth: priority ? depth * 0.25 : depth });
    }

    candidates.sort((a, b) => a.depth - b.depth);
    const top5 = candidates.slice(0, 5);

    ctx.save();
    ctx.font = '700 8px "Barlow Semi Condensed", sans-serif';
    ctx.textBaseline = 'middle';

    // Pre-layout sign boxes closest-first so farther signs step cleanly above closer ones without overlapping
    const laidOut: Array<{ c: (typeof top5)[number]; label: string; bx: number; by: number; tw: number; th: number }> = [];
    for (const c of top5) {
      const t = s.board[c.idx];
      const ownerId = s.owner[c.idx];
      const owner = ownerId ? s.players.find((p) => p.id === ownerId) : null;
      const priceTag = 'price' in t ? (owner ? `${owner.initial}` : `${t.price}đ`) : '';
      const shortName = t.name.length > 16 ? t.name.slice(0, 15) + '…' : t.name;
      const label = `#${c.idx} ${shortName}${priceTag ? ' · ' + priceTag : ''}`;

      const tw = Math.ceil(ctx.measureText(label).width) + 8;
      const th = 13;
      const bx = Math.round(Math.max(4, Math.min(this.gw - tw - 4, c.sx - tw / 2)));
      let by = Math.round(Math.max(36, c.topY - th));

      for (const prev of laidOut) {
        if (bx < prev.bx + prev.tw + 2 && bx + tw + 2 > prev.bx && Math.abs(by - prev.by) < th + 2) {
          by = Math.max(24, prev.by - th - 2);
        }
      }
      laidOut.push({ c, label, bx, by, tw, th });
    }

    laidOut.reverse(); // Draw farthest -> closest
    for (const { c, label, bx, by, tw, th } of laidOut) {
      const t = s.board[c.idx];
      const ownerId = s.owner[c.idx];
      const owner = ownerId ? s.players.find((p) => p.id === ownerId) : null;

      ctx.strokeStyle = 'rgba(243, 240, 230, 0.65)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(Math.round(c.sx), Math.round(c.sy));
      ctx.lineTo(Math.round(c.sx), by + th);
      ctx.stroke();

      ctx.fillStyle = c.idx === this.selectedTile ? '#ffd23f' : '#f3f0e6';
      ctx.fillRect(bx, by, tw, th);
      ctx.strokeStyle = '#181a24';
      ctx.strokeRect(bx + 0.5, by + 0.5, tw - 1, th - 1);

      const stripeCol =
        owner ? owner.color : 'group' in t ? (GROUP_META[t.group]?.color ?? '#ff5a1f') : '#ff5a1f';
      ctx.fillStyle = stripeCol;
      ctx.fillRect(bx + 1, by + 1, tw - 2, 2);

      ctx.fillStyle = '#11131a';
      ctx.fillText(label, bx + 4, by + th * 0.58);

      this.fpvSignHits.push({ x: bx, y: by, w: tw, h: th, tile: c.idx });
    }
    ctx.restore();
  }
}
