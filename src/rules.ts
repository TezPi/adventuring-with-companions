import {
  CHANCE_CARDS,
  CHEST_CARDS,
  buildCountryBoard,
  type CardDef,
  type CountryId,
  type Tile,
} from './board.ts';

export const PAR_ROUNDS = 30;
export const START_CASH = 1500;
export const GO_CASH = 200;
export const BAIL_COST = 50;

export type Player = {
  id: string;
  name: string;
  color: string;
  pat: number; // 0..5 accessible pattern + token index
  initial: string;
  isAi: boolean;
  cash: number;
  pos: number;
  out: boolean;
  jail: number;
  jailCards: number;
};

export type Phase = 'roll' | 'buy' | 'debt' | 'end' | 'over';

export type Debt = {
  to: string | null;
  amount: number;
};

export type State = {
  countryId: CountryId;
  extraTiles: number;
  parRounds: number;
  board: Tile[];
  players: Player[];
  owner: Record<number, string>;
  houses: Record<number, number>;
  mortgaged: Record<number, boolean>;
  turn: number;
  seed: number;
  phase: Phase;
  doubles: number;
  round: number;
  lastDice: number;
  lastPair: [number, number];
  debt: Debt | null;
  winner: string | null;
};

export type Action =
  | { t: 'roll' }
  | { t: 'bail' }
  | { t: 'buy' }
  | { t: 'skip' }
  | { t: 'build'; tile: number }
  | { t: 'sellHouse'; tile: number }
  | { t: 'mortgage'; tile: number }
  | { t: 'unmortgage'; tile: number }
  | { t: 'settle' }
  | { t: 'bankrupt' }
  | { t: 'end' };

export type Ev =
  | { e: 'dice'; who: string; d: [number, number] }
  | { e: 'move'; who: string; from: number; to: number; passGo: boolean }
  | { e: 'pay'; from: string; to: string | null; amount: number }
  | { e: 'bought'; who: string; tile: number; price: number }
  | { e: 'built'; who: string; tile: number; level: number }
  | { e: 'soldHouse'; who: string; tile: number; level: number }
  | { e: 'mortgaged'; who: string; tile: number; state: boolean }
  | { e: 'card'; who: string; deck: 'chance' | 'chest'; title: string; text: string }
  | { e: 'jail'; who: string }
  | { e: 'unjail'; who: string; how: 'card' | 'cash' | 'doubles' | 'forced' }
  | { e: 'debt'; who: string; to: string | null; amount: number }
  | { e: 'bankrupt'; who: string; to: string | null }
  | { e: 'over'; winner: string; reason: 'knockout' | 'par' };

export type Persona = {
  slot: number;
  name: string;
  color: string;
  pat: number;
  initial: string;
  homeGroup: number[];
  greed: number;
  reserve: number;
  builder: number;
  tagline: string;
};

export const PLAYER_SLOTS: Persona[] = [
  {
    slot: 0,
    name: 'Bạn',
    color: '#ff5a1f',
    pat: 0,
    initial: '1',
    homeGroup: [1, 2],
    greed: 0.75,
    reserve: 160,
    builder: 0.8,
    tagline: 'Tay đua chủ lực',
  },
  {
    slot: 1,
    name: 'Bà Tư Tiệm Vàng',
    color: '#ffd23f',
    pat: 1,
    initial: 'T',
    homeGroup: [3, 4, 11],
    greed: 0.88,
    reserve: 120,
    builder: 0.82,
    tagline: 'Gom phố cổ, xây nhanh tay',
  },
  {
    slot: 2,
    name: 'Chú Ba Xe Ôm',
    color: '#46d98a',
    pat: 2,
    initial: 'B',
    homeGroup: [1, 9, 12],
    greed: 0.56,
    reserve: 260,
    builder: 0.52,
    tagline: 'Chuộng bến xe, giữ tiền mặt',
  },
  {
    slot: 3,
    name: 'Cô Mai Startup',
    color: '#63b3ff',
    pat: 3,
    initial: 'M',
    homeGroup: [7, 8, 15],
    greed: 0.78,
    reserve: 175,
    builder: 0.9,
    tagline: 'Đánh lớn khu đô thị',
  },
  {
    slot: 4,
    name: 'Ông Năm Địa Ốc',
    color: '#c084fc',
    pat: 4,
    initial: 'N',
    homeGroup: [5, 6, 13],
    greed: 0.92,
    reserve: 105,
    builder: 0.76,
    tagline: 'Thâu tóm đại lộ lớn',
  },
  {
    slot: 5,
    name: 'Anh Khoa Đầu Cơ',
    color: '#fb7185',
    pat: 5,
    initial: 'K',
    homeGroup: [2, 10, 14],
    greed: 0.68,
    reserve: 210,
    builder: 0.85,
    tagline: 'Săn tiện ích & đất vàng',
  },
];

export const RIVALS: Persona[] = PLAYER_SLOTS.slice(1);

export type PlayerSlotSetup = {
  name: string;
  isAi: boolean;
};

export type MatchConfig = {
  countryId: CountryId;
  extraTiles: number;
  customNames?: string[];
  players?: PlayerSlotSetup[];
};

export function defaultMatchConfig(): MatchConfig {
  return {
    countryId: 'vn',
    extraTiles: 0,
    customNames: [],
    players: PLAYER_SLOTS.slice(0, 4).map((s, idx) => ({
      name: s.name,
      isAi: idx > 0,
    })),
  };
}

export function rng(s: number): readonly [number, number] {
  const next = (s + 0x6d2b79f5) >>> 0;
  let t = Math.imul(next ^ (next >>> 15), next | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [next, ((t ^ (t >>> 14)) >>> 0) / 4294967296] as const;
}

function initialFromName(name: string, fallback: string): string {
  const clean = name
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'D');
  if (!clean) return fallback;
  const parts = clean.split(/\s+/);
  const last = parts[parts.length - 1];
  return (last[0] ?? fallback).toUpperCase();
}

export function createInitialState(seed = 20261214, config?: Partial<MatchConfig>): State {
  const countryId = config?.countryId ?? 'vn';
  const extraTiles = Math.max(0, Math.min(80, Math.round((config?.extraTiles ?? 0) / 2) * 2));
  const board = buildCountryBoard(countryId, extraTiles, config?.customNames ?? []);
  const startCash = START_CASH + extraTiles * 25;
  const parRounds = PAR_ROUNDS + Math.floor(extraTiles / 2);

  const rawSlots =
    config?.players && config.players.length >= 2
      ? config.players.slice(0, 6)
      : defaultMatchConfig().players!;

  const players: Player[] = rawSlots.map((cfg, idx) => {
    const preset = PLAYER_SLOTS[idx] ?? PLAYER_SLOTS[0];
    const pName = cfg.name.trim() || preset.name;
    return {
      id: `p${idx}`,
      name: pName,
      color: preset.color,
      pat: preset.pat,
      initial: initialFromName(pName, String(idx + 1)),
      isAi: cfg.isAi,
      cash: startCash,
      pos: 0,
      out: false,
      jail: 0,
      jailCards: 0,
    };
  });

  return {
    countryId,
    extraTiles,
    parRounds,
    board,
    players,
    owner: {},
    houses: {},
    mortgaged: {},
    turn: 0,
    seed: seed >>> 0,
    phase: 'roll',
    doubles: 0,
    round: 1,
    lastDice: 7,
    lastPair: [3, 4],
    debt: null,
    winner: null,
  };
}

const RENT_MULT = [1, 5, 15, 45, 80, 125];

export function buildCost(t: Tile): number {
  return 'price' in t ? Math.round(t.price / 2) : 0;
}

export function unmortgageCost(t: Tile): number {
  return 'price' in t ? Math.round(t.price * 0.55) : 0;
}

export function groupIndices(board: Tile[], group: number): number[] {
  const res: number[] = [];
  for (let i = 0; i < board.length; i++) {
    const t = board[i];
    if ('group' in t && t.group === group) res.push(i);
  }
  return res;
}

export function ownsFullGroup(s: State, group: number, who: string | undefined): boolean {
  if (!who) return false;
  const idx = groupIndices(s.board, group);
  return idx.length > 0 && idx.every((i) => s.owner[i] === who && !s.mortgaged[i]);
}

export function rentOf(s: State, i: number, diceTotal = s.lastDice): number {
  const t = s.board[i];
  const owner = s.owner[i];
  if (!('price' in t) || !owner || s.mortgaged[i]) return 0;
  if (t.kind === 'station') {
    const count = groupIndices(s.board, 9).filter((idx) => s.owner[idx] === owner && !s.mortgaged[idx]).length;
    return count > 0 ? 25 * (1 << Math.min(4, count - 1)) : 0;
  }
  if (t.kind === 'utility') {
    const count = groupIndices(s.board, 10).filter((idx) => s.owner[idx] === owner && !s.mortgaged[idx]).length;
    return (count >= 2 ? 10 : 4) * Math.max(2, diceTotal);
  }
  const lvl = s.houses[i] || 0;
  const base = Math.round(t.price / 10) * RENT_MULT[lvl];
  return lvl === 0 && ownsFullGroup(s, t.group, owner) ? base * 2 : base;
}

export function hasLiquidatable(s: State, who: string): boolean {
  for (let i = 0; i < s.board.length; i++) {
    if (s.owner[i] !== who) continue;
    if ((s.houses[i] || 0) > 0) return true;
    if (!s.mortgaged[i]) return true;
  }
  return false;
}

export function canBuild(s: State, who: string, tile: number): boolean {
  if (s.phase === 'debt' || s.phase === 'over') return false;
  const me = s.players.find((p) => p.id === who);
  const t = s.board[tile];
  if (!me || me.out || !t || t.kind !== 'lot') return false;
  if (s.owner[tile] !== who || s.mortgaged[tile] || !ownsFullGroup(s, t.group, who)) return false;
  const lvl = s.houses[tile] || 0;
  if (lvl >= 5 || me.cash < buildCost(t)) return false;
  const minLvl = Math.min(...groupIndices(s.board, t.group).map((idx) => s.houses[idx] || 0));
  return lvl <= minLvl;
}

export function canSellHouse(s: State, who: string, tile: number): boolean {
  if (s.phase === 'over') return false;
  const t = s.board[tile];
  if (!t || t.kind !== 'lot' || s.owner[tile] !== who) return false;
  const lvl = s.houses[tile] || 0;
  if (lvl <= 0) return false;
  const maxLvl = Math.max(...groupIndices(s.board, t.group).map((idx) => s.houses[idx] || 0));
  return lvl >= maxLvl;
}

export function canMortgage(s: State, who: string, tile: number): boolean {
  if (s.phase === 'over') return false;
  const t = s.board[tile];
  if (!t || !('price' in t) || s.owner[tile] !== who || s.mortgaged[tile]) return false;
  if (t.kind === 'lot') {
    const anyHouse = groupIndices(s.board, t.group).some((idx) => (s.houses[idx] || 0) > 0);
    if (anyHouse) return false;
  }
  return true;
}

export function canUnmortgage(s: State, who: string, tile: number): boolean {
  if (s.phase === 'debt' || s.phase === 'over') return false;
  const me = s.players.find((p) => p.id === who);
  const t = s.board[tile];
  if (!me || !t || !('price' in t) || s.owner[tile] !== who || !s.mortgaged[tile]) return false;
  return me.cash >= unmortgageCost(t);
}

export function netWorth(s: State, who: string): number {
  const p = s.players.find((x) => x.id === who);
  if (!p || p.out) return 0;
  let total = p.cash;
  for (let i = 0; i < s.board.length; i++) {
    if (s.owner[i] !== who) continue;
    const t = s.board[i];
    if (!('price' in t)) continue;
    total += s.mortgaged[i] ? Math.round(t.price / 2) : t.price;
    const lvl = s.houses[i] || 0;
    if (lvl > 0) total += lvl * buildCost(t);
  }
  return total;
}

export function standingsOf(s: State): Array<{ player: Player; worth: number; props: number; buildings: number }> {
  return s.players
    .map((player) => {
      let props = 0;
      let buildings = 0;
      for (let i = 0; i < s.board.length; i++) {
        if (s.owner[i] === player.id) {
          props++;
          buildings += s.houses[i] || 0;
        }
      }
      return { player, worth: netWorth(s, player.id), props, buildings };
    })
    .sort((a, b) => {
      if (a.player.out !== b.player.out) return a.player.out ? 1 : -1;
      return b.worth - a.worth;
    });
}

export function primaryHumanId(s: State): string {
  const h = s.players.find((p) => !p.isAi);
  return h ? h.id : s.players[0].id;
}

export function medalOf(s: State, who = primaryHumanId(s)): 'gold' | 'silver' | 'bronze' | 'none' {
  const ranked = standingsOf(s);
  const rank = ranked.findIndex((r) => r.player.id === who);
  const entry = ranked[rank];
  if (!entry || entry.player.out) return 'none';
  const baseStart = START_CASH + s.extraTiles * 25;
  if (rank === 0) {
    if (s.round <= Math.round(s.parRounds * 0.74) || entry.worth >= baseStart * 2.1) return 'gold';
    if (entry.worth >= baseStart * 1.45) return 'silver';
    return 'bronze';
  }
  if (rank === 1 && entry.worth >= baseStart * 1.45) return 'bronze';
  return 'none';
}

function finishIfOver(s: State, ev: Ev[], reason: 'knockout' | 'par'): boolean {
  const alive = s.players.filter((p) => !p.out);
  if (reason === 'knockout' && alive.length > 1) return false;
  const top = standingsOf(s)[0];
  s.phase = 'over';
  s.winner = top.player.id;
  s.debt = null;
  ev.push({ e: 'over', winner: s.winner, reason });
  return true;
}

function executeBankrupt(s: State, ev: Ev[], victim: Player, creditorId: string | null): void {
  const creditor = creditorId ? s.players.find((p) => p.id === creditorId) ?? null : null;
  if (victim.cash > 0) {
    const left = victim.cash;
    victim.cash = 0;
    if (creditor) creditor.cash += left;
    ev.push({ e: 'pay', from: victim.id, to: creditor ? creditor.id : null, amount: left });
  }
  for (let i = 0; i < s.board.length; i++) {
    if (s.owner[i] !== victim.id) continue;
    delete s.houses[i];
    if (creditor) {
      s.owner[i] = creditor.id;
    } else {
      delete s.owner[i];
      delete s.mortgaged[i];
    }
  }
  victim.out = true;
  victim.jail = 0;
  victim.jailCards = 0;
  s.debt = null;
  s.doubles = 0;
  ev.push({ e: 'bankrupt', who: victim.id, to: creditor ? creditor.id : null });
  if (!finishIfOver(s, ev, 'knockout')) {
    s.phase = 'end';
  }
}

function charge(s: State, ev: Ev[], from: Player, to: Player | null, amount: number): void {
  if (amount <= 0) return;
  if (from.cash >= amount) {
    from.cash -= amount;
    if (to) to.cash += amount;
    ev.push({ e: 'pay', from: from.id, to: to ? to.id : null, amount });
    return;
  }
  if (hasLiquidatable(s, from.id)) {
    s.debt = { to: to ? to.id : null, amount };
    s.phase = 'debt';
    ev.push({ e: 'debt', who: from.id, to: to ? to.id : null, amount });
    return;
  }
  executeBankrupt(s, ev, from, to ? to.id : null);
}

export function jailIndexOf(board: Tile[]): number {
  const idx = board.findIndex((t) => t.kind === 'jail');
  return idx >= 0 ? idx : 10;
}

function sendToJail(s: State, ev: Ev[], me: Player): void {
  me.pos = jailIndexOf(s.board);
  me.jail = 3;
  s.doubles = 0;
  s.phase = 'end';
  ev.push({ e: 'jail', who: me.id });
}

function resolveLanding(s: State, ev: Ev[], me: Player, allowCardChain = true): void {
  const t = s.board[me.pos];
  s.phase = 'end';
  if ('price' in t) {
    const o = s.owner[me.pos];
    if (o === undefined) {
      s.phase = me.cash >= t.price || hasLiquidatable(s, me.id) ? 'buy' : 'end';
    } else if (o !== me.id && !s.mortgaged[me.pos]) {
      const landlord = s.players.find((p) => p.id === o);
      if (landlord && !landlord.out) {
        charge(s, ev, me, landlord, rentOf(s, me.pos));
      }
    }
    return;
  }
  if (t.kind === 'tax') {
    charge(s, ev, me, null, t.amount);
    return;
  }
  if (t.kind === 'gotojail') {
    sendToJail(s, ev, me);
    return;
  }
  if ((t.kind === 'chance' || t.kind === 'chest') && allowCardChain) {
    const deck: CardDef[] = t.kind === 'chance' ? CHANCE_CARDS : CHEST_CARDS;
    let r: number;
    [s.seed, r] = rng(s.seed);
    const card = deck[Math.floor(r * deck.length) % deck.length];
    ev.push({ e: 'card', who: me.id, deck: t.kind, title: card.title, text: card.text });
    applyCard(s, ev, me, card);
  }
}

function findCardTargetTile(board: Tile[], target: 'go' | 'lastLot' | 'midStation'): number {
  if (target === 'go') return 0;
  if (target === 'lastLot') {
    for (let i = board.length - 1; i >= 0; i--) {
      if (board[i].kind === 'lot') return i;
    }
    return board.length - 1;
  }
  const stations = groupIndices(board, 9);
  return stations[Math.floor(stations.length / 2)] ?? Math.floor(board.length / 3);
}

function applyCard(s: State, ev: Ev[], me: Player, card: CardDef): void {
  const N = s.board.length;
  switch (card.fx) {
    case 'cash':
      if (card.amount >= 0) {
        me.cash += card.amount;
        ev.push({ e: 'pay', from: 'bank', to: me.id, amount: card.amount });
      } else {
        charge(s, ev, me, null, -card.amount);
      }
      return;
    case 'gotoKind': {
      const from = me.pos;
      const dest = findCardTargetTile(s.board, card.target);
      const passGo = card.passGo && dest < from;
      me.pos = dest;
      if (passGo) {
        me.cash += GO_CASH;
        ev.push({ e: 'pay', from: 'bank', to: me.id, amount: GO_CASH });
      }
      ev.push({ e: 'move', who: me.id, from, to: me.pos, passGo });
      resolveLanding(s, ev, me, false);
      return;
    }
    case 'step': {
      const from = me.pos;
      const dest = (from + card.delta + N) % N;
      const passGo = card.delta > 0 && dest < from;
      me.pos = dest;
      if (passGo) {
        me.cash += GO_CASH;
        ev.push({ e: 'pay', from: 'bank', to: me.id, amount: GO_CASH });
      }
      ev.push({ e: 'move', who: me.id, from, to: me.pos, passGo });
      resolveLanding(s, ev, me, false);
      return;
    }
    case 'jail':
      sendToJail(s, ev, me);
      return;
    case 'jailFree':
      me.jailCards++;
      return;
    case 'repairs': {
      let bill = 0;
      for (let i = 0; i < N; i++) {
        if (s.owner[i] !== me.id) continue;
        const lvl = s.houses[i] || 0;
        if (lvl === 5) bill += card.hotel;
        else if (lvl > 0) bill += lvl * card.house;
      }
      if (bill > 0) charge(s, ev, me, null, bill);
      return;
    }
    case 'collectEach': {
      // Cap at each rival's cash so a card draw never opens an out-of-turn debt phase on another player.
      for (const rival of s.players) {
        if (rival.id === me.id || rival.out) continue;
        const amt = Math.min(card.amount, rival.cash);
        if (amt > 0) {
          rival.cash -= amt;
          me.cash += amt;
          ev.push({ e: 'pay', from: rival.id, to: me.id, amount: amt });
        }
      }
      return;
    }
  }
}

export function step(s0: State, a: Action): { s: State; ev: Ev[] } {
  if (s0.phase === 'over') return { s: s0, ev: [] };
  const s: State = structuredClone(s0);
  const ev: Ev[] = [];
  const me = s.players[s.turn];
  const N = s.board.length;

  if (a.t === 'bail' && s.phase === 'roll' && me.jail > 0) {
    if (me.jailCards > 0) {
      me.jailCards--;
      me.jail = 0;
      ev.push({ e: 'unjail', who: me.id, how: 'card' });
    } else if (me.cash >= BAIL_COST) {
      me.cash -= BAIL_COST;
      me.jail = 0;
      ev.push({ e: 'pay', from: me.id, to: null, amount: BAIL_COST });
      ev.push({ e: 'unjail', who: me.id, how: 'cash' });
    }
    return { s, ev };
  }

  if (a.t === 'roll' && s.phase === 'roll') {
    let r1: number;
    let r2: number;
    [s.seed, r1] = rng(s.seed);
    [s.seed, r2] = rng(s.seed);
    const d: [number, number] = [1 + ((r1 * 6) | 0), 1 + ((r2 * 6) | 0)];
    s.lastDice = d[0] + d[1];
    s.lastPair = d;
    ev.push({ e: 'dice', who: me.id, d });

    if (me.jail > 0) {
      if (d[0] === d[1]) {
        me.jail = 0;
        s.doubles = 0;
        ev.push({ e: 'unjail', who: me.id, how: 'doubles' });
      } else {
        me.jail--;
        if (me.jail > 0) {
          s.phase = 'end';
          return { s, ev };
        }
        ev.push({ e: 'unjail', who: me.id, how: 'forced' });
        if (me.cash < BAIL_COST) {
          charge(s, ev, me, null, BAIL_COST);
          return { s, ev };
        }
        me.cash -= BAIL_COST;
        ev.push({ e: 'pay', from: me.id, to: null, amount: BAIL_COST });
      }
    } else {
      s.doubles = d[0] === d[1] ? s.doubles + 1 : 0;
      if (s.doubles === 3) {
        sendToJail(s, ev, me);
        return { s, ev };
      }
    }

    const from = me.pos;
    me.pos = (from + d[0] + d[1]) % N;
    const passGo = me.pos < from;
    if (passGo) {
      me.cash += GO_CASH;
      ev.push({ e: 'pay', from: 'bank', to: me.id, amount: GO_CASH });
    }
    ev.push({ e: 'move', who: me.id, from, to: me.pos, passGo });
    resolveLanding(s, ev, me);
    return { s, ev };
  }

  if (a.t === 'buy' && s.phase === 'buy') {
    const t = s.board[me.pos];
    if ('price' in t && s.owner[me.pos] === undefined && me.cash >= t.price) {
      me.cash -= t.price;
      s.owner[me.pos] = me.id;
      ev.push({ e: 'bought', who: me.id, tile: me.pos, price: t.price });
      s.phase = 'end';
    }
    return { s, ev };
  }

  if (a.t === 'skip' && s.phase === 'buy') {
    s.phase = 'end';
    return { s, ev };
  }

  if (a.t === 'build' && canBuild(s, me.id, a.tile)) {
    const cost = buildCost(s.board[a.tile]);
    const lvl = (s.houses[a.tile] || 0) + 1;
    me.cash -= cost;
    s.houses[a.tile] = lvl;
    ev.push({ e: 'built', who: me.id, tile: a.tile, level: lvl });
    return { s, ev };
  }

  if (a.t === 'sellHouse' && canSellHouse(s, me.id, a.tile)) {
    const refund = Math.round(buildCost(s.board[a.tile]) / 2);
    const lvl = (s.houses[a.tile] || 0) - 1;
    me.cash += refund;
    if (lvl <= 0) delete s.houses[a.tile];
    else s.houses[a.tile] = lvl;
    ev.push({ e: 'soldHouse', who: me.id, tile: a.tile, level: Math.max(0, lvl) });
    return { s, ev };
  }

  if (a.t === 'mortgage' && canMortgage(s, me.id, a.tile)) {
    const t = s.board[a.tile] as { price: number };
    const gain = Math.round(t.price / 2);
    me.cash += gain;
    s.mortgaged[a.tile] = true;
    ev.push({ e: 'mortgaged', who: me.id, tile: a.tile, state: true });
    return { s, ev };
  }

  if (a.t === 'unmortgage' && canUnmortgage(s, me.id, a.tile)) {
    const cost = unmortgageCost(s.board[a.tile]);
    me.cash -= cost;
    delete s.mortgaged[a.tile];
    ev.push({ e: 'mortgaged', who: me.id, tile: a.tile, state: false });
    return { s, ev };
  }

  if (a.t === 'settle' && s.phase === 'debt' && s.debt && me.cash >= s.debt.amount) {
    const { to, amount } = s.debt;
    const creditor = to ? s.players.find((p) => p.id === to) ?? null : null;
    me.cash -= amount;
    if (creditor) creditor.cash += amount;
    s.debt = null;
    s.phase = 'end';
    ev.push({ e: 'pay', from: me.id, to, amount });
    return { s, ev };
  }

  if (a.t === 'bankrupt' && s.phase === 'debt' && s.debt && me.cash < s.debt.amount) {
    executeBankrupt(s, ev, me, s.debt.to);
    return { s, ev };
  }

  if (a.t === 'end' && s.phase === 'end') {
    if (s.doubles > 0 && !me.out && me.jail === 0) {
      s.phase = 'roll';
      return { s, ev };
    }
    s.doubles = 0;
    let guard = 0;
    do {
      s.turn = (s.turn + 1) % s.players.length;
      if (s.turn === 0) s.round++;
      guard++;
    } while (s.players[s.turn].out && guard <= s.players.length);

    if (s.round > s.parRounds) {
      finishIfOver(s, ev, 'par');
      return { s, ev };
    }
    s.phase = 'roll';
  }

  return { s, ev };
}

export const P2D6 = Array.from({ length: 13 }, (_, k) => (k < 2 ? 0 : (6 - Math.abs(k - 7)) / 36));

export type RoadbookItem = {
  step: number;
  tile: number;
  p: number;
  rent: number;
  risk: number;
  status: 'free' | 'mine' | 'danger' | 'neutral';
};

export function roadbook(s: State, who = s.players[s.turn]?.id ?? 'p0'): RoadbookItem[] {
  const me = s.players.find((p) => p.id === who);
  if (!me) return [];
  const items: RoadbookItem[] = [];
  for (let k = 2; k <= 12; k++) {
    const p = P2D6[k];
    const i = (me.pos + k) % s.board.length;
    const t = s.board[i];
    const o = s.owner[i];
    let rent = 0;
    let status: RoadbookItem['status'] = 'neutral';
    if ('price' in t) {
      if (o === undefined) status = 'free';
      else if (o === who) status = 'mine';
      else if (!s.mortgaged[i]) {
        rent = rentOf(s, i, k);
        status = 'danger';
      }
    } else if (t.kind === 'tax') {
      rent = t.amount;
      status = 'danger';
    } else if (t.kind === 'gotojail') {
      rent = BAIL_COST;
      status = 'danger';
    }
    items.push({ step: k, tile: i, p, rent, risk: rent * p, status });
  }
  return items;
}

export function aiAction(s: State): Action {
  const me = s.players[s.turn];
  const persona = PLAYER_SLOTS[me.pat] ?? PLAYER_SLOTS[1];

  if (s.phase === 'debt' && s.debt) {
    if (me.cash >= s.debt.amount) return { t: 'settle' };
    for (let i = 0; i < s.board.length; i++) {
      const t = s.board[i];
      if (canMortgage(s, me.id, i) && ('group' in t ? !ownsFullGroup(s, t.group, me.id) : true)) {
        return { t: 'mortgage', tile: i };
      }
    }
    for (let i = s.board.length - 1; i >= 0; i--) {
      if (canSellHouse(s, me.id, i)) return { t: 'sellHouse', tile: i };
    }
    for (let i = 0; i < s.board.length; i++) {
      if (canMortgage(s, me.id, i)) return { t: 'mortgage', tile: i };
    }
    return { t: 'bankrupt' };
  }

  if (s.phase === 'roll') {
    if (me.jail > 0) {
      if (me.jailCards > 0) return { t: 'bail' };
      if (s.round <= Math.round(s.parRounds * 0.55) && me.cash >= persona.reserve + BAIL_COST) return { t: 'bail' };
    }
    return { t: 'roll' };
  }

  if (s.phase === 'buy') {
    const t = s.board[me.pos];
    if ('price' in t) {
      const isHome = persona.homeGroup.includes(t.group);
      const keep = persona.reserve * (1 - persona.greed * 0.7) * (isHome ? 0.45 : 1);
      if (me.cash - t.price >= keep) return { t: 'buy' };
    }
    return { t: 'skip' };
  }

  if (s.phase === 'end') {
    for (let i = 0; i < s.board.length; i++) {
      if (canUnmortgage(s, me.id, i)) {
        const cost = unmortgageCost(s.board[i]);
        if (me.cash - cost >= persona.reserve + 150) return { t: 'unmortgage', tile: i };
      }
    }
    const buildBuffer = Math.round(persona.reserve * (1.25 - persona.builder * 0.5));
    for (let i = s.board.length - 1; i >= 0; i--) {
      if (canBuild(s, me.id, i) && me.cash - buildCost(s.board[i]) >= buildBuffer) {
        return { t: 'build', tile: i };
      }
    }
    return { t: 'end' };
  }

  return { t: 'end' };
}
