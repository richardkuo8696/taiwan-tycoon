// 道具、棋子、玩法的靜態資料。棋盤和卡片在 maps.js。

export { MAPS, DEFAULT_MAP, boardOf } from './maps.js';

export const SIZE = 36;
export const JAIL_POS = 9;
export const JAIL_FEE = 500;
export const STATION_RENT = [0, 250, 500, 1000, 2000];
export const UTILITY_MULT = [0, 40, 100];

// target：none 直接用、tile 選一格、player 選一位玩家、number 選點數
export const ITEMS = {
  remote: { name: '遙控骰子', target: 'number', desc: '自己決定走 1 到 6 步。' },
  block: { name: '施工路障', target: 'tile', desc: '放在前後 8 格內，下一個經過的人會被擋下來。' },
  turtle: { name: '烏龜卡', target: 'player', desc: '讓一位對手接下來 2 回合每次只能走 1 步。' },
  share: { name: '均富卡', target: 'player', desc: '和一位玩家把現金加起來平分。' },
  wreck: { name: '怪手卡', target: 'tile', desc: '把對手任何一塊地的建築拆掉一級。' },
  seize: { name: '徵收卡', target: 'tile', desc: '用 1.5 倍地價，強制買下對手一塊沒有建築的地。' },
  taxi: { name: '計程車卡', target: 'tile', desc: '直接前往任何一格，並照規則結算。' },
  free: { name: '免費卡', target: 'auto', desc: '放著就好，下一次要付過路費時自動抵掉。' },
};
export const MAX_ITEMS = 5;

export const TOKENS = {
  boba: { name: '珍奶' },
  scooter: { name: '機車' },
  bear: { name: '黑熊' },
  lantern: { name: '天燈' },
  slipper: { name: '藍白拖' },
  pineapple: { name: '鳳梨' },
  bao: { name: '小籠包' },
  train: { name: '高鐵' },
  magpie: { name: '藍鵲' },
  cat: { name: '石虎' },
};

export const COLORS = ['#e2493b', '#2b7de0', '#1f9d63', '#f0a51e', '#8a55d3', '#1fb0b5', '#ee6aa7', '#96c22b', '#8b5a3a', '#3d4a6b'];
export const MAX_PLAYERS = 10;

export const MODES = {
  classic: {
    name: '經典',
    desc: '收集同一區的三塊地才能蓋房子，玩到剩最後一人。',
    settings: { startCash: 15000, win: { type: 'last' }, items: false, freeBuild: false, auction: true, teams: false, timer: 60 },
  },
  quick: {
    name: '快打',
    desc: '踩到自己的地就能加蓋，12 圈後比誰最有錢。',
    settings: { startCash: 12000, win: { type: 'rounds', value: 12 }, items: false, freeBuild: true, auction: false, teams: false, timer: 30 },
  },
  chaos: {
    name: '道具大亂鬥',
    desc: '路障、怪手、均富卡全開，總資產先到 25,000 就贏。',
    settings: { startCash: 12000, win: { type: 'wealth', value: 25000 }, items: true, freeBuild: true, auction: false, teams: false, timer: 60 },
  },
  team: {
    name: '組隊對抗',
    desc: '兩隊互不收過路費，15 圈後比哪一隊的平均資產高。',
    settings: { startCash: 12000, win: { type: 'rounds', value: 15 }, items: true, freeBuild: true, auction: false, teams: true, timer: 60 },
  },
};
export const SALARY = 2000;
export const INFLATION_ROUND = 20;
