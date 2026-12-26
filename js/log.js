// 把事件翻成一句人話，給旅途紀錄使用。回傳 null 表示不用記。

import { ITEMS } from './data.js';
import { money } from './dom.js';

/** board 是 boardOf(state) 拿到的地圖 */
export function describe(e, name, board) {
  const { words } = board;
  const tiles = (list) => list.map((i) => board.tiles[i].name).join('、');
  const at = e.tile !== undefined ? board.tiles[e.tile].name : '';
  switch (e.t) {
    case 'start': return words.depart;
    case 'round': return `第 ${e.round} 圈`;
    case 'dice': return `${name(e.id)} 走 ${e.dice.reduce((a, b) => a + b, 0)} 步${e.dice.length === 2 && e.dice[0] === e.dice[1] ? '，同點！' : ''}`;
    case 'pay': {
      const why = { rent: '過路費', tax: '稅金', jail: words.fee, card: '', seize: '徵收費' }[e.why] ?? '';
      return `${name(e.from)} 付${why} ${money(e.amount)} 給${e.to ? ` ${name(e.to)}` : '公庫'}`;
    }
    case 'gain': return e.why === 'salary' ? `${name(e.id)} 經過${board.tiles[0].name}，領 ${money(e.amount)}` : e.why === 'pot' ? `${name(e.id)} ${words.pot} ${money(e.amount)}` : null;
    case 'card': return `${name(e.id)}：${board.cards[e.deck][e.n].text}`;
    case 'buy': return `${name(e.id)} 買下${at}`;
    case 'build': return `${name(e.id)} 在${at}蓋了${board.levels[e.level]}`;
    case 'sell': return `${name(e.id)} 拆掉${at}一級建築，拿回 ${money(e.amount)}`;
    case 'mortgage': return `${name(e.id)} 抵押${at}，借到 ${money(e.amount)}`;
    case 'unmortgage': return `${name(e.id)} 贖回${at}`;
    case 'jail': return `${name(e.id)} ${words.jailed}`;
    case 'speeding': return `${name(e.id)} 連續三次同點，開太快了`;
    case 'freed': return `${name(e.id)} ${words.freed}`;
    case 'auction': return `${at}開始拍賣`;
    case 'bid': return `${name(e.id)} 喊價 ${money(e.amount)}`;
    case 'sold': return e.id ? `${name(e.id)} 以 ${money(e.amount)} 標到${at}` : `${at}沒有人要`;
    case 'offer': return `${name(e.from)} 向 ${name(e.to)} 提出交易`;
    case 'deal': return `成交！${name(e.from)} 拿到${tiles(e.get) || '現金'}，${name(e.to)} 拿到${tiles(e.give) || '現金'}`;
    case 'nodeal': return `${name(e.to)} 拒絕了交易`;
    case 'item': {
      const { target } = ITEMS[e.item];
      const on = target === 'player' ? `，對象是 ${name(e.target)}` : target === 'tile' ? `，地點在${board.tiles[e.target].name}` : '';
      return `${name(e.id)} 使用${ITEMS[e.item].name}${on}`;
    }
    case 'getitem': return `${name(e.id)} 拿到${ITEMS[e.item].name}`;
    case 'blocked': return `${name(e.id)} 被路障擋在${at}`;
    case 'free': return `${name(e.id)} 用免費卡抵掉 ${money(e.amount)}`;
    case 'bankrupt': return `${name(e.id)} 破產了`;
    default: return null;
  }
}
