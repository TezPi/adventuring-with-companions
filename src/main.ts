import { SoundSynth } from './audio.ts';
import { COUNTRIES, GROUP_META, buildCountryBoard, type CountryId, type Tile } from './board.ts';
import { DioramaRenderer, type TimeMode, type ViewMode } from './render.ts';
import {
  BAIL_COST,
  PLAYER_SLOTS,
  aiAction,
  buildCost,
  canBuild,
  canMortgage,
  canSellHouse,
  canUnmortgage,
  createInitialState,
  defaultMatchConfig,
  hasLiquidatable,
  jailIndexOf,
  medalOf,
  netWorth,
  ownsFullGroup,
  primaryHumanId,
  rentOf,
  roadbook,
  standingsOf,
  step,
  unmortgageCost,
  type Action,
  type Ev,
  type MatchConfig,
  type PlayerSlotSetup,
  type State,
} from './rules.ts';

const SAVE_KEY = 'ctp_tezpi_save_v2';

type SavePayload = {
  v: 2;
  state: State;
  setup: Required<MatchConfig>;
  muted: boolean;
  timeMode: TimeMode;
  viewMode?: ViewMode;
};

function defaultSetup(): Required<MatchConfig> {
  const base = defaultMatchConfig();
  return {
    countryId: base.countryId,
    extraTiles: 0,
    customNames: [],
    players: base.players!,
  };
}

function loadSaved(): SavePayload | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavePayload>;
    if (
      parsed.v !== 2 ||
      !parsed.state ||
      !Array.isArray(parsed.state.players) ||
      parsed.state.players.length < 2 ||
      parsed.state.players.length > 6 ||
      typeof parsed.state.round !== 'number' ||
      !parsed.state.countryId ||
      !COUNTRIES[parsed.state.countryId]
    ) {
      return null;
    }
    if (!Array.isArray(parsed.state.board) || parsed.state.board.length < 24) {
      parsed.state.board = buildCountryBoard(parsed.state.countryId, parsed.state.extraTiles ?? 0);
    }
    return {
      v: 2,
      state: parsed.state,
      setup: parsed.setup ?? defaultSetup(),
      muted: Boolean(parsed.muted),
      timeMode: parsed.timeMode ?? 'auto',
      viewMode: parsed.viewMode === 'fpv' ? 'fpv' : 'diorama',
    };
  } catch {
    return null;
  }
}

let setupDraft: Required<MatchConfig> = defaultSetup();
let showCustomPlacesBox = false;

function persist(state: State, muted: boolean, timeMode: TimeMode): void {
  try {
    const payload: SavePayload = {
      v: 2,
      state,
      setup: setupDraft,
      muted,
      timeMode,
      viewMode: renderer?.viewMode ?? 'diorama',
    };
    localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

const canvas = document.getElementById('world') as HTMLCanvasElement;
const fxLayer = document.getElementById('fx-layer') as HTMLDivElement;
const hudEl = document.getElementById('hud') as HTMLDivElement;

const sfx = new SoundSynth();
const savedBoot = loadSaved();
if (savedBoot) {
  setupDraft = structuredClone(savedBoot.setup);
  sfx.setMuted(savedBoot.muted);
}

let hasResumableMatch = Boolean(
  savedBoot &&
    savedBoot.state.phase !== 'over' &&
    (savedBoot.state.round > 1 || Object.keys(savedBoot.state.owner).length > 0 || savedBoot.state.turn > 0),
);

let game: State = savedBoot
  ? savedBoot.state
  : createInitialState((Date.now() & 0x7fffffff) || 20261214, setupDraft);
let shown: State = structuredClone(game);

const renderer = new DioramaRenderer(canvas, game.countryId, game.board);
if (savedBoot) {
  renderer.timeMode = savedBoot.timeMode;
  renderer.viewMode = savedBoot.viewMode ?? 'diorama';
}

let showTitle = true;
let showDrawer = false;
let busy = false;
let fastForwardAi = false;
let matchEpoch = 0;
let toastText: { title: string; sub?: string; tone?: 'sun' | 'paper' } | null = null;
let diceBanner: string | null = null;

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function sleep(ms: number): Promise<void> {
  if (ms <= 4) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function esc(str: string): string {
  return str.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

// Active viewer: current human player in hotseat, or primary human while AI is taking its turn
function viewerPlayerOf(s: State) {
  const cur = s.players[s.turn];
  if (cur && !cur.isAi) return cur;
  return s.players.find((p) => !p.isAi && !p.out) ?? s.players.find((p) => !p.isAi) ?? s.players[0];
}

function previewDraftOnDiorama(): void {
  const previewState = createInitialState(20261214, setupDraft);
  renderer.configureBoard(previewState.countryId, previewState.board);
  if (!hasResumableMatch) {
    game = previewState;
    shown = structuredClone(previewState);
  }
}

function setDraftPlayerCount(count: number): void {
  const clamped = Math.max(2, Math.min(6, count));
  const cur: PlayerSlotSetup[] = setupDraft.players.slice(0, clamped);
  while (cur.length < clamped) {
    const idx = cur.length;
    const preset = PLAYER_SLOTS[idx] ?? PLAYER_SLOTS[1];
    cur.push({ name: preset.name, isAi: idx > 0 });
  }
  setupDraft.players = cur;
}

function spawnFloatChip(tileIdx: number, text: string, cls: 'good' | 'bad' | 'sun'): void {
  const [x, y] = renderer.tileToDom(tileIdx);
  const el = document.createElement('div');
  el.className = `chip ${cls} float-chip`;
  el.textContent = text;
  el.style.left = `${Math.max(48, Math.min(window.innerWidth - 48, x))}px`;
  el.style.top = `${Math.max(48, Math.min(window.innerHeight - 48, y))}px`;
  fxLayer.appendChild(el);
  setTimeout(() => el.remove(), 1180);
}

function ownerBadgeHtml(s: State, ownerId: string | undefined): string {
  if (!ownerId) return `<span class="pix-label" style="color:#666">CHƯA CÓ CHỦ</span>`;
  const p = s.players.find((x) => x.id === ownerId);
  if (!p) return '';
  return `<span class="owner-pat pat-${p.pat}" title="${esc(p.name)}">${esc(p.initial)}</span> <strong>${esc(p.name)}</strong>`;
}

function todLabelOf(mode: TimeMode, round: number, parRounds: number): string {
  const actual = renderer.activeTimeOfDay(round, parRounds);
  const map = { day: 'NGÀY', sunset: 'HOÀNG HÔN', dusk: 'CHẠNG VẠNG', night: 'ĐÊM' };
  return mode === 'auto' ? map[actual] : `${map[actual]} (GHIM)`;
}

function startNewMatch(): void {
  matchEpoch++;
  const seed = ((Date.now() ^ Math.floor(Math.random() * 1_000_000)) >>> 0) || 20261214;
  game = createInitialState(seed, setupDraft);
  shown = structuredClone(game);
  hasResumableMatch = true;
  showTitle = false;
  showDrawer = false;
  busy = false;
  fastForwardAi = false;
  toastText = null;
  diceBanner = null;
  renderer.selectedTile = null;
  renderer.hop = null;
  renderer.rising = null;
  renderer.diceThrow = null;
  renderer.configureBoard(game.countryId, game.board);
  renderer.rotateToQuarter(0, prefersReducedMotion());
  persist(game, sfx.muted, renderer.timeMode);
  sfx.click();
  renderHud();
  if (game.players[game.turn].isAi) {
    void runTurnLoop();
  }
}

function resumeSavedMatch(): void {
  if (savedBoot && shown.countryId !== game.countryId) {
    shown = structuredClone(game);
  }
  renderer.configureBoard(game.countryId, game.board);
  showTitle = false;
  showDrawer = false;
  const viewer = viewerPlayerOf(shown);
  renderer.rotateToQuarter(shown.board[viewer.pos]?.zone ?? 0, prefersReducedMotion());
  sfx.click();
  renderHud();
  if (game.phase !== 'over' && game.players[game.turn].isAi && !busy) {
    void runTurnLoop();
  }
}

async function playEvent(ev: Ev, baseState: State, speed: number, epoch: number): Promise<void> {
  if (epoch !== matchEpoch) return;
  const reduced = prefersReducedMotion();
  const effSpeed = reduced ? Math.max(speed, 4) : speed;

  switch (ev.e) {
    case 'dice': {
      const roller = baseState.players.find((p) => p.id === ev.who);
      const fromEdge = roller ? baseState.board[roller.pos]?.zone ?? 0 : 0;
      const isDoubles = ev.d[0] === ev.d[1];

      sfx.diceRoll();
      renderer.startDiceThrow(ev.d, fromEdge);

      const dur = 920 / effSpeed;
      const tStart = performance.now();
      while (performance.now() - tStart < dur) {
        if (epoch !== matchEpoch) return;
        const p = Math.min(1, (performance.now() - tStart) / dur);
        if (renderer.diceThrow) {
          renderer.diceThrow.t = p;
          if (p >= 0.46 && !renderer.diceThrow.bounced1) {
            renderer.diceThrow.bounced1 = true;
            sfx.diceBounce(1, isDoubles);
            renderer.spawnDiceSparks(-15, 9, isDoubles);
            renderer.spawnDiceSparks(15, -5, isDoubles);
            renderer.addShake(isDoubles ? 0.24 : 0.14, reduced);
          }
          if (p >= 0.75 && !renderer.diceThrow.bounced2) {
            renderer.diceThrow.bounced2 = true;
            sfx.diceBounce(2, false);
          }
        }
        await new Promise((r) => requestAnimationFrame(r));
      }
      if (renderer.diceThrow) renderer.diceThrow.t = 1; // Keep 2.5D dice resting in courtyard!
      const sum = ev.d[0] + ev.d[1];
      diceBanner = isDoubles ? `ĐÔI ${sum}!` : String(sum);
      renderHud();
      await sleep(340 / effSpeed);
      diceBanner = null;
      renderHud();
      return;
    }

    case 'move': {
      const pIdx = baseState.players.findIndex((p) => p.id === ev.who);
      if (pIdx < 0) return;
      const mover = baseState.players[pIdx];
      const N = baseState.board.length;
      let steps = (ev.to - ev.from + N) % N;
      const backward = steps > N - 6;
      if (backward) steps = (ev.from - ev.to + N) % N;

      let cur = ev.from;
      for (let stepIdx = 0; stepIdx < steps; stepIdx++) {
        if (epoch !== matchEpoch) return;
        const next = backward ? (cur - 1 + N) % N : (cur + 1) % N;
        const [ax, ay] = renderer.tokenWorldPos(cur, pIdx);
        const [bx, by] = renderer.tokenWorldPos(next, pIdx);

        if (!mover.isAi && baseState.board[next].zone !== baseState.board[cur].zone) {
          renderer.rotateToQuarter(baseState.board[next].zone, reduced);
        }

        sfx.hop(stepIdx);
        const hopDur = Math.max(24, (steps > 16 ? 95 : 145) / effSpeed);
        const t0 = performance.now();
        while (performance.now() - t0 < hopDur) {
          if (epoch !== matchEpoch) return;
          const t = Math.min(1, (performance.now() - t0) / hopDur);
          const squash = t > 0.82 ? ((t - 0.82) / 0.18) * 0.25 : 0;
          renderer.hop = {
            who: ev.who,
            wx: ax + (bx - ax) * t,
            wy: ay + (by - ay) * t,
            zLift: reduced ? 0 : 38 * t * (1 - t),
            spread: 1 - squash,
            pitch: (0.5 - t) * 0.12,
          };
          await new Promise((r) => requestAnimationFrame(r));
        }
        const zoneId = baseState.board[next].zone;
        renderer.spawnDust(bx, by, zoneId, stepIdx === steps - 1 ? 7 : 3);
        cur = next;
      }
      renderer.hop = null;
      renderer.stampFootprint(ev.to);
      return;
    }

    case 'pay': {
      const fromPlayer = baseState.players.find((p) => p.id === ev.from);
      const toPlayer = ev.to ? baseState.players.find((p) => p.id === ev.to) : null;
      const fromTile = fromPlayer ? fromPlayer.pos : 0;
      const toTile = toPlayer ? toPlayer.pos : null;
      const coinCount = Math.max(3, Math.min(8, Math.ceil(ev.amount / 60)));

      if (fromPlayer) {
        renderer.spawnCoins(fromTile, toTile, coinCount);
        spawnFloatChip(fromTile, `-${ev.amount}Đ`, 'bad');
      }
      if (toPlayer) {
        spawnFloatChip(toPlayer.pos, `+${ev.amount}Đ`, 'good');
      }
      const humanGain = Boolean(toPlayer && !toPlayer.isAi);
      const humanPay = Boolean(fromPlayer && !fromPlayer.isAi);
      for (let i = 0; i < Math.min(4, coinCount); i++) {
        sfx.coin(humanGain || !humanPay, i);
      }
      if (ev.amount >= 250) {
        renderer.addShake(0.28, reduced);
        renderer.triggerCheer(1.4);
      }
      await sleep(420 / effSpeed);
      return;
    }

    case 'bought': {
      sfx.buy();
      spawnFloatChip(ev.tile, `MUA -${ev.price}Đ`, 'sun');
      await sleep(300 / effSpeed);
      return;
    }

    case 'built': {
      const dur = (ev.level === 5 ? 540 : 360) / effSpeed;
      const t0 = performance.now();
      let lastTick = 0;
      while (performance.now() - t0 < dur) {
        if (epoch !== matchEpoch) return;
        const p = Math.min(1, (performance.now() - t0) / dur);
        renderer.rising = { tile: ev.tile, level: ev.level, progress: p };
        if (p - lastTick >= 0.2) {
          lastTick = p;
          sfx.buildTick(p);
        }
        await new Promise((r) => requestAnimationFrame(r));
      }
      renderer.rising = null;
      sfx.thud();
      renderer.addShake(ev.level === 5 ? 0.22 : 0.11, reduced);
      if (ev.level === 5) {
        sfx.crowd();
        renderer.triggerCheer(2.2);
      }
      spawnFloatChip(ev.tile, ev.level === 5 ? 'KHÁCH SẠN!' : `NHÀ CẤP ${ev.level}`, 'sun');
      await sleep(130 / effSpeed);
      return;
    }

    case 'soldHouse': {
      sfx.back();
      spawnFloatChip(ev.tile, 'BÁN NHÀ', 'sun');
      await sleep(150 / effSpeed);
      return;
    }

    case 'mortgaged': {
      sfx.click();
      spawnFloatChip(ev.tile, ev.state ? 'CẦM CỐ' : 'ĐÃ CHUỘC', ev.state ? 'sun' : 'good');
      await sleep(150 / effSpeed);
      return;
    }

    case 'card': {
      sfx.card();
      toastText = {
        title: `${ev.deck === 'chance' ? 'CƠ HỘI' : 'KHÍ VẬN'} · ${ev.title}`,
        sub: ev.text,
        tone: ev.deck === 'chance' ? 'paper' : 'sun',
      };
      renderHud();
      await sleep(1000 / effSpeed);
      toastText = null;
      renderHud();
      return;
    }

    case 'jail': {
      sfx.jail();
      renderer.addShake(0.25, reduced);
      const p = baseState.players.find((x) => x.id === ev.who);
      const jIdx = jailIndexOf(baseState.board);
      if (p) {
        if (!p.isAi) renderer.rotateToQuarter(1, reduced);
        spawnFloatChip(jIdx, 'VÀO TÙ!', 'bad');
      }
      await sleep(400 / effSpeed);
      return;
    }

    case 'unjail': {
      sfx.click();
      spawnFloatChip(jailIndexOf(baseState.board), 'RA TÙ!', 'good');
      await sleep(200 / effSpeed);
      return;
    }

    case 'debt': {
      sfx.deny();
      const debtor = baseState.players.find((p) => p.id === ev.who);
      toastText = {
        title: `${debtor?.name ?? ''} THIẾU TIỀN TRẢ ${ev.amount}Đ`,
        sub: debtor && !debtor.isAi ? 'Hãy bán nhà hoặc cầm cố đất để thanh toán!' : 'Đang xoay xở thanh khoản...',
        tone: 'sun',
      };
      renderHud();
      await sleep(520 / effSpeed);
      toastText = null;
      return;
    }

    case 'bankrupt': {
      sfx.shatter();
      renderer.addShake(0.65, reduced);
      const victim = baseState.players.find((p) => p.id === ev.who);
      for (let i = 0; i < baseState.board.length; i++) {
        if (baseState.owner[i] === ev.who) {
          renderer.spawnShatter(i, victim?.color ?? '#ff5a5a');
        }
      }
      if (victim) renderer.spawnShatter(victim.pos, victim.color);
      toastText = { title: `${victim?.name ?? ev.who} PHÁ SẢN!`, tone: 'sun' };
      renderHud();
      await sleep(950 / Math.min(effSpeed, 2));
      toastText = null;
      return;
    }

    case 'over': {
      const tier = medalOf(game);
      sfx.medal(tier);
      const winPlayer = game.players.find((p) => p.id === ev.winner);
      if (winPlayer && !winPlayer.isAi) {
        sfx.crowd();
        renderer.triggerCheer(3.0);
      }
      return;
    }
  }
}

async function applyAndPlay(action: Action): Promise<void> {
  const epoch = matchEpoch;
  const actorIsAi = game.players[game.turn].isAi;
  const prevState = structuredClone(game);
  const res = step(game, action);
  game = res.s;
  persist(game, sfx.muted, renderer.timeMode);

  for (const ev of res.ev) {
    const speed = actorIsAi ? (fastForwardAi ? 6.8 : 2.3) : 1;
    await playEvent(ev, prevState, speed, epoch);
    if (epoch !== matchEpoch) return;
  }

  shown = structuredClone(game);
  renderHud();
}

async function runTurnLoop(): Promise<void> {
  if (busy) return;
  busy = true;
  renderHud();
  const epoch = matchEpoch;

  try {
    let safety = 0;
    while (game.phase !== 'over' && game.players[game.turn].isAi && safety < 240) {
      if (epoch !== matchEpoch) return;
      const aiAct = aiAction(game);
      await applyAndPlay(aiAct);
      safety++;
    }
  } finally {
    if (epoch === matchEpoch) {
      fastForwardAi = false;
      busy = false;
      if (game.phase !== 'over' && !game.players[game.turn].isAi) {
        const curHuman = game.players[game.turn];
        renderer.rotateToQuarter(game.board[curHuman.pos]?.zone ?? 0, prefersReducedMotion());
      }
      renderHud();
    }
  }
}

export async function dispatch(action: Action): Promise<void> {
  if (busy || showTitle) return;
  if (game.players[game.turn].isAi) return;
  busy = true;
  renderHud();
  const epoch = matchEpoch;

  try {
    await applyAndPlay(action);
  } finally {
    if (epoch === matchEpoch) {
      busy = false;
      if (!game.players[game.turn].isAi) {
        const curHuman = game.players[game.turn];
        renderer.rotateToQuarter(game.board[curHuman.pos]?.zone ?? 0, prefersReducedMotion());
      }
      renderHud();
    }
  }

  if (epoch === matchEpoch && game.phase !== 'over' && game.players[game.turn].isAi) {
    await runTurnLoop();
  }
}

function renderTileCardHtml(s: State, tileIdx: number, mode: 'buy' | 'inspect'): string {
  const t: Tile = s.board[tileIdx];
  const pack = COUNTRIES[s.countryId];
  const zone = pack.zones[t.zone];
  const actor = s.players[s.turn];
  const isHumanTurn = !actor.isAi && !busy;
  const ownerId = s.owner[tileIdx];

  const bandColors =
    'group' in t ? [GROUP_META[t.group].color, GROUP_META[t.group].color, zone.band[1]] : zone.band;

  let bodyExtra = '';
  if ('price' in t) {
    const groupInfo = GROUP_META[t.group] ?? { color: '#9ba1ae', label: 'Khu' };
    if (t.kind === 'lot') {
      const base = Math.round(t.price / 10);
      const curLvl = s.houses[tileIdx] || 0;
      bodyExtra = `
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span class="pix-label">${esc(zone.name)} · ${esc(groupInfo.label)}</span>
          <span class="chip ink">${t.price}Đ</span>
        </div>
        <div class="rent-grid">
          <span>Thuê đất trống / Đủ bộ</span><strong>${base}đ / ${base * 2}đ</strong>
          <span>1 Nhà · 2 Nhà</span><strong>${base * 5}đ · ${base * 15}đ</strong>
          <span>3 Nhà · 4 Nhà</span><strong>${base * 45}đ · ${base * 80}đ</strong>
          <span>Khách sạn (Cấp 5)</span><strong>${base * 125}đ</strong>
          <span>Chi phí xây mỗi cấp</span><strong>${buildCost(t)}đ</strong>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:14px">
          <span>Chủ sở hữu: ${ownerBadgeHtml(s, ownerId)}</span>
          <span>${s.mortgaged[tileIdx] ? '<strong style="color:#c9302c">ĐÃ CẦM CỐ</strong>' : curLvl === 5 ? '<strong>KHÁCH SẠN</strong>' : curLvl > 0 ? `<strong>${curLvl} NHÀ</strong>` : ''}</span>
        </div>
      `;
    } else if (t.kind === 'station') {
      bodyExtra = `
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span class="pix-label">${esc(zone.name)} · BẾN & GA</span>
          <span class="chip ink">${t.price}Đ</span>
        </div>
        <div class="rent-grid">
          <span>Sở hữu 1 / 2 bến</span><strong>25đ / 50đ</strong>
          <span>Sở hữu 3 / 4+ bến</span><strong>100đ / 200–400đ</strong>
        </div>
        <div style="font-size:14px">Chủ sở hữu: ${ownerBadgeHtml(s, ownerId)} ${s.mortgaged[tileIdx] ? '· <strong style="color:#c9302c">ĐÃ CẦM CỐ</strong>' : ''}</div>
      `;
    } else {
      bodyExtra = `
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span class="pix-label">${esc(zone.name)} · TIỆN ÍCH</span>
          <span class="chip ink">${t.price}Đ</span>
        </div>
        <div class="rent-grid">
          <span>1 Tiện ích</span><strong>4 × điểm xúc xắc</strong>
          <span>Từ 2 Tiện ích</span><strong>10 × điểm xúc xắc</strong>
        </div>
        <div style="font-size:14px">Chủ sở hữu: ${ownerBadgeHtml(s, ownerId)} ${s.mortgaged[tileIdx] ? '· <strong style="color:#c9302c">ĐÃ CẦM CỐ</strong>' : ''}</div>
      `;
    }
  } else {
    const descMap: Record<string, string> = {
      go: 'Đi qua hoặc đáp xuống nhận ngay +200đ ngân sách.',
      jail: actor.jail > 0 ? `${actor.name} đang bị giam (còn ${actor.jail} lượt thử đôi hoặc nộp 50đ bảo lãnh).` : 'Chỉ ghé thăm khu trại giam, không bị phạt.',
      free: 'Điểm dừng chân danh thắng yên bình, không mất phí.',
      gotojail: 'Lập tức chuyển thẳng về ô Trại Giam, không nhận 200đ Xuất Phát.',
      chance: 'Rút 1 thẻ Cơ Hội ngẫu nhiên theo seed ván đấu.',
      chest: 'Rút 1 thẻ Khí Vận cộng đồng.',
      tax: `Nộp ngân sách công cộng ${t.kind === 'tax' ? t.amount : 0}đ.`,
    };
    bodyExtra = `
      <span class="pix-label">${esc(zone.name)} · Ô ĐẶC BIỆT</span>
      <p style="margin:4px 0;font-size:16px">${esc(descMap[t.kind] ?? '')}</p>
    `;
  }

  let actionsHtml = '';
  if (mode === 'buy' && 'price' in t) {
    if (actor.cash >= t.price) {
      actionsHtml = `
        <div style="display:flex;gap:8px;margin-top:6px">
          <button class="btn go" style="flex:1" data-act="buy">MUA · ${t.price}Đ <kbd>B</kbd></button>
          <button class="btn sec" data-act="skip">BỎ QUA <kbd>E</kbd></button>
        </div>
      `;
    } else {
      actionsHtml = `
        <div class="news" style="justify-content:center">Thiếu ${t.price - actor.cash}đ — Cầm cố tài sản để mua!</div>
        <div style="display:flex;gap:8px;margin-top:6px">
          <button class="btn go" style="flex:1" data-ui="open-drawer">CẦM CỐ / BÁN NHÀ <kbd>M</kbd></button>
          <button class="btn sec" data-act="skip">BỎ QUA <kbd>E</kbd></button>
        </div>
      `;
    }
  } else if (mode === 'inspect') {
    const btns: string[] = [];
    if (isHumanTurn && canBuild(s, actor.id, tileIdx)) {
      btns.push(`<button class="btn sec" data-act="build" data-tile="${tileIdx}">+XÂY (${buildCost(t)}Đ)</button>`);
    }
    if (isHumanTurn && canSellHouse(s, actor.id, tileIdx)) {
      btns.push(`<button class="btn sec" data-act="sellHouse" data-tile="${tileIdx}">-BÁN NHÀ (+${Math.round(buildCost(t) / 2)}Đ)</button>`);
    }
    if (isHumanTurn && canMortgage(s, actor.id, tileIdx) && 'price' in t) {
      btns.push(`<button class="btn sec" data-act="mortgage" data-tile="${tileIdx}">CẦM CỐ (+${Math.round(t.price / 2)}Đ)</button>`);
    }
    if (isHumanTurn && canUnmortgage(s, actor.id, tileIdx)) {
      btns.push(`<button class="btn sec" data-act="unmortgage" data-tile="${tileIdx}">CHUỘC (-${unmortgageCost(t)}Đ)</button>`);
    }
    btns.push(`<button class="btn paper" data-ui="close-inspect">ĐÓNG</button>`);
    actionsHtml = `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">${btns.join('')}</div>`;
  }

  return `
    <div class="plate decision-card interactive" role="dialog" aria-label="${esc(t.name)}">
      <div class="band">
        <span style="background:${bandColors[0]}"></span>
        <span style="background:${bandColors[1]}"></span>
        <span style="background:${bandColors[2]}"></span>
      </div>
      <div class="decision-body">
        <h2 class="tile-title">#${tileIdx} · ${esc(t.name)}</h2>
        ${bodyExtra}
        ${actionsHtml}
      </div>
    </div>
  `;
}

function renderDrawerHtml(s: State): string {
  const me = viewerPlayerOf(s);
  const myTurn = s.players[s.turn]?.id === me.id && !me.isAi && !busy;
  const myTiles: number[] = [];
  for (let i = 0; i < s.board.length; i++) {
    if (s.owner[i] === me.id) myTiles.push(i);
  }
  myTiles.sort((a, b) => {
    const ta = s.board[a];
    const tb = s.board[b];
    const ga = 'group' in ta ? ta.group : 99;
    const gb = 'group' in tb ? tb.group : 99;
    return ga - gb || a - b;
  });

  const rows =
    myTiles.length === 0
      ? `<div style="padding:20px;text-align:center;color:var(--mute)">${esc(me.name)} chưa sở hữu lô đất nào. Hãy tung xúc xắc và mua các ô trống trên sa bàn!</div>`
      : myTiles
          .map((idx) => {
            const t = s.board[idx];
            if (!('price' in t)) return '';
            const grp = GROUP_META[t.group] ?? { color: '#9ba1ae', label: 'Khu' };
            const lvl = s.houses[idx] || 0;
            const full = t.kind === 'lot' && ownsFullGroup(s, t.group, me.id);
            const status = s.mortgaged[idx]
              ? 'ĐÃ CẦM CỐ'
              : lvl === 5
                ? 'KHÁCH SẠN'
                : lvl > 0
                  ? `${lvl} NHÀ`
                  : full
                    ? 'ĐỦ BỘ ×2'
                    : `THUÊ ${rentOf(s, idx)}Đ`;

            const btns: string[] = [];
            if (myTurn && canBuild(s, me.id, idx)) {
              btns.push(`<button class="btn paper" data-act="build" data-tile="${idx}">+XÂY (${buildCost(t)}Đ)</button>`);
            }
            if (myTurn && canSellHouse(s, me.id, idx)) {
              btns.push(`<button class="btn sec" data-act="sellHouse" data-tile="${idx}">-NHÀ (+${Math.round(buildCost(t) / 2)}Đ)</button>`);
            }
            if (myTurn && canMortgage(s, me.id, idx)) {
              btns.push(`<button class="btn sec" data-act="mortgage" data-tile="${idx}">CẦM CỐ (+${Math.round(t.price / 2)}Đ)</button>`);
            }
            if (myTurn && canUnmortgage(s, me.id, idx)) {
              btns.push(`<button class="btn paper" data-act="unmortgage" data-tile="${idx}">CHUỘC (-${unmortgageCost(t)}Đ)</button>`);
            }

            return `
              <div class="prop-row" style="border-left-color:${grp.color}">
                <div>
                  <div class="pix-label" style="color:var(--mute)">${esc(grp.label)} · ${status}</div>
                  <div style="font-size:19px;font-weight:700">${esc(t.name)}</div>
                </div>
                <div class="prop-actions">${btns.join('')}</div>
              </div>
            `;
          })
          .join('');

  const debtBanner =
    s.phase === 'debt' && s.debt
      ? `<div class="news" style="justify-content:space-between">
          <span>NỢ CẦN TRẢ: <strong>${s.debt.amount}Đ</strong> · HIỆN CÓ: <strong>${me.cash}Đ</strong></span>
          <span>${me.cash >= s.debt.amount ? 'ĐỦ TIỀN TRẢ!' : `CÒN THIẾU ${s.debt.amount - me.cash}Đ`}</span>
        </div>`
      : '';

  const footerPrimary =
    s.phase === 'debt' && s.debt && me.cash >= s.debt.amount && myTurn
      ? `<button class="btn go" data-act="settle">THANH TOÁN NỢ ${s.debt.amount}Đ</button>`
      : `<button class="btn paper" data-ui="close-drawer">ĐÓNG KHAY <kbd>ESC</kbd></button>`;

  return `
    <div class="overlay-screen" data-ui="backdrop-drawer">
      <div class="panel drawer-modal interactive" role="dialog" aria-label="Khay quản lý tài sản">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <div>
            <div class="pix-label" style="color:var(--sun)">QUẢN LÝ ĐẤT & CÔNG TRÌNH</div>
            <h2 style="margin:2px 0 0;font-family:var(--disp);font-size:32px;text-transform:uppercase">
              SỔ ĐỎ · ${esc(me.name)} · <span style="color:var(--sun)">${me.cash}Đ</span>
            </h2>
          </div>
          ${footerPrimary}
        </div>
        ${debtBanner}
        <div class="prop-list">${rows}</div>
      </div>
    </div>
  `;
}

function renderTitleHtml(): string {
  const pack = COUNTRIES[setupDraft.countryId];
  const totalTiles = 40 + setupDraft.extraTiles;
  const parPreview = 30 + Math.floor(setupDraft.extraTiles / 2);
  const cashPreview = 1500 + setupDraft.extraTiles * 25;

  const countryOrder: CountryId[] = ['vn', 'kr', 'jp', 'us', 'cn'];
  const countryTabs = countryOrder
    .map((cid) => {
      const c = COUNTRIES[cid];
      const active = cid === setupDraft.countryId ? 'active' : '';
      return `
        <button class="country-btn ${active}" data-setup="country" data-val="${cid}">
          <span class="band">
            <span style="background:${c.flag[0]}"></span>
            <span style="background:${c.flag[1]}"></span>
            <span style="background:${c.flag[2]}"></span>
          </span>
          <span>${esc(c.name)}</span>
        </button>
      `;
    })
    .join('');

  const countPills = [2, 3, 4, 5, 6]
    .map(
      (n) => `
      <button class="pill-btn ${setupDraft.players.length === n ? 'active' : ''}" data-setup="pcount" data-val="${n}">
        ${n} NGƯỜI
      </button>`,
    )
    .join('');

  const slotRows = setupDraft.players
    .map((pl, idx) => {
      const preset = PLAYER_SLOTS[idx] ?? PLAYER_SLOTS[0];
      return `
        <div class="slot-row">
          <span class="owner-pat pat-${preset.pat}">${idx + 1}</span>
          <input
            class="slot-input"
            type="text"
            maxlength="22"
            value="${esc(pl.name)}"
            data-setup-name="${idx}"
            aria-label="Tên người chơi ${idx + 1}"
          />
          <button
            class="role-toggle ${pl.isAi ? '' : 'human'}"
            data-setup="toggle-ai"
            data-val="${idx}"
            title="Đổi giữa Người điều khiển và Máy AI"
          >
            ${pl.isAi ? 'AI' : 'NGƯỜI'}
          </button>
        </div>
      `;
    })
    .join('');

  const extraPresets = [0, 10, 20, 30, 40]
    .map(
      (ex) => `
      <button class="pill-btn ${setupDraft.extraTiles === ex ? 'active' : ''}" data-setup="extra" data-val="${ex}">
        ${ex === 0 ? '40 Ô (CHUẨN)' : `+${ex} (${40 + ex} Ô)`}
      </button>`,
    )
    .join('');

  const canResume = hasResumableMatch && game.phase !== 'over';
  const savedPack = COUNTRIES[game.countryId];
  const ctaHtml = canResume
    ? `<button class="btn go hero" style="flex:1" data-ui="new-match">XUẤT PHÁT · ${esc(pack.name)} (${totalTiles} Ô)</button>
       <button class="btn sec" data-ui="resume">TIẾP TỤC VÁN CŨ (${esc(savedPack.name)} V${game.round}/${game.parRounds})</button>`
    : `<button class="btn go hero" style="width:100%" data-ui="new-match">XUẤT PHÁT · ${esc(pack.name)} (${totalTiles} Ô)</button>`;

  return `
    <div class="overlay-screen">
      <div class="title-card interactive">
        <div>
          <span class="news">SA BÀN VOXEL 2.5D · ${esc(pack.name.toUpperCase())} · ${totalTiles} Ô · PAR ${parPreview} VÒNG</span>
          <h1 class="rally-logo" style="margin-top:16px">CỜ TỶ PHÚ</h1>
        </div>

        <div class="plate setup-plate">
          <div>
            <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:5px">
              <span class="pix-label" style="color:#4e525e">1. CHỌN QUỐC GIA & PHONG CẢNH SA BÀN</span>
              <span style="font-size:13px;font-weight:700;color:#4e525e">${esc(pack.tagline)}</span>
            </div>
            <div class="country-grid">${countryTabs}</div>
          </div>

          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px;flex-wrap:wrap;gap:6px">
              <span class="pix-label" style="color:#4e525e">2. SỐ NGƯỜI CHƠI (2–6 TAY ĐUA · NGƯỜI HOẶC AI)</span>
              <div class="pill-row">${countPills}</div>
            </div>
            <div class="slots-grid">${slotRows}</div>
          </div>

          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px;flex-wrap:wrap;gap:6px">
              <span class="pix-label" style="color:#4e525e">3. QUY MÔ ĐỊA ĐIỂM: ${totalTiles} Ô · VỐN ${cashPreview}Đ</span>
              <div style="display:flex;gap:4px;align-items:center">
                <button class="pill-btn" data-setup="step-extra" data-val="-2" aria-label="Giảm 2 địa điểm">−2</button>
                <button class="pill-btn" data-setup="step-extra" data-val="2" aria-label="Tăng 2 địa điểm">+2</button>
                <button class="pill-btn ${showCustomPlacesBox ? 'active' : ''}" data-setup="toggle-custom-places">
                  ✎ ĐỊA ĐIỂM RIÊNG ${setupDraft.customNames.length > 0 ? `(${setupDraft.customNames.length})` : ''}
                </button>
              </div>
            </div>
            <div class="pill-row">${extraPresets}</div>
            ${
              showCustomPlacesBox
                ? `<div style="margin-top:7px">
                    <textarea
                      class="custom-places-input"
                      rows="2"
                      data-setup-places="1"
                      placeholder="Nhập tên địa điểm tuỳ thích (cách nhau bằng dấu phẩy hoặc xuống dòng)..."
                    >${esc(setupDraft.customNames.join(', '))}</textarea>
                  </div>`
                : ''
            }
          </div>
        </div>

        <div style="display:flex;gap:10px;flex-wrap:wrap">${ctaHtml}</div>
      </div>
    </div>
  `;
}

function renderOverHtml(s: State): string {
  const ranked = standingsOf(s);
  const heroId = primaryHumanId(s);
  const myRank = ranked.findIndex((r) => r.player.id === heroId) + 1;
  const myEntry = ranked.find((r) => r.player.id === heroId) ?? ranked[0];
  const tier = medalOf(s, heroId);
  const pack = COUNTRIES[s.countryId];
  const medalChip =
    tier === 'gold'
      ? `<span class="chip gold">HUY CHƯƠNG VÀNG</span>`
      : tier === 'silver'
        ? `<span class="chip silver">HUY CHƯƠNG BẠC</span>`
        : tier === 'bronze'
          ? `<span class="chip bronze">HUY CHƯƠNG ĐỒNG</span>`
          : `<span class="chip bad">HẠNG #${myRank}</span>`;

  const rows = ranked
    .map(
      (r, idx) => `
      <tr class="${!r.player.isAi ? 'me' : ''} ${r.player.out ? 'out' : ''}">
        <td>#${idx + 1} <span class="owner-pat pat-${r.player.pat}">${esc(r.player.initial)}</span> ${esc(r.player.name)}</td>
        <td>${r.player.cash}đ</td>
        <td>${r.props} ô / ${r.buildings} cấp</td>
        <td style="text-align:right"><strong>${r.worth}Đ</strong></td>
      </tr>
    `,
    )
    .join('');

  return `
    <div class="overlay-screen">
      <div class="plate interactive" style="width:min(560px,100%)">
        <div class="band">
          <span style="background:${pack.flag[0]}"></span>
          <span style="background:${pack.flag[1]}"></span>
          <span style="background:${pack.flag[2]}"></span>
        </div>
        <div style="padding:16px 20px;display:flex;flex-direction:column;gap:12px">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <span class="pix-label">${esc(pack.name)} (${s.board.length} Ô) · VÒNG ${Math.min(s.parRounds, s.round)}/${s.parRounds}</span>
            ${medalChip}
          </div>
          <div>
            <div class="pix-label" style="color:#635f55">TÀI SẢN RÒNG · ${esc(myEntry.player.name)}</div>
            <div class="num" style="font-size:clamp(64px,14vw,96px);color:#11131a">${myEntry.worth}Đ</div>
          </div>
          <div class="panel" style="padding:6px">
            <table class="board">
              <thead>
                <tr><th>TAY ĐUA</th><th>TIỀN MẶT</th><th>ĐẤT / NHÀ</th><th style="text-align:right">TỔNG RÒNG</th></tr>
              </thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn go hero" style="flex:1" data-ui="new-match">CHƠI LẠI NGAY <kbd>SPACE</kbd></button>
            <button class="btn sec" data-ui="title">ĐỔI BẢN ĐỒ / NGƯỜI CHƠI</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function renderHud(): void {
  const s = shown;
  if (showTitle) {
    hudEl.innerHTML = renderTitleHtml();
    return;
  }
  if (s.phase === 'over') {
    hudEl.innerHTML = renderOverHtml(s);
    return;
  }

  const pack = COUNTRIES[s.countryId];
  const active = s.players[s.turn];
  const viewer = viewerPlayerOf(s);
  const ranked = standingsOf(s);
  const myRank = ranked.findIndex((r) => r.player.id === viewer.id) + 1;
  const curZone = pack.zones[s.board[viewer.pos]?.zone ?? 0];
  const rb = roadbook(s, viewer.id);
  const peakDanger = rb.reduce((mx, x) => (x.rent > mx ? x.rent : mx), 0);

  let ownedCount = 0;
  let buildableCount = 0;
  for (let i = 0; i < s.board.length; i++) {
    if (s.owner[i] === viewer.id) ownedCount++;
    if (canBuild(s, viewer.id, i)) buildableCount++;
  }

  const rbBars = rb
    .map((item) => {
      const h = Math.max(5, Math.round((item.p / (6 / 36)) * 28));
      const cls = item.status === 'danger' ? (item.rent >= 180 ? 'danger' : 'warn') : item.status === 'free' ? 'safe' : '';
      const tip = `#${item.tile} ${s.board[item.tile].name} (${Math.round(item.p * 100)}%${item.rent ? ' · Thuê ' + item.rent + 'đ' : ''})`;
      return `
        <div class="rb-col" data-ui="inspect" data-tile="${item.tile}" title="${esc(tip)}">
          <div class="rb-bar ${cls}" style="height:${h}px"></div>
          <span class="rb-step">${item.step}</span>
        </div>
      `;
    })
    .join('');

  const standingsRows = s.players
    .map((p, idx) => {
      const worth = netWorth(s, p.id);
      const cls = [p.id === viewer.id ? 'me' : '', s.turn === idx ? 'active-turn' : '', p.out ? 'out' : '']
        .filter(Boolean)
        .join(' ');
      return `
        <tr class="${cls}">
          <td><span class="owner-pat pat-${p.pat}">${esc(p.initial)}</span> ${esc(p.name)} ${p.jail > 0 ? '🔒' : ''}</td>
          <td style="text-align:right">${p.cash}đ</td>
          <td style="text-align:right;opacity:0.82">${worth}đ</td>
        </tr>
      `;
    })
    .join('');

  let centerModalHtml = '';
  let bottomPrimaryHtml = '';
  const isHumanTurn = !active.isAi && !busy;

  if (diceBanner !== null) {
    centerModalHtml = `<div class="center-pop"><div class="dice-pop">${esc(diceBanner)}</div></div>`;
  } else if (isHumanTurn && s.phase === 'buy' && !showDrawer) {
    centerModalHtml = `<div class="center-pop">${renderTileCardHtml(s, active.pos, 'buy')}</div>`;
  } else if (isHumanTurn && s.phase === 'debt' && s.debt && !showDrawer) {
    const canPayNow = active.cash >= s.debt.amount;
    const canRaise = hasLiquidatable(s, active.id);
    const primaryDebtBtn = canPayNow
      ? `<button class="btn go" style="width:100%" data-act="settle">TRẢ NỢ · ${s.debt.amount}Đ <kbd>SPACE</kbd></button>`
      : canRaise
        ? `<button class="btn go" style="width:100%" data-ui="open-drawer">BÁN NHÀ / CẦM CỐ <kbd>M</kbd></button>`
        : `<button class="btn go" style="width:100%" data-act="bankrupt">TUYÊN BỐ PHÁ SẢN</button>`;

    centerModalHtml = `
      <div class="center-pop">
        <div class="plate decision-card interactive" role="alertdialog" aria-label="Thanh toán khoản nợ">
          <div class="band"><span style="background:var(--bad)"></span></div>
          <div class="decision-body">
            <span class="pix-label" style="color:#b82525">CẢNH BÁO THANH KHOẢN · ${esc(active.name)}</span>
            <h2 class="tile-title">CẦN TRẢ ${s.debt.amount}Đ</h2>
            <p style="margin:2px 0;font-size:16px">Tiền mặt hiện có: <strong>${active.cash}đ</strong>. ${
              canPayNow
                ? 'Đã gom đủ tiền để tất toán!'
                : canRaise
                  ? `Còn thiếu ${s.debt.amount - active.cash}đ — hãy bán bớt nhà hoặc cầm cố sổ đỏ.`
                  : 'Không còn tài sản nào có thể thanh lý.'
            }</p>
            ${primaryDebtBtn}
          </div>
        </div>
      </div>
    `;
  } else if (renderer.selectedTile !== null && !showDrawer) {
    centerModalHtml = `<div class="center-pop">${renderTileCardHtml(s, renderer.selectedTile, 'inspect')}</div>`;
  }

  const centerOwnsGo = !showDrawer && isHumanTurn && (s.phase === 'buy' || s.phase === 'debt');

  if (active.isAi || (busy && game.players[game.turn].isAi)) {
    bottomPrimaryHtml = `
      <button class="btn go" data-ui="ff-ai" ${fastForwardAi ? 'disabled' : ''}>
        ${fastForwardAi ? `ĐANG TUA · ${esc(active.name)}` : `TUA LƯỢT ${esc(active.name)} ⏩`} <kbd>SPACE</kbd>
      </button>
    `;
  } else if (isHumanTurn && !centerOwnsGo && !showDrawer) {
    if (s.phase === 'roll') {
      const bailBtn =
        active.jail > 0 && (active.jailCards > 0 || active.cash >= BAIL_COST)
          ? `<button class="btn sec" data-act="bail">${active.jailCards > 0 ? 'DÙNG THẺ RA TÙ' : `BẢO LÃNH ${BAIL_COST}Đ`} <kbd>J</kbd></button>`
          : '';
      bottomPrimaryHtml = `
        ${bailBtn}
        <button class="btn go" data-act="roll">${active.jail > 0 ? 'THỬ TUNG ĐÔI' : 'TUNG XÚC XẮC'} <kbd>SPACE</kbd></button>
      `;
    } else if (s.phase === 'end') {
      const label = s.doubles > 0 && active.jail === 0 ? 'ĐÔI! TUNG TIẾP' : 'KẾT THÚC LƯỢT';
      bottomPrimaryHtml = `<button class="btn go" data-act="end">${label} <kbd>E</kbd></button>`;
    }
  }

  const manageBtn = !viewer.out
    ? `<button class="btn sec" data-ui="open-drawer" ${!isHumanTurn ? 'disabled' : ''}>
        SỔ ĐỎ (${ownedCount})${buildableCount > 0 ? ` <span class="chip sun" style="font-size:14px;padding:1px 5px">+${buildableCount} XÂY</span>` : ''} <kbd>M</kbd>
      </button>`
    : '';

  const pct = Math.min(100, ((s.round - 1) / s.parRounds) * 100);
  const toastHtml = toastText
    ? `<div class="${toastText.tone === 'sun' ? 'news' : 'plate'} toast-banner">
        <strong>${esc(toastText.title)}</strong>${toastText.sub ? ` · <span>${esc(toastText.sub)}</span>` : ''}
      </div>`
    : '';

  hudEl.innerHTML = `
    <div class="progress-track" aria-hidden="true">
      <div class="progress-fill" style="width:${pct}%"></div>
      <div class="progress-split" style="left:27%" title="Hoàng hôn"></div>
      <div class="progress-split" style="left:53%" title="Chạng vạng"></div>
      <div class="progress-split" style="left:76%" title="Đêm"></div>
    </div>

    <div class="hud-top">
      <div class="panel stage-box interactive">
        <div class="pix-label" style="color:var(--mute)">${esc(pack.name)} (${s.board.length} Ô) · ${esc(curZone.name)} · ${todLabelOf(renderer.timeMode, s.round, s.parRounds)}</div>
        <div class="stage-main">
          <span class="num round-big">V${Math.min(s.parRounds, s.round)}<span style="font-size:22px;color:var(--mute)">/${s.parRounds}</span></span>
          <span class="num" style="font-size:38px;color:var(--sun)">${viewer.cash}Đ</span>
          <span class="chip ${myRank === 1 ? 'good' : 'ink'}">P${myRank}</span>
        </div>
      </div>

      <div class="panel roadbook interactive" aria-label="Roadbook xác suất rủi ro 2 đến 12 bước tới">
        <div style="display:flex;justify-content:space-between;gap:10px;align-items:center">
          <span class="pix-label" style="color:var(--mute)">ROADBOOK · ${esc(viewer.name)}</span>
          <span class="pix-label" style="color:${peakDanger >= 150 ? 'var(--bad)' : 'var(--good)'}">
            ${peakDanger > 0 ? `ĐỈNH THUÊ ${peakDanger}Đ` : 'ĐƯỜNG THOÁNG'}
          </span>
        </div>
        <div class="rb-bars">${rbBars}</div>
      </div>

      <div class="top-controls interactive">
        <button
          class="icon-btn ${renderer.viewMode === 'fpv' ? 'active-mode' : ''}"
          data-ui="toggle-view"
          title="Chuyển giữa Góc nhìn thứ 1 và Góc nhìn Sa bàn cũ (Phím V)"
          aria-label="Chuyển đổi góc nhìn thứ nhất và sa bàn"
        >${renderer.viewMode === 'fpv' ? '🗺 <span class="pix-label">VỀ SA BÀN</span>' : '🎥 <span class="pix-label">GÓC THỨ 1</span>'}</button>
        <button class="icon-btn" data-ui="rotate" title="${renderer.viewMode === 'fpv' ? 'Quay đầu 90° (Kéo chuột để nhìn 360°, phím R nhìn thẳng)' : 'Xoay sa bàn 90° (Phím R)'}" aria-label="Xoay góc nhìn">↻ <span class="pix-label">GÓC</span></button>
        <button class="icon-btn" data-ui="cycle-tod" title="Đổi ánh sáng Ngày / Hoàng hôn / Đêm" aria-label="Đổi chế độ giờ trong ngày">◐ <span class="pix-label">${todLabelOf(renderer.timeMode, s.round, s.parRounds)}</span></button>
        <button class="icon-btn" data-ui="mute" title="Bật/tắt âm thanh" aria-label="Bật tắt âm thanh">${sfx.muted ? '🔇' : '🔊'}</button>
        <button class="icon-btn" data-ui="title" title="Cài đặt bản đồ & người chơi" aria-label="Mở màn hình tùy chỉnh">☰</button>
      </div>
    </div>

    ${toastHtml}
    ${centerModalHtml}

    <div class="hud-bottom">
      <div class="panel standings-wrap interactive">
        <table class="board" aria-label="Bảng xếp hạng tài sản">
          <thead>
            <tr><th>TAY ĐUA (${s.players.length})</th><th style="text-align:right">TIỀN</th><th style="text-align:right">RÒNG</th></tr>
          </thead>
          <tbody>${standingsRows}</tbody>
        </table>
      </div>

      <div class="action-cluster interactive">
        <div class="pix-label" style="color:var(--paper);background:rgba(17,19,26,0.75);padding:3px 7px;border-radius:2px">
          ${renderer.viewMode === 'fpv' ? 'GÓC THỨ 1 (KÉO ĐỂ NHÌN 360° · V VỀ SA BÀN) · ' : ''}LƯỢT: ${esc(active.name)} · Ô #${viewer.pos}: ${esc(s.board[viewer.pos]?.name ?? '')}
        </div>
        <div class="action-row">
          ${manageBtn}
          ${bottomPrimaryHtml}
        </div>
      </div>
    </div>

    ${showDrawer ? renderDrawerHtml(s) : ''}
  `;
}

// Live input handlers for custom player names & custom place names on Title Setup
hudEl.addEventListener('input', (e) => {
  const el = e.target as HTMLElement;
  if (el instanceof HTMLInputElement && el.dataset.setupName !== undefined) {
    const idx = Number(el.dataset.setupName);
    if (setupDraft.players[idx]) {
      setupDraft.players[idx].name = el.value;
    }
    return;
  }
  if (el instanceof HTMLTextAreaElement && el.dataset.setupPlaces !== undefined) {
    setupDraft.customNames = el.value
      .split(/[,\n]+/)
      .map((x) => x.trim())
      .filter(Boolean);
  }
});

hudEl.addEventListener('click', (e) => {
  const target = (e.target as HTMLElement).closest<HTMLElement>('[data-act],[data-ui],[data-setup]');
  if (!target) return;

  const setupAct = target.dataset.setup;
  if (setupAct) {
    sfx.click();
    const val = target.dataset.val ?? '';
    if (setupAct === 'country' && val in COUNTRIES) {
      setupDraft.countryId = val as CountryId;
      previewDraftOnDiorama();
      renderHud();
    } else if (setupAct === 'pcount') {
      setDraftPlayerCount(Number(val));
      renderHud();
    } else if (setupAct === 'toggle-ai') {
      const idx = Number(val);
      if (setupDraft.players[idx]) {
        setupDraft.players[idx].isAi = !setupDraft.players[idx].isAi;
        renderHud();
      }
    } else if (setupAct === 'extra') {
      setupDraft.extraTiles = Math.max(0, Math.min(80, Number(val)));
      previewDraftOnDiorama();
      renderHud();
    } else if (setupAct === 'step-extra') {
      setupDraft.extraTiles = Math.max(0, Math.min(80, setupDraft.extraTiles + Number(val)));
      previewDraftOnDiorama();
      renderHud();
    } else if (setupAct === 'toggle-custom-places') {
      showCustomPlacesBox = !showCustomPlacesBox;
      renderHud();
    }
    return;
  }

  const ui = target.dataset.ui;
  if (ui === 'new-match') {
    startNewMatch();
    return;
  }
  if (ui === 'resume') {
    resumeSavedMatch();
    return;
  }
  if (ui === 'title') {
    sfx.back();
    showTitle = true;
    renderHud();
    return;
  }
  if (ui === 'mute') {
    sfx.setMuted(!sfx.muted);
    if (!sfx.muted) sfx.click();
    persist(game, sfx.muted, renderer.timeMode);
    renderHud();
    return;
  }
  if (ui === 'toggle-view') {
    sfx.click();
    renderer.toggleViewMode(prefersReducedMotion());
    persist(game, sfx.muted, renderer.timeMode);
    renderHud();
    return;
  }
  if (ui === 'rotate') {
    sfx.click();
    if (renderer.viewMode === 'fpv') {
      renderer.panFpvLook(Math.PI / 2);
    } else {
      renderer.rotateToQuarter(renderer.quarter + 1, prefersReducedMotion());
    }
    return;
  }
  if (ui === 'cycle-tod') {
    const order: TimeMode[] = ['auto', 'day', 'sunset', 'dusk', 'night'];
    renderer.timeMode = order[(order.indexOf(renderer.timeMode) + 1) % order.length];
    sfx.click();
    persist(game, sfx.muted, renderer.timeMode);
    renderHud();
    return;
  }
  if (ui === 'open-drawer') {
    sfx.click();
    renderer.selectedTile = null;
    showDrawer = true;
    renderHud();
    return;
  }
  if (ui === 'close-drawer' || (ui === 'backdrop-drawer' && e.target === target)) {
    sfx.back();
    showDrawer = false;
    renderHud();
    return;
  }
  if (ui === 'close-inspect') {
    sfx.back();
    renderer.selectedTile = null;
    renderHud();
    return;
  }
  if (ui === 'inspect') {
    const tile = Number(target.dataset.tile);
    if (!Number.isNaN(tile)) {
      sfx.click();
      renderer.selectedTile = tile;
      renderHud();
    }
    return;
  }
  if (ui === 'ff-ai') {
    sfx.click();
    fastForwardAi = true;
    renderHud();
    return;
  }

  const act = target.dataset.act;
  if (!act) return;
  const tile = Number(target.dataset.tile);
  renderer.selectedTile = null;

  switch (act) {
    case 'roll':
      void dispatch({ t: 'roll' });
      return;
    case 'bail':
      void dispatch({ t: 'bail' });
      return;
    case 'buy':
      void dispatch({ t: 'buy' });
      return;
    case 'skip':
      void dispatch({ t: 'skip' });
      return;
    case 'end':
      void dispatch({ t: 'end' });
      return;
    case 'settle':
      showDrawer = false;
      void dispatch({ t: 'settle' });
      return;
    case 'bankrupt':
      showDrawer = false;
      void dispatch({ t: 'bankrupt' });
      return;
    case 'build':
      void dispatch({ t: 'build', tile });
      return;
    case 'sellHouse':
      void dispatch({ t: 'sellHouse', tile });
      return;
    case 'mortgage':
      void dispatch({ t: 'mortgage', tile });
      return;
    case 'unmortgage':
      void dispatch({ t: 'unmortgage', tile });
      return;
  }
});

let fpvDragging = false;
let fpvDragStartX = 0;
let fpvDragMoved = false;

canvas.addEventListener('pointerdown', (e) => {
  if (renderer.viewMode !== 'fpv' || showTitle || showDrawer) return;
  fpvDragging = true;
  fpvDragStartX = e.clientX;
  fpvDragMoved = false;
});

window.addEventListener('pointerup', () => {
  fpvDragging = false;
});

canvas.addEventListener('pointermove', (e) => {
  if (fpvDragging && renderer.viewMode === 'fpv') {
    const dx = e.clientX - fpvDragStartX;
    if (Math.abs(dx) > 4) fpvDragMoved = true;
    fpvDragStartX = e.clientX;
    renderer.panFpvLook(-dx * 0.0065);
    return;
  }
  renderer.hoveredTile = renderer.screenDomToTile(e.clientX, e.clientY);
});

canvas.addEventListener('pointerleave', () => {
  renderer.hoveredTile = null;
});

canvas.addEventListener('click', (e) => {
  if (showTitle || showDrawer) return;
  if (fpvDragMoved) {
    fpvDragMoved = false;
    return;
  }
  const idx = renderer.screenDomToTile(e.clientX, e.clientY);
  if (idx !== null) {
    sfx.click();
    renderer.selectedTile = renderer.selectedTile === idx ? null : idx;
    renderHud();
  } else if (renderer.selectedTile !== null) {
    renderer.selectedTile = null;
    renderHud();
  }
});

window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
  const key = e.key.toLowerCase();

  if (showTitle) {
    if (key === 'enter') {
      e.preventDefault();
      startNewMatch();
    }
    return;
  }

  if (shown.phase === 'over') {
    if (key === ' ' || key === 'enter') {
      e.preventDefault();
      startNewMatch();
    }
    return;
  }

  if (key === 'escape') {
    if (showDrawer) {
      showDrawer = false;
      sfx.back();
      renderHud();
    } else if (renderer.selectedTile !== null) {
      renderer.selectedTile = null;
      sfx.back();
      renderHud();
    }
    return;
  }

  if (key === 'v') {
    sfx.click();
    renderer.toggleViewMode(prefersReducedMotion());
    persist(game, sfx.muted, renderer.timeMode);
    renderHud();
    return;
  }

  if (renderer.viewMode === 'fpv' && (key === 'arrowleft' || key === 'arrowright')) {
    e.preventDefault();
    renderer.panFpvLook(key === 'arrowleft' ? -0.25 : 0.25);
    return;
  }

  if (key === 'r') {
    sfx.click();
    if (renderer.viewMode === 'fpv') renderer.resetFpvLook();
    else renderer.rotateToQuarter(renderer.quarter + 1, prefersReducedMotion());
    return;
  }

  const active = shown.players[shown.turn];
  if (!active || active.isAi || busy) {
    if (key === ' ' && game.players[game.turn]?.isAi) {
      e.preventDefault();
      fastForwardAi = true;
      renderHud();
    }
    return;
  }

  if (key === 'm') {
    sfx.click();
    showDrawer = !showDrawer;
    renderer.selectedTile = null;
    renderHud();
    return;
  }

  if (key === ' ') {
    e.preventDefault();
    if (shown.phase === 'roll') void dispatch({ t: 'roll' });
    else if (shown.phase === 'end') void dispatch({ t: 'end' });
    else if (shown.phase === 'debt' && shown.debt && active.cash >= shown.debt.amount) {
      showDrawer = false;
      void dispatch({ t: 'settle' });
    }
    return;
  }

  if (key === 'b' && shown.phase === 'buy') {
    void dispatch({ t: 'buy' });
    return;
  }

  if (key === 'j' && shown.phase === 'roll' && active.jail > 0) {
    void dispatch({ t: 'bail' });
    return;
  }

  if (key === 'e') {
    if (shown.phase === 'buy') void dispatch({ t: 'skip' });
    else if (shown.phase === 'end') void dispatch({ t: 'end' });
  }
});

window.addEventListener('resize', () => renderer.resize());

let lastFrame = performance.now();
function frame(now: number): void {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  renderer.update(dt);
  const viewer = viewerPlayerOf(shown);
  renderer.render(shown, roadbook(shown, viewer.id), dt, prefersReducedMotion());
  requestAnimationFrame(frame);
}

renderHud();
requestAnimationFrame(frame);
