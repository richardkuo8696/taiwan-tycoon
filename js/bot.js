// 電腦玩家：看著目前的 state 回傳一個動作。線上玩家斷線或超時時也由它代打。

import { JAIL_FEE, SIZE, boardOf } from './data.js';
import {
  phase, playerOf, tilesOf, rentOf, canBuild, canUnmortgage, canTradeTile, hasGroup, groupTiles, houseCost, alive, allies,
  ownerOf, itemTargets, worth, unmortgageCost, levelOf, BID_STEP,
} from './engine.js';

/** 手上要留多少現金才安心：看附近最貴的過路費 */
function reserve(s, me) {
  let worst = 0;
  for (let k = 2; k <= 12; k++) {
    const i = (me.pos + k) % SIZE;
    const o = ownerOf(s, i);
    if (o && !allies(s, o, me.id)) worst = Math.max(worst, rentOf(s, i));
  }
  return Math.max(800, Math.min(worst * 0.6, 5000));
}

/** 這塊地對某位玩家值多少錢 */
function value(s, id, i) {
  const t = boardOf(s).tiles[i];
  if (t.type === 'utility') return t.price;
  if (t.type === 'station') {
    const n = tilesOf(s, id).filter((j) => j !== i && boardOf(s).tiles[j].type === 'station').length;
    return t.price * (1 + n * 0.25);
  }
  const others = groupTiles(s, t.group).filter((j) => j !== i);
  const mine = others.filter((j) => ownerOf(s, j) === id).length;
  const rival = others.some((j) => { const o = ownerOf(s, j); return o && o !== id; });
  if (mine === others.length) return t.price * 2.2;
  return t.price * (mine ? 1.35 : rival ? 0.95 : 1.1);
}

export function fairTrade(s, id, gets, gives, cash) {
  const me = playerOf(s, id);
  if (cash < 0 && me.cash + cash < reserve(s, me)) return false;
  // 假設交易完成後再估價，才看得出湊成整區的價值
  const after = structuredClone(s);
  const other = s.trade.from === id ? s.trade.to : s.trade.from;
  gets.forEach((i) => { after.tiles[i].owner = id; });
  gives.forEach((i) => { after.tiles[i].owner = other; });
  const mort = (i) => (s.tiles[i].mort ? boardOf(s).tiles[i].price * 0.55 : 0);
  const plus = gets.reduce((n, i) => n + value(after, id, i) - mort(i), 0);
  const minus = gives.reduce((n, i) => n + value(s, id, i) - mort(i), 0);
  const threat = gives.some((i) => boardOf(s).tiles[i].group && hasGroup(after, other, boardOf(s).tiles[i].group)) && !allies(s, id, other) ? 1.6 : 1;
  return plus + cash >= minus * threat * 1.05;
}

function proposeTrade(s, me) {
  if (s.trades >= 1) return null;
  for (const group of new Set(tilesOf(s, me.id).map((i) => boardOf(s).tiles[i].group).filter(Boolean))) {
    const missing = groupTiles(s, group).filter((i) => ownerOf(s, i) !== me.id);
    if (missing.length !== 1) continue;
    const [i] = missing;
    const to = ownerOf(s, i);
    if (!to || !canTradeTile(s, to, i)) continue;
    const swap = tilesOf(s, me.id).find((j) => boardOf(s).tiles[j].group && boardOf(s).tiles[j].group !== group && canTradeTile(s, me.id, j)
      && groupTiles(s, boardOf(s).tiles[j].group).filter((k) => ownerOf(s, k) === to).length === 1);
    const cash = Math.round(boardOf(s).tiles[i].price * (swap === undefined ? 2 : 0.8) / 100) * 100;
    if (me.cash - cash < reserve(s, me)) continue;
    return { type: 'trade', to, give: swap === undefined ? [] : [swap], get: [i], cash };
  }
  return null;
}

function pickItem(s, me, rng) {
  if (s.usedItem || me.jail) return null;
  const rivals = alive(s).filter((o) => !allies(s, me.id, o.id)).sort((a, b) => worth(s, b.id) - worth(s, a.id));
  const top = rivals[0];
  for (const item of me.items) {
    const targets = itemTargets(s, me.id, item);
    if (!targets.length) continue;
    const use = (target) => ({ type: 'item', item, target });
    const freeLand = (i) => boardOf(s).tiles[i].price && !ownerOf(s, i) && me.cash > boardOf(s).tiles[i].price + 800;
    if (item === 'share') {
      const rich = rivals.filter((o) => o.cash > me.cash * 1.6 + 1000).sort((a, b) => b.cash - a.cash)[0];
      if (rich) return use(rich.id);
    } else if (item === 'turtle' && rng() < 0.4) return use(top.id);
    else if (item === 'wreck') return use(targets.sort((a, b) => levelOf(s, b) - levelOf(s, a) || boardOf(s).tiles[b].price - boardOf(s).tiles[a].price)[0]);
    else if (item === 'seize') {
      const good = targets.filter((i) => value(s, me.id, i) >= boardOf(s).tiles[i].price * 1.3 && me.cash - boardOf(s).tiles[i].price * 1.5 > 1000);
      if (good.length) return use(good[0]);
    } else if (item === 'remote') {
      const n = targets.find((k) => freeLand((me.pos + k) % SIZE));
      if (n) return use(n);
    } else if (item === 'taxi') {
      const dest = targets.filter(freeLand).sort((a, b) => value(s, me.id, b) - value(s, me.id, a))[0];
      if (dest !== undefined) return use(dest);
    } else if (item === 'block') {
      const mine = targets.filter((i) => ownerOf(s, i) === me.id).sort((a, b) => rentOf(s, b) - rentOf(s, a))[0];
      if (mine !== undefined && rentOf(s, mine) >= 300) return use(mine);
    }
  }
  return null;
}

function manage(s, me) {
  const keep = reserve(s, me);
  const mine = tilesOf(s, me.id);
  if (!s.settings.freeBuild) {
    const site = mine.filter((i) => canBuild(s, me.id, i) && me.cash - houseCost(s, i) >= keep)
      .sort((a, b) => boardOf(s).tiles[b].price - boardOf(s).tiles[a].price)[0];
    if (site !== undefined) return { type: 'build', tile: site };
  }
  const back = mine.find((i) => canUnmortgage(s, me.id, i) && me.cash - unmortgageCost(s, i) >= keep * 1.5);
  return back === undefined ? null : { type: 'unmortgage', tile: back };
}

export function decide(s, id, rng = Math.random) {
  const me = playerOf(s, id);
  switch (phase(s)) {
    case 'roll': {
      if (me.jail) {
        if (me.jailCards) return { type: 'jailcard' };
        const early = s.round < 12 || Object.keys(s.tiles).length < 18;
        if (early && me.cash >= JAIL_FEE + 1000) return { type: 'bail' };
        return { type: 'roll' };
      }
      return pickItem(s, me, rng) ?? manage(s, me) ?? { type: 'roll' };
    }
    case 'buy': {
      const { price } = boardOf(s).tiles[me.pos];
      const want = value(s, id, me.pos) >= price * 1.3 ? 200 : Math.min(reserve(s, me), 1500) * 0.7;
      return { type: me.cash - price >= want ? 'buy' : 'skip' };
    }
    case 'upgrade':
      return { type: me.cash - houseCost(s, me.pos) >= reserve(s, me) * 0.6 ? 'upgrade' : 'skip' };
    case 'auction': {
      const { tile, bid } = s.auction;
      const limit = Math.min(value(s, id, tile) * 0.95, me.cash - 400);
      const step = Math.max(BID_STEP, Math.round(boardOf(s).tiles[tile].price * 0.1 / 100) * 100);
      const next = bid + step <= limit ? bid + step : bid + BID_STEP;
      return next <= limit ? { type: 'bid', amount: next } : { type: 'pass' };
    }
    case 'debt': return { type: 'raise' };
    case 'trade': {
      const t = s.trade;
      return { type: fairTrade(s, id, t.give, t.get, t.cash) ? 'accept' : 'reject' };
    }
    case 'end': return manage(s, me) ?? proposeTrade(s, me) ?? { type: 'end' };
    default: return null;
  }
}

