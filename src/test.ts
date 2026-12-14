import { COUNTRIES, VN_BOARD, buildCountryBoard, parseBoard, type CountryId } from './board.ts';
import {
  BAIL_COST,
  PLAYER_SLOTS,
  aiAction,
  canBuild,
  createInitialState,
  netWorth,
  roadbook,
  step,
  type Action,
  type MatchConfig,
  type State,
} from './rules.ts';

function check(cond: boolean, msg: string): void {
  if (!cond) throw new Error('Test failed: ' + msg);
}

// 1. Classic VN 40-tile board integrity
const tiles = parseBoard(VN_BOARD);
check(tiles.length === 40, 'VN_BOARD must have 40 tiles');
check(tiles[0].kind === 'go', 'tile 0 go');
check(tiles[10].kind === 'jail', 'tile 10 jail');
check(tiles[20].kind === 'free', 'tile 20 free');
check(tiles[30].kind === 'gotojail', 'tile 30 gotojail');

// 2. All 5 countries (VN, KR, JP, US, CN) & custom expanded board sizes (+0, +10, +20, +30, +40)
const countryIds: CountryId[] = ['vn', 'kr', 'jp', 'us', 'cn'];
for (const cid of countryIds) {
  check(COUNTRIES[cid].zones.length === 4, `${cid} has 4 zones`);
  for (const extra of [0, 10, 20, 30, 40]) {
    const custom = extra === 20 ? ['Phố Tùy Chỉnh A', 'Đại Lộ Tùy Chỉnh B'] : [];
    const b = buildCountryBoard(cid, extra, custom);
    check(b.length === 40 + extra, `${cid} +${extra} must produce ${40 + extra} tiles, got ${b.length}`);
    check(b.filter((t) => t.kind === 'go').length === 1, `${cid} has 1 go`);
    check(b.filter((t) => t.kind === 'jail').length === 1, `${cid} has 1 jail`);
    check(b.filter((t) => t.kind === 'free').length === 1, `${cid} has 1 free`);
    check(b.filter((t) => t.kind === 'gotojail').length === 1, `${cid} has 1 gotojail`);
    if (custom.length > 0) {
      check(b.some((t) => t.name === 'Phố Tùy Chỉnh A'), 'Custom location name injected');
    }
  }
}

// 3. Determinism & non-negative cash across 4, 5, and 6-player matches on standard & expanded boards
function simulateMatch(seed: number, cfg?: Partial<MatchConfig>): { final: State; history: Action[] } {
  let s = createInitialState(seed, cfg);
  const history: Action[] = [];
  let safety = 0;
  while (s.phase !== 'over' && safety < 5000) {
    const act = aiAction(s);
    history.push(act);
    const res = step(s, act);
    s = res.s;
    for (const p of s.players) {
      check(p.cash >= 0, `Negative cash for ${p.id}: ${p.cash}`);
    }
    safety++;
  }
  check(s.phase === 'over', 'Match must reach over state within safety limit');
  check(s.round <= s.parRounds + 1, 'Match must respect parRounds');
  check(s.winner !== null, 'Winner must be chosen');
  return { final: s, history };
}

const m1 = simulateMatch(424242);
const m2 = simulateMatch(424242);
check(JSON.stringify(m1.final) === JSON.stringify(m2.final), 'Same seed + AI policy must yield identical state');

// 5 players in Japan (+10 = 50 tiles) & 6 players in USA (+30 = 70 tiles) & 6 players in China (+20 = 60 tiles)
const sixPlayers = PLAYER_SLOTS.slice(0, 6).map((p) => ({ name: p.name, isAi: true }));
const fivePlayers = PLAYER_SLOTS.slice(0, 5).map((p) => ({ name: p.name, isAi: true }));

const jp5 = simulateMatch(2026, { countryId: 'jp', extraTiles: 10, players: fivePlayers });
check(jp5.final.players.length === 5 && jp5.final.board.length === 50, '5-player 50-tile Japan match verified');

const us6 = simulateMatch(7788, { countryId: 'us', extraTiles: 30, players: sixPlayers });
check(us6.final.players.length === 6 && us6.final.board.length === 70, '6-player 70-tile USA match verified');

const kr6 = simulateMatch(9911, { countryId: 'kr', extraTiles: 20, players: sixPlayers });
check(kr6.final.players.length === 6 && kr6.final.board.length === 60, '6-player 60-tile Korea match verified');

const cn5 = simulateMatch(3344, { countryId: 'cn', extraTiles: 10, players: fivePlayers });
check(cn5.final.players.length === 5 && cn5.final.board.length === 50, '5-player 50-tile China match verified');

// 4. Debt recovery via selling house + mortgaging (avoids instant bankruptcy)
{
  let s = createInitialState(100);
  s.owner[1] = 'p0';
  s.owner[3] = 'p0';
  check(canBuild(s, 'p0', 1), 'canBuild group 1');
  s = step(s, { t: 'build', tile: 1 }).s;
  check(s.houses[1] === 1, 'built 1 house');

  s.owner[39] = 'p1';
  s.houses[39] = 1; // rent = 40 * 5 = 200
  s.players[0].cash = 140;
  let foundSeed = 1;
  for (let cand = 1; cand < 500; cand++) {
    const probe = createInitialState(cand);
    const r = step(probe, { t: 'roll' });
    const diceEv = r.ev.find((e) => e.e === 'dice');
    if (diceEv && diceEv.e === 'dice' && diceEv.d[0] + diceEv.d[1] === 4 && diceEv.d[0] !== diceEv.d[1]) {
      foundSeed = cand;
      break;
    }
  }
  s.seed = foundSeed;
  s.players[0].pos = 35;
  s = step(s, { t: 'roll' }).s;
  check(s.phase === 'debt', 'Player with liquidatable assets enters debt instead of instant bankruptcy');

  s = step(s, { t: 'sellHouse', tile: 1 }).s;
  s = step(s, { t: 'mortgage', tile: 1 }).s;
  s = step(s, { t: 'mortgage', tile: 3 }).s;
  check(s.players[0].cash >= 200, 'Liquidating house + mortgages raises enough cash');
  s = step(s, { t: 'settle' }).s;
  check(s.phase === 'end' && !s.players[0].out, 'Player survives after settling debt');
}

// 5. Jail bail & Roadbook sum
{
  let s = createInitialState(555);
  s.players[0].pos = 10;
  s.players[0].jail = 3;
  s.players[0].jailCards = 1;
  s = step(s, { t: 'bail' }).s;
  check(s.players[0].jail === 0 && s.players[0].jailCards === 0, 'freed via card');

  s.players[0].jail = 2;
  const before = s.players[0].cash;
  s = step(s, { t: 'bail' }).s;
  check(s.players[0].jail === 0 && s.players[0].cash === before - BAIL_COST, 'freed via cash');

  const rb = roadbook(s, 'p0');
  const sum = rb.reduce((acc, x) => acc + x.p, 0);
  check(Math.abs(sum - 1) < 1e-9, '2d6 probabilities sum to 1');
  check(netWorth(s, 'p0') === s.players[0].cash, 'net worth matches cash');
}

console.log('ALL 5-COUNTRY, 6-PLAYER & CUSTOM-BOARD TESTS PASSED');
