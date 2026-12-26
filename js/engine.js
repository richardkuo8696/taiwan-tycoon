// 遊戲規則引擎：純資料進、純資料出，不碰畫面也不碰網路。
// act() 會直接修改傳入的 state，並回傳發生了哪些事件（給動畫和紀錄用）。
// 規則不允許的動作一律丟出 RuleError，呼叫端應該先複製 state 再呼叫。

import {
  SIZE, JAIL_POS, JAIL_FEE, STATION_RENT, UTILITY_MULT, ITEMS, MAX_ITEMS,
  SALARY, INFLATION_ROUND, boardOf,
} from './data.js';

export class RuleError extends Error {}
const need = (ok, msg) => { if (!ok) throw new RuleError(msg); };
const isTile = (i) => Number.isInteger(i) && i >= 0 && i < SIZE;

const allTiles = Array.from({ length: SIZE }, (_, i) => i);

export const BID_STEP = 100;
export const TRADES_PER_TURN = 3;

export function newGame({ players, settings }) {
  need(players.length >= 2, '至少要兩位玩家');
  if (settings.teams) need(new Set(players.map((p) => p.team)).size === 2, '兩隊都要有人');
  const s = {
    settings,
    players: players.map((p) => ({
      id: p.id, name: p.name, token: p.token, color: p.color, team: p.team ?? 0,
      cash: settings.startCash, pos: 0, jail: 0, jailCards: 0, slow: 0, items: [], out: false,
    })),
    tiles: {},
    blocks: [],
    pot: 0,
    turn: 0,
    round: 1,
    step: 'roll',
    again: false,
    doubles: 0,
    usedItem: false,
    trades: 0,
    dice: null,
    debts: [],
    auction: null,
    trade: null,
    lastCard: {},
    over: null,
  };
  if (settings.items) {
    const keys = Object.keys(ITEMS);
    s.players.forEach((p, i) => { p.items = [keys[(i * 3) % keys.length], keys[(i * 3 + 1) % keys.length]]; });
  }
  return s;
}

/* ---------- 查詢 ---------- */

export const playerOf = (s, id) => s.players.find((p) => p.id === id);
export const current = (s) => s.players[s.turn];
export const alive = (s) => s.players.filter((p) => !p.out);
export const ownerOf = (s, i) => s.tiles[i]?.owner ?? null;
export const levelOf = (s, i) => s.tiles[i]?.level ?? 0;
export const tilesOf = (s, id) => Object.keys(s.tiles).map(Number).filter((i) => s.tiles[i].owner === id);
export const allies = (s, a, b) => a === b || (s.settings.teams && playerOf(s, a).team === playerOf(s, b).team);
export const groupTiles = (s, g) => boardOf(s).tiles.flatMap((t, i) => (t.group === g ? [i] : []));
export const hasGroup = (s, id, g) => groupTiles(s, g).every((i) => ownerOf(s, i) === id);

export function phase(s) {
  if (s.over) return 'over';
  if (s.trade) return 'trade';
  if (s.debts.length) return 'debt';
  if (s.auction) return 'auction';
  return s.step;
}

/** 現在輪到誰做決定 */
export function actor(s) {
  switch (phase(s)) {
    case 'over': return null;
    case 'trade': return s.trade.to;
    case 'debt': return s.debts[0].from;
    case 'auction': return s.auction.queue[0];
    default: return current(s).id;
  }
}

export const isOwnable = (s, i) => 'price' in boardOf(s).tiles[i];
export const mortgageValue = (s, i) => boardOf(s).tiles[i].price / 2;
export const unmortgageCost = (s, i) => Math.round(boardOf(s).tiles[i].price * 0.55);
export const houseCost = (s, i) => boardOf(s).groups[boardOf(s).tiles[i].group].house;

export function worth(s, id) {
  return tilesOf(s, id).reduce((sum, i) => {
    const t = s.tiles[i];
    return sum + (t.mort ? mortgageValue(s, i) : boardOf(s).tiles[i].price) + (t.level ? t.level * houseCost(s, i) : 0);
  }, playerOf(s, id).cash);
}

export const teamWorth = (s, team) => {
  const members = s.players.filter((p) => p.team === team);
  return members.reduce((sum, p) => sum + (p.out ? 0 : worth(s, p.id)), 0) / members.length;
};

/** 把所有東西賣光抵押光，最多能湊出多少現金 */
export function liquidity(s, id) {
  return tilesOf(s, id).reduce((sum, i) => {
    const t = s.tiles[i];
    return sum + (t.mort ? 0 : mortgageValue(s, i)) + (t.level ? t.level * houseCost(s, i) / 2 : 0);
  }, playerOf(s, id).cash);
}

export function inflation(s) {
  if (s.settings.win.type === 'rounds' || s.round <= INFLATION_ROUND) return 1;
  return 1 + (s.round - INFLATION_ROUND) * 0.2;
}

export function rentOf(s, i, dice = 7) {
  const own = s.tiles[i];
  if (!own || own.mort) return 0;
  const t = boardOf(s).tiles[i];
  let rent;
  if (t.type === 'land') {
    rent = t.rent[own.level];
    if (!own.level && hasGroup(s, own.owner, t.group)) rent *= 2;
  } else {
    const count = tilesOf(s, own.owner).filter((j) => boardOf(s).tiles[j].type === t.type).length;
    rent = t.type === 'station' ? STATION_RENT[count] : UTILITY_MULT[count] * dice;
  }
  return Math.round(rent * inflation(s) / 10) * 10;
}

export function canBuild(s, id, i) {
  const t = boardOf(s).tiles[i];
  const own = s.tiles[i];
  if (t?.type !== 'land' || own?.owner !== id || own.mort || own.level >= 5) return false;
  if (playerOf(s, id).cash < houseCost(s, i)) return false;
  if (s.settings.freeBuild) return true;
  return hasGroup(s, id, t.group) && groupTiles(s, t.group).every((j) => !s.tiles[j].mort && s.tiles[j].level >= own.level);
}

export function canSell(s, id, i) {
  const own = s.tiles[i];
  if (own?.owner !== id || !own.level) return false;
  return s.settings.freeBuild || groupTiles(s, boardOf(s).tiles[i].group).every((j) => levelOf(s, j) <= own.level);
}

const bareGroup = (s, i) => boardOf(s).tiles[i].type !== 'land'
  || (s.settings.freeBuild ? !levelOf(s, i) : groupTiles(s, boardOf(s).tiles[i].group).every((j) => !levelOf(s, j)));

export const canMortgage = (s, id, i) => s.tiles[i]?.owner === id && !s.tiles[i].mort && bareGroup(s, i);
export const canUnmortgage = (s, id, i) => s.tiles[i]?.owner === id && s.tiles[i].mort && playerOf(s, id).cash >= unmortgageCost(s, i);
export const canTradeTile = (s, id, i) => s.tiles[i]?.owner === id && bareGroup(s, i);

/** 這個道具可以指定哪些目標 */
export function itemTargets(s, id, item) {
  const p = playerOf(s, id);
  const lands = Object.keys(s.tiles).map(Number);
  switch (item) {
    case 'remote': return [1, 2, 3, 4, 5, 6];
    case 'block': return allTiles.filter((i) => {
      const d = Math.min((i - p.pos + SIZE) % SIZE, (p.pos - i + SIZE) % SIZE);
      return d >= 1 && d <= 8 && !s.blocks.includes(i);
    });
    case 'turtle': return alive(s).filter((o) => !allies(s, id, o.id)).map((o) => o.id);
    case 'share': return alive(s).filter((o) => o.id !== id).map((o) => o.id);
    case 'wreck': return lands.filter((i) => s.tiles[i].level > 0 && !allies(s, id, s.tiles[i].owner));
    case 'seize': return lands.filter((i) => !s.tiles[i].level && !allies(s, id, s.tiles[i].owner) && p.cash >= boardOf(s).tiles[i].price * 1.5);
    case 'taxi': return p.jail ? [] : allTiles.filter((i) => i !== p.pos);
    default: return [];
  }
}

/* ---------- 內部流程 ---------- */

function pay(s, ev, from, to, amount, why) {
  playerOf(s, from).cash -= amount;
  if (to) playerOf(s, to).cash += amount; else s.pot += amount;
  ev.push({ t: 'pay', from, to, amount, why });
}

function gain(s, ev, id, amount, why) {
  playerOf(s, id).cash += amount;
  ev.push({ t: 'gain', id, amount, why });
}

function charge(s, ev, from, to, amount, why) {
  if (amount > 0) s.debts.push({ from, to, amount, why });
}

function finish(s) {
  const p = current(s);
  if (s.again && !p.jail && !p.out) {
    s.again = false;
    s.step = 'roll';
  } else s.step = 'end';
}

function sendToJail(s, ev, p) {
  p.pos = JAIL_POS;
  p.jail = 3;
  s.again = false;
  ev.push({ t: 'jail', id: p.id });
  finish(s);
}

function giveItem(s, ev, p, rng, n = 1) {
  const keys = Object.keys(ITEMS);
  for (let k = 0; k < n && p.items.length < MAX_ITEMS; k++) {
    const item = keys[Math.floor(rng() * keys.length)];
    p.items.push(item);
    ev.push({ t: 'getitem', id: p.id, item });
  }
}

function passStart(s, ev, p, rng) {
  gain(s, ev, p.id, SALARY, 'salary');
  if (s.settings.items) giveItem(s, ev, p, rng);
}

function walk(s, ev, p, steps, rng) {
  const dir = Math.sign(steps);
  const path = [];
  let passed = false;
  let blocked = false;
  for (let k = 0; k < Math.abs(steps); k++) {
    p.pos = (p.pos + dir + SIZE) % SIZE;
    path.push(p.pos);
    if (p.pos === 0 && dir > 0) passed = true;
    if (s.blocks.includes(p.pos)) {
      s.blocks = s.blocks.filter((b) => b !== p.pos);
      blocked = true;
      break;
    }
  }
  ev.push({ t: 'move', id: p.id, path });
  if (blocked) ev.push({ t: 'blocked', id: p.id, tile: p.pos });
  if (passed) passStart(s, ev, p, rng);
  land_(s, ev, p, rng);
}

function fly(s, ev, p, dest, rng) {
  const wrap = dest < p.pos;
  p.pos = dest;
  ev.push({ t: 'move', id: p.id, path: [dest], fly: true });
  if (wrap) passStart(s, ev, p, rng);
  land_(s, ev, p, rng);
}

function drawCard(s, ev, p, deck, rng) {
  const cards = boardOf(s).cards[deck];
  let n = Math.floor(rng() * (cards.length - 1));
  if (n >= (s.lastCard[deck] ?? cards.length)) n++;
  s.lastCard[deck] = n;
  const card = cards[n];
  const fx = card.fx.item && !s.settings.items ? card.alt : card.fx;
  ev.push({ t: 'card', id: p.id, deck, n });

  if (fx.go !== undefined) return fly(s, ev, p, fx.go, rng);
  if (fx.step) return walk(s, ev, p, fx.step, rng);
  if (fx.jail) return sendToJail(s, ev, p);
  if (fx.station) {
    let i = p.pos;
    do i = (i + 1) % SIZE; while (boardOf(s).tiles[i].type !== 'station');
    return fly(s, ev, p, i, rng);
  }
  if (fx.cash > 0) gain(s, ev, p.id, fx.cash, 'card');
  if (fx.cash < 0) charge(s, ev, p.id, null, -fx.cash, 'card');
  if (fx.each) {
    for (const o of alive(s)) {
      if (allies(s, p.id, o.id)) continue;
      if (fx.each > 0) charge(s, ev, o.id, p.id, fx.each, 'card');
      else charge(s, ev, p.id, o.id, -fx.each, 'card');
    }
  }
  if (fx.jailcard) p.jailCards++;
  if (fx.item) giveItem(s, ev, p, rng, fx.item);
  if (fx.repair) charge(s, ev, p.id, null, fx.repair * tilesOf(s, p.id).reduce((n2, i) => n2 + levelOf(s, i), 0), 'card');
  return finish(s);
}

function land_(s, ev, p, rng) {
  const i = p.pos;
  const t = boardOf(s).tiles[i];
  if (t.type === 'chance' || t.type === 'fate') return drawCard(s, ev, p, t.type, rng);
  if (t.type === 'gojail') return sendToJail(s, ev, p);
  if (t.type === 'tax') charge(s, ev, p.id, null, t.amount, 'tax');
  if (t.type === 'rest' && s.pot > 0) {
    const amount = s.pot;
    s.pot = 0;
    gain(s, ev, p.id, amount, 'pot');
  }
  if (isOwnable(s, i)) {
    const owner = ownerOf(s, i);
    if (!owner) { s.step = 'buy'; return undefined; }
    if (owner === p.id) {
      if (s.settings.freeBuild && canBuild(s, p.id, i)) { s.step = 'upgrade'; return undefined; }
    } else if (!allies(s, owner, p.id)) {
      const dice = s.dice ? s.dice.reduce((a, b) => a + b, 0) : 7;
      const rent = rentOf(s, i, dice);
      const free = p.items.indexOf('free');
      if (rent > 0 && free >= 0) {
        p.items.splice(free, 1);
        ev.push({ t: 'free', id: p.id, tile: i, amount: rent });
      } else charge(s, ev, p.id, owner, rent, 'rent');
    }
  }
  return finish(s);
}

function bankrupt(s, ev, id, to) {
  const p = playerOf(s, id);
  ev.push({ t: 'bankrupt', id, to });
  let cash = p.cash;
  for (const i of tilesOf(s, id)) {
    const own = s.tiles[i];
    if (own.level) cash += own.level * houseCost(s, i) / 2;
    if (to) s.tiles[i] = { owner: to, level: 0, mort: own.mort };
    else delete s.tiles[i];
  }
  if (to) playerOf(s, to).cash += cash; else s.pot += cash;
  Object.assign(p, { cash: 0, out: true, items: [], jailCards: 0, jail: 0, slow: 0 });
  s.debts = s.debts.filter((d) => d.from !== id).map((d) => (d.to === id ? { ...d, to: null } : d));
  if (s.auction) s.auction.queue = s.auction.queue.filter((q) => q !== id);
}

function endGame(s, ev, winners, reason) {
  s.over = { winners, reason };
  s.debts = [];
  s.auction = null;
  s.trade = null;
  ev.push({ t: 'over', winners, reason });
}

function checkLast(s, ev) {
  const left = alive(s);
  const sides = new Set(left.map((p) => (s.settings.teams ? p.team : p.id)));
  if (sides.size > 1) return;
  endGame(s, ev, s.settings.teams ? s.players.filter((p) => p.team === left[0].team).map((p) => p.id) : [left[0].id], 'last');
}

/** 目前排名，分數高的在前面。組隊時同隊同分。 */
export function ranking(s) {
  const score = (p) => (p.out ? 0 : worth(s, p.id));
  const side = (p) => (s.settings.teams ? teamWorth(s, p.team) : score(p));
  return s.players.map((p) => ({ id: p.id, worth: score(p), side: side(p) }))
    .sort((a, b) => b.side - a.side || b.worth - a.worth);
}

function topSide(s) {
  const best = ranking(s)[0].side;
  return ranking(s).filter((r) => r.side === best).map((r) => r.id);
}

function nextTurn(s, ev) {
  const { win } = s.settings;
  if (win.type === 'wealth' && ranking(s)[0].side >= win.value) return endGame(s, ev, topSide(s), 'wealth');
  do {
    s.turn++;
    if (s.turn >= s.players.length) {
      s.turn = 0;
      s.round++;
      if (win.type === 'rounds' && s.round > win.value) {
        s.round = win.value;
        return endGame(s, ev, topSide(s), 'rounds');
      }
      ev.push({ t: 'round', round: s.round });
    }
  } while (current(s).out);
  Object.assign(s, { step: 'roll', again: false, doubles: 0, usedItem: false, trades: 0, dice: null });
  ev.push({ t: 'turn', id: current(s).id });
  return undefined;
}

function pruneAuction(s, ev) {
  const a = s.auction;
  if (!a) return;
  a.queue = a.queue.filter((id) => id === a.by || playerOf(s, id).cash >= a.bid + BID_STEP);
  if (a.queue.length > 1 || (a.queue.length === 1 && a.queue[0] !== a.by)) return;
  s.auction = null;
  if (a.by) {
    playerOf(s, a.by).cash -= a.bid;
    s.tiles[a.tile] = { owner: a.by, level: 0, mort: false };
  }
  ev.push({ t: 'sold', id: a.by, tile: a.tile, amount: a.bid });
  finish(s);
}

/** 每個動作結束後，把能自動處理的事情處理完 */
function settle(s, ev) {
  while (!s.over && s.debts.length) {
    const d = s.debts[0];
    if (playerOf(s, d.from).cash >= d.amount) {
      s.debts.shift();
      pay(s, ev, d.from, d.to, d.amount, d.why);
    } else if (liquidity(s, d.from) < d.amount) {
      bankrupt(s, ev, d.from, d.to);
      checkLast(s, ev);
    } else return;
  }
  if (s.over || s.trade) return;
  if (current(s).out) nextTurn(s, ev);
  else pruneAuction(s, ev);
}

/* ---------- 玩家動作 ---------- */

function moveByRoll(s, ev, p, dice, rng) {
  s.dice = dice;
  const sum = dice.reduce((a, b) => a + b, 0);
  const double = dice.length === 2 && dice[0] === dice[1];
  ev.push({ t: 'dice', id: p.id, dice });
  if (p.jail) {
    if (double) {
      p.jail = 0;
      ev.push({ t: 'freed', id: p.id });
    } else {
      p.jail--;
      if (p.jail) { s.step = 'end'; return; }
      charge(s, ev, p.id, null, JAIL_FEE, 'jail');
      ev.push({ t: 'freed', id: p.id });
    }
    walk(s, ev, p, sum, rng);
    return;
  }
  if (double) {
    s.doubles++;
    if (s.doubles >= 3) {
      ev.push({ t: 'speeding', id: p.id });
      sendToJail(s, ev, p);
      return;
    }
    s.again = true;
  }
  walk(s, ev, p, sum, rng);
}

const manageable = (s, id) => (phase(s) === 'debt' ? actor(s) === id
  : ['roll', 'buy', 'upgrade', 'end'].includes(phase(s)) && current(s).id === id);

const ACTIONS = {
  roll(s, ev, p, a, rng) {
    need(phase(s) === 'roll', '現在不能擲骰子');
    const d = () => 1 + Math.floor(rng() * 6);
    if (p.slow && !p.jail) {
      p.slow--;
      moveByRoll(s, ev, p, [1], rng);
    } else moveByRoll(s, ev, p, [d(), d()], rng);
  },
  bail(s, ev, p) {
    need(phase(s) === 'roll' && p.jail, '你沒有塞在國道上');
    need(p.cash >= JAIL_FEE, '現金不夠');
    pay(s, ev, p.id, null, JAIL_FEE, 'jail');
    p.jail = 0;
    ev.push({ t: 'freed', id: p.id });
  },
  jailcard(s, ev, p) {
    need(phase(s) === 'roll' && p.jail && p.jailCards, '沒有可以用的卡');
    p.jailCards--;
    p.jail = 0;
    ev.push({ t: 'freed', id: p.id });
  },
  buy(s, ev, p) {
    need(phase(s) === 'buy', '現在不能買地');
    const { price } = boardOf(s).tiles[p.pos];
    need(p.cash >= price, '現金不夠');
    p.cash -= price;
    s.tiles[p.pos] = { owner: p.id, level: 0, mort: false };
    ev.push({ t: 'buy', id: p.id, tile: p.pos, amount: price });
    finish(s);
  },
  skip(s, ev, p) {
    need(['buy', 'upgrade'].includes(phase(s)), '現在沒有東西可以略過');
    if (s.step === 'buy' && s.settings.auction) {
      const order = [...s.players.slice(s.turn + 1), ...s.players.slice(0, s.turn + 1)];
      s.auction = { tile: p.pos, bid: 0, by: null, queue: order.filter((o) => !o.out).map((o) => o.id) };
      ev.push({ t: 'auction', tile: p.pos });
    } else finish(s);
  },
  upgrade(s, ev, p) {
    need(phase(s) === 'upgrade' && canBuild(s, p.id, p.pos), '現在不能加蓋');
    build(s, ev, p, p.pos);
    finish(s);
  },
  bid(s, ev, p, { amount }) {
    need(phase(s) === 'auction', '現在沒有拍賣');
    const a = s.auction;
    need(Number.isInteger(amount) && amount % BID_STEP === 0 && amount >= a.bid + BID_STEP, '出價太低');
    need(p.cash >= amount, '現金不夠');
    a.bid = amount;
    a.by = p.id;
    a.queue.push(a.queue.shift());
    ev.push({ t: 'bid', id: p.id, amount });
  },
  pass(s, ev, p) {
    need(phase(s) === 'auction', '現在沒有拍賣');
    s.auction.queue.shift();
    ev.push({ t: 'pass', id: p.id });
  },
  build(s, ev, p, { tile }) {
    need(!s.settings.freeBuild, '這個玩法要踩到自己的地才能加蓋');
    need(phase(s) !== 'debt' && manageable(s, p.id) && isTile(tile) && canBuild(s, p.id, tile), '這裡還不能蓋');
    build(s, ev, p, tile);
  },
  sell(s, ev, p, { tile }) {
    need(manageable(s, p.id) && isTile(tile) && canSell(s, p.id, tile), '這裡不能拆');
    s.tiles[tile].level--;
    p.cash += houseCost(s, tile) / 2;
    ev.push({ t: 'sell', id: p.id, tile, amount: houseCost(s, tile) / 2 });
    recheckUpgrade(s, p);
  },
  mortgage(s, ev, p, { tile }) {
    need(manageable(s, p.id) && isTile(tile) && canMortgage(s, p.id, tile), '這塊地不能抵押');
    s.tiles[tile].mort = true;
    p.cash += mortgageValue(s, tile);
    ev.push({ t: 'mortgage', id: p.id, tile, amount: mortgageValue(s, tile) });
    recheckUpgrade(s, p);
  },
  unmortgage(s, ev, p, { tile }) {
    need(phase(s) !== 'debt' && manageable(s, p.id) && isTile(tile) && canUnmortgage(s, p.id, tile), '現在不能贖回');
    s.tiles[tile].mort = false;
    p.cash -= unmortgageCost(s, tile);
    ev.push({ t: 'unmortgage', id: p.id, tile, amount: unmortgageCost(s, tile) });
    recheckUpgrade(s, p);
  },
  raise(s, ev, p) {
    need(phase(s) === 'debt', '你沒有欠錢');
    raiseCash(s, ev, p, s.debts[0].amount);
  },
  trade(s, ev, p, { to, give = [], get = [], cash = 0 }) {
    need(['roll', 'end'].includes(phase(s)) && current(s).id === p.id, '現在不能交易');
    need(s.trades < TRADES_PER_TURN, `每回合最多提出 ${TRADES_PER_TURN} 次交易`);
    const o = playerOf(s, to);
    need(o && !o.out && o !== p, '找不到交易對象');
    need(Array.isArray(give) && Array.isArray(get) && Number.isInteger(cash), '交易內容不正確');
    need(give.length + get.length > 0, '至少要放一塊地');
    need(new Set([...give, ...get]).size === give.length + get.length, '同一塊地只能放一次');
    need(give.every((i) => isTile(i) && canTradeTile(s, p.id, i)) && get.every((i) => isTile(i) && canTradeTile(s, to, i)), '有建築的地不能交易');
    need(cash >= 0 ? p.cash >= cash : o.cash >= -cash, '現金不夠');
    s.trades++;
    s.trade = { from: p.id, to, give: [...give], get: [...get], cash };
    ev.push({ t: 'offer', ...s.trade });
  },
  accept(s, ev) {
    need(phase(s) === 'trade', '現在沒有交易');
    const t = s.trade;
    s.trade = null;
    t.give.forEach((i) => { s.tiles[i].owner = t.to; });
    t.get.forEach((i) => { s.tiles[i].owner = t.from; });
    playerOf(s, t.from).cash -= t.cash;
    playerOf(s, t.to).cash += t.cash;
    ev.push({ t: 'deal', ...t });
  },
  reject(s, ev) {
    need(phase(s) === 'trade', '現在沒有交易');
    ev.push({ t: 'nodeal', from: s.trade.from, to: s.trade.to });
    s.trade = null;
  },
  item(s, ev, p, { item, target }, rng) {
    need(phase(s) === 'roll', '擲骰子前才能用道具');
    need(!s.usedItem, '每回合只能用一個道具');
    need(typeof item === 'string' && p.items.includes(item) && ITEMS[item].target !== 'auto', '你沒有這個道具');
    need(itemTargets(s, p.id, item).includes(target), '不能用在這裡');
    need(item !== 'remote' || !p.jail, '受困時不能用遙控骰子');
    p.items.splice(p.items.indexOf(item), 1);
    s.usedItem = true;
    ev.push({ t: 'item', id: p.id, item, target });
    if (item === 'remote') moveByRoll(s, ev, p, [target], rng);
    if (item === 'block') s.blocks.push(target);
    if (item === 'turtle') playerOf(s, target).slow = 2;
    if (item === 'share') {
      const o = playerOf(s, target);
      const total = p.cash + o.cash;
      o.cash = Math.floor(total / 20) * 10;
      p.cash = total - o.cash;
    }
    if (item === 'wreck') s.tiles[target].level--;
    if (item === 'seize') {
      const own = s.tiles[target];
      pay(s, ev, p.id, own.owner, boardOf(s).tiles[target].price * 1.5, 'seize');
      own.owner = p.id;
    }
    if (item === 'taxi') {
      s.dice = null;
      fly(s, ev, p, target, rng);
    }
  },
  end(s, ev) {
    need(phase(s) === 'end', '還有事情沒做完');
    nextTurn(s, ev);
  },
};

function build(s, ev, p, tile) {
  p.cash -= houseCost(s, tile);
  s.tiles[tile].level++;
  ev.push({ t: 'build', id: p.id, tile, level: s.tiles[tile].level, amount: houseCost(s, tile) });
}

// 在加蓋階段先賣掉或抵押了腳下的地，就沒有東西可以加蓋了
function recheckUpgrade(s, p) {
  if (s.step === 'upgrade' && current(s) === p && !canBuild(s, p.id, p.pos)) finish(s);
}

/** 自動湊錢：先抵押空地，不夠再從便宜的建築開始拆 */
export function raiseCash(s, ev, p, amount) {
  while (p.cash < amount) {
    const mine = tilesOf(s, p.id).sort((a, b) => boardOf(s).tiles[a].price - boardOf(s).tiles[b].price);
    const spare = mine.filter((i) => canMortgage(s, p.id, i));
    const lone = spare.find((i) => boardOf(s).tiles[i].type !== 'land' || !hasGroup(s, p.id, boardOf(s).tiles[i].group)) ?? spare[0];
    const house = mine.find((i) => canSell(s, p.id, i));
    if (lone !== undefined) ACTIONS.mortgage(s, ev, p, { tile: lone });
    else if (house !== undefined) ACTIONS.sell(s, ev, p, { tile: house });
    else return;
  }
}

/** 執行一個動作，回傳事件陣列 */
export function act(s, id, action, rng = Math.random) {
  need(!s.over, '遊戲已經結束了');
  need(action && Object.hasOwn(ACTIONS, action.type), '沒有這個動作');
  need(actor(s) === id, '還沒輪到你');
  const ev = [];
  ACTIONS[action.type](s, ev, playerOf(s, id), action, rng);
  settle(s, ev);
  return ev;
}
