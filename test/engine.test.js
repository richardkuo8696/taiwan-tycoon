import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, act, actor, phase, rentOf, worth, playerOf, current, RuleError, liquidity, groupTiles } from '../js/engine.js';
import { decide } from '../js/bot.js';
import { MODES, MAPS, SIZE, SALARY, JAIL_POS, ITEMS, TOKENS, COLORS, MAX_PLAYERS } from '../js/data.js';

const seeded = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const game = (mode = 'classic', n = 2, extra = {}) => newGame({
  players: Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}`, team: i % 2 })),
  settings: { ...MODES[mode].settings, ...extra },
});
/** 讓下一次擲骰固定是指定點數 */
const rolls = (...dice) => { let k = 0; return () => (k < dice.length ? (dice[k++] - 0.5) / 6 : 0.5); };
const own = (s, id, ...tiles) => tiles.forEach((i) => { s.tiles[i] = { owner: id, level: 0, mort: false }; });
const total = (s) => s.pot + s.players.reduce((n, p) => n + p.cash, 0);

test('每張地圖的資料都完整', () => {
  for (const [id, m] of Object.entries(MAPS)) {
    assert.equal(m.tiles.length, SIZE, id);
    [0, 9, 18, 27].forEach((i, k) => assert.equal(m.tiles[i].type, ['start', 'jail', 'rest', 'gojail'][k]));
    const count = (type) => m.tiles.filter((t) => t.type === type).length;
    assert.deepEqual(['land', 'station', 'utility', 'chance', 'fate', 'tax'].map(count), [21, 4, 2, 2, 2, 1], id);
    assert.ok(m.tiles.every((t) => t.name), id);
    assert.equal(new Set(m.tiles.filter((t) => t.price).map((t) => t.name)).size, 27, id);
    Object.keys(m.groups).forEach((g) => assert.equal(groupTiles({ settings: { map: id } }, g).length, 3));
    assert.equal(m.levels.length, 6);
    for (const c of [...m.cards.chance, ...m.cards.fate]) {
      assert.ok(c.text && (!c.fx.item || c.alt), id);
      if ('go' in c.fx) assert.ok(c.fx.go >= 0, `${id}：${c.text}`);
    }
    for (const w of ['depart', 'jailed', 'stuck', 'freed', 'fee', 'pass', 'pot']) assert.ok(m.words[w], id);
  }
  assert.equal(Object.keys(TOKENS).length, MAX_PLAYERS);
  assert.equal(new Set(COLORS).size, MAX_PLAYERS);
});

test('買地、付過路費、整區加倍', () => {
  const s = game();
  act(s, 'p0', { type: 'roll' }, rolls(1, 2));
  assert.equal(phase(s), 'buy');
  act(s, 'p0', { type: 'buy' });
  assert.equal(playerOf(s, 'p0').cash, 15000 - 600);
  act(s, 'p0', { type: 'end' });
  act(s, 'p1', { type: 'roll' }, rolls(1, 2));
  assert.equal(playerOf(s, 'p1').cash, 15000 - 50);
  own(s, 'p0', 1, 3, 4);
  assert.equal(rentOf(s, 3), 100);
  s.tiles[3].mort = true;
  assert.equal(rentOf(s, 3), 0);
});

test('不是自己的回合、不合規則的動作都會被擋', () => {
  const s = game();
  assert.throws(() => act(s, 'p1', { type: 'roll' }), RuleError);
  for (const a of [null, {}, { type: 'constructor' }, { type: 'end' }, { type: 'buy' }, { type: 'bid', amount: 100 },
    { type: 'build', tile: 1 }, { type: 'mortgage', tile: 'x' }, { type: 'trade', to: 'p0', give: [1] },
    { type: 'trade', to: 'p1', give: [], get: [], cash: -5000 }, { type: 'trade', to: 'p1', give: [NaN] },
    { type: 'item', item: 'remote', target: 3 }]) assert.throws(() => act(s, 'p0', a), RuleError);
});

test('經過起點領薪水', () => {
  const s = game();
  s.players[0].pos = 34;
  act(s, 'p0', { type: 'roll' }, rolls(1, 2));
  assert.equal(playerOf(s, 'p0').cash, 15000 + SALARY);
});

test('同點再擲一次，連續三次同點去塞車', () => {
  const s = game();
  s.players[0].pos = 7; // 7 -> 9 國道塞車（路過）
  act(s, 'p0', { type: 'roll' }, rolls(1, 1));
  assert.equal(phase(s), 'roll');
  s.doubles = 2;
  act(s, 'p0', { type: 'roll' }, rolls(1, 1));
  assert.equal(playerOf(s, 'p0').pos, JAIL_POS);
  assert.equal(playerOf(s, 'p0').jail, 3);
  assert.equal(phase(s), 'end');
});

test('塞車第三次沒擲出同點要付錢並前進', () => {
  const s = game();
  Object.assign(s.players[0], { pos: JAIL_POS, jail: 1 });
  act(s, 'p0', { type: 'roll' }, rolls(1, 2));
  const p = playerOf(s, 'p0');
  assert.equal(p.jail, 0);
  assert.equal(p.pos, 12);
  assert.equal(p.cash, 14500);
});

test('蓋房子要整區且平均', () => {
  const s = game();
  own(s, 'p0', 1, 3);
  assert.throws(() => act(s, 'p0', { type: 'build', tile: 1 }), RuleError);
  own(s, 'p0', 4);
  act(s, 'p0', { type: 'build', tile: 1 });
  assert.throws(() => act(s, 'p0', { type: 'build', tile: 1 }), RuleError);
  assert.throws(() => act(s, 'p0', { type: 'mortgage', tile: 3 }), RuleError);
  act(s, 'p0', { type: 'sell', tile: 1 });
  assert.equal(playerOf(s, 'p0').cash, 15000 - 250);
});

test('拍賣輪流出價，最高的人得標', () => {
  const s = game('classic', 3);
  act(s, 'p0', { type: 'roll' }, rolls(1, 2));
  act(s, 'p0', { type: 'skip' });
  assert.equal(actor(s), 'p1');
  act(s, 'p1', { type: 'bid', amount: 100 });
  assert.throws(() => act(s, 'p2', { type: 'bid', amount: 100 }), RuleError);
  act(s, 'p2', { type: 'bid', amount: 300 });
  act(s, 'p0', { type: 'pass' });
  act(s, 'p1', { type: 'pass' });
  assert.equal(s.tiles[3].owner, 'p2');
  assert.equal(playerOf(s, 'p2').cash, 14700);
  assert.equal(phase(s), 'end');
});

test('交易：同意後土地和現金互換', () => {
  const s = game();
  own(s, 'p0', 1);
  own(s, 'p1', 6);
  act(s, 'p0', { type: 'trade', to: 'p1', give: [1], get: [6], cash: 500 });
  assert.equal(actor(s), 'p1');
  assert.throws(() => act(s, 'p0', { type: 'accept' }), RuleError);
  act(s, 'p1', { type: 'accept' });
  assert.equal(s.tiles[1].owner, 'p1');
  assert.equal(s.tiles[6].owner, 'p0');
  assert.equal(playerOf(s, 'p1').cash, 15500);
  assert.equal(phase(s), 'roll');
});

test('付不出來要先籌錢，籌不出來就破產並交出土地', () => {
  const s = game();
  own(s, 'p1', 35);
  s.tiles[35].level = 5;
  own(s, 'p0', 5);
  Object.assign(s.players[0], { pos: 32, cash: 19500 });
  const s2 = structuredClone(s);
  act(s, 'p0', { type: 'roll' }, rolls(1, 2));
  assert.equal(phase(s), 'debt');
  assert.throws(() => act(s, 'p0', { type: 'end' }), RuleError);
  act(s, 'p0', { type: 'mortgage', tile: 5 });
  assert.equal(phase(s), 'end');
  assert.equal(playerOf(s, 'p0').cash, 500);
  s2.players[0].cash = 100;
  act(s2, 'p0', { type: 'roll' }, rolls(1, 2));
  assert.deepEqual(s2.over, { winners: ['p1'], reason: 'last' });
  assert.equal(s2.tiles[5].owner, 'p1');
});

test('路障擋路、遙控骰子、均富、免費卡', () => {
  const s = game('chaos');
  s.players[0].items = ['block', 'remote', 'share'];
  act(s, 'p0', { type: 'item', item: 'block', target: 3 });
  assert.throws(() => act(s, 'p0', { type: 'item', item: 'remote', target: 5 }), RuleError);
  act(s, 'p0', { type: 'roll' }, rolls(3, 4));
  assert.equal(playerOf(s, 'p0').pos, 3);
  assert.deepEqual(s.blocks, []);
  act(s, 'p0', { type: 'buy' });
  act(s, 'p0', { type: 'end' });
  s.players[1].items = ['remote', 'free'];
  const { cash } = playerOf(s, 'p1');
  act(s, 'p1', { type: 'item', item: 'remote', target: 3 });
  assert.equal(playerOf(s, 'p1').cash, cash);
  assert.deepEqual(playerOf(s, 'p1').items, []);
  act(s, 'p1', { type: 'end' });
  s.players[0].cash = 1000;
  s.players[1].cash = 5010;
  act(s, 'p0', { type: 'item', item: 'share', target: 'p1' });
  assert.equal(s.players[0].cash + s.players[1].cash, 6010);
});

test('隊友之間不收過路費', () => {
  const s = game('team', 4);
  own(s, 'p2', 3);
  const before = playerOf(s, 'p0').cash;
  act(s, 'p0', { type: 'roll' }, rolls(1, 2));
  assert.equal(playerOf(s, 'p0').cash, before);
});

function checkInvariants(s) {
  for (const p of s.players) {
    assert.ok(Number.isInteger(p.cash) && p.cash >= 0, `現金異常 ${p.cash}`);
    assert.ok(p.pos >= 0 && p.pos < SIZE && p.items.length <= 5);
    if (!p.out) assert.ok(worth(s, p.id) >= p.cash && liquidity(s, p.id) >= p.cash);
  }
  for (const t of Object.values(s.tiles)) {
    assert.ok(!playerOf(s, t.owner).out && t.level >= 0 && t.level <= 5 && !(t.mort && t.level));
  }
  if (s.over) assert.equal(actor(s), null);
  else assert.ok(!playerOf(s, actor(s)).out);
}

test('電腦對戰一定能分出勝負，過程中數值都合理', () => {
  const rng = seeded(7);
  for (const mode of Object.keys(MODES)) {
    for (const n of [2, 3, 6, 10]) {
      for (let g = 0; g < (n > 6 ? 4 : 12); g++) {
        const s = game(mode, n, { map: Object.keys(MAPS)[g % 4] });
        let steps = 0;
        while (!s.over) {
          act(s, actor(s), decide(s, actor(s), rng), rng);
          checkInvariants(s);
          assert.ok(++steps < 20000, `${mode} ${n} 人沒有結束`);
        }
        assert.ok(s.over.winners.length >= 1);
      }
    }
  }
});

test('隨機亂玩也不會弄壞狀態，被拒絕的動作不改變任何東西', () => {
  const rng = seeded(42);
  const pick = (a) => a[Math.floor(rng() * a.length)];
  const types = ['roll', 'roll', 'end', 'end', 'buy', 'skip', 'upgrade', 'build', 'sell', 'mortgage', 'unmortgage', 'raise', 'trade',
    'accept', 'reject', 'item', 'item', 'bid', 'pass', 'bail', 'jailcard'];
  for (let g = 0; g < 40; g++) {
    const s = game(pick(Object.keys(MODES)), 4, { map: pick(Object.keys(MAPS)) });
    for (let k = 0; k < 3000 && !s.over; k++) {
      const tile = () => Math.floor(rng() * SIZE);
      const a = {
        type: pick(types), tile: tile(), to: pick(s.players).id, give: rng() < 0.7 ? [tile()] : [], get: rng() < 0.5 ? [tile()] : [],
        cash: Math.floor((rng() - 0.5) * 40) * 100, amount: (s.auction?.bid ?? 0) + 100, item: pick(Object.keys(ITEMS)),
        target: rng() < 0.5 ? tile() : pick(s.players).id,
      };
      const before = JSON.stringify(s);
      try { act(s, actor(s), a, rng); } catch (e) {
        assert.ok(e instanceof RuleError, e.stack);
        assert.equal(JSON.stringify(s), before);
      }
      checkInvariants(s);
    }
  }
});

test('玩家之間付錢不會憑空多出或消失', () => {
  const s = game();
  own(s, 'p1', 3);
  const before = total(s);
  act(s, 'p0', { type: 'roll' }, rolls(1, 2));
  assert.equal(total(s), before);
  assert.equal(current(s).id, 'p0');
});
