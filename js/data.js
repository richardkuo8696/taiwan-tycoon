// 棋盤、卡片、道具、棋子的靜態資料。這裡沒有任何邏輯，想改內容改這個檔就好。

export const GROUPS = {
  tzm: { name: '桃竹苗', color: '#8c6239', house: 500 },
  zhong: { name: '中彰投', color: '#4aa8d8', house: 500 },
  yun: { name: '雲嘉南', color: '#d9508a', house: 1000 },
  gao: { name: '高屏', color: '#ef8a2c', house: 1000 },
  dong: { name: '花東', color: '#d63b2f', house: 1500 },
  yi: { name: '宜基', color: '#e8bd1f', house: 1500 },
  bei: { name: '雙北', color: '#2f8f5b', house: 2000 },
};

const land = (name, town, group, price, rent) => ({ type: 'land', name, town, group, price, rent });
const station = (name) => ({ type: 'station', name, price: 2000 });
const utility = (name) => ({ type: 'utility', name, price: 1500 });

// 0 號在左上角，往下走西部、再往右、往上走東部，最後回到台北，和真的環島方向一致。
export const TILES = [
  { type: 'start', name: '臺北車站' },
  land('大溪老街', '桃園', 'tzm', 600, [40, 200, 600, 1800, 3200, 4500]),
  { type: 'fate', name: '命運' },
  land('城隍廟口', '新竹', 'tzm', 600, [50, 220, 650, 1900, 3300, 4700]),
  land('三義木雕街', '苗栗', 'tzm', 800, [60, 300, 900, 2700, 4000, 5500]),
  station('臺中車站'),
  land('逢甲夜市', '臺中', 'zhong', 1000, [80, 400, 1100, 3300, 4700, 6000]),
  land('鹿港小鎮', '彰化', 'zhong', 1000, [80, 400, 1100, 3300, 4700, 6000]),
  land('日月潭', '南投', 'zhong', 1200, [100, 500, 1400, 3900, 5400, 7000]),
  { type: 'jail', name: '國道塞車' },
  land('北港老街', '雲林', 'yun', 1400, [110, 550, 1600, 4600, 6400, 7800]),
  utility('電力公司'),
  land('阿里山', '嘉義', 'yun', 1400, [110, 550, 1600, 4600, 6400, 7800]),
  land('安平古堡', '臺南', 'yun', 1600, [130, 650, 1900, 5200, 7200, 8800]),
  station('左營車站'),
  land('駁二特區', '高雄', 'gao', 1800, [150, 750, 2100, 5700, 7700, 9500]),
  { type: 'chance', name: '機會' },
  land('旗津海岸', '高雄', 'gao', 1800, [150, 750, 2100, 5700, 7700, 9500]),
  { type: 'rest', name: '泡湯休息' },
  land('墾丁大街', '屏東', 'gao', 2000, [170, 850, 2300, 6200, 8200, 10000]),
  { type: 'fate', name: '命運' },
  land('鹿野高台', '臺東', 'dong', 2200, [190, 950, 2700, 7000, 8900, 10700]),
  land('池上稻田', '臺東', 'dong', 2200, [190, 950, 2700, 7000, 8900, 10700]),
  station('花蓮車站'),
  land('太魯閣', '花蓮', 'dong', 2400, [210, 1050, 3000, 7500, 9300, 11200]),
  { type: 'tax', name: '繳稅季', amount: 1500 },
  land('礁溪溫泉', '宜蘭', 'yi', 2600, [230, 1150, 3300, 8000, 9800, 11700]),
  { type: 'gojail', name: '導航出錯' },
  land('羅東夜市', '宜蘭', 'yi', 2600, [230, 1150, 3300, 8000, 9800, 11700]),
  { type: 'chance', name: '機會' },
  land('廟口夜市', '基隆', 'yi', 2800, [250, 1250, 3600, 8600, 10400, 12300]),
  station('板橋車站'),
  land('淡水老街', '新北', 'bei', 3000, [270, 1350, 4000, 9200, 11200, 13000]),
  utility('自來水廠'),
  land('大稻埕', '臺北', 'bei', 3200, [300, 1500, 4500, 10200, 12400, 14500]),
  land('信義商圈', '臺北', 'bei', 4000, [500, 2000, 6000, 14000, 17000, 20000]),
];

export const SIZE = TILES.length;
export const JAIL_POS = TILES.findIndex((t) => t.type === 'jail');
export const JAIL_FEE = 500;
export const STATION_RENT = [0, 250, 500, 1000, 2000];
export const UTILITY_MULT = [0, 40, 100];
export const LEVEL_NAMES = ['空地', '小吃攤', '老厝', '透天厝', '旅店', '地標'];

export const isOwnable = (i) => 'price' in TILES[i];
export const groupTiles = (g) => TILES.flatMap((t, i) => (t.group === g ? [i] : []));

// fx：cash 現金、each 向每位對手收(正)/付(負)、go 前進到、step 移動、jail、jailcard、station、repair、item
export const CARDS = {
  chance: [
    { text: '統一發票對中了！獎金入袋。', fx: { cash: 1000 } },
    { text: '珍奶喝到第十杯，店家請你一整年。', fx: { cash: 500 } },
    { text: '搭上往信義區的末班公車。', fx: { go: 35 } },
    { text: '臨時起意去日月潭騎車。', fx: { go: 8 } },
    { text: '想家了，直接回臺北車站。', fx: { go: 0 } },
    { text: '跳上最近的一班火車，前往下一個車站。', fx: { station: true } },
    { text: '忘記拿錢包，往回走三格。', fx: { step: -3 } },
    { text: '跟著導航鑽小路，結果卡在國道上。', fx: { jail: true } },
    { text: '收聽警廣，拿到避開塞車的密技。', fx: { jailcard: true } },
    { text: '機車違停被拖吊。', fx: { cash: -600 } },
    { text: '你的旅遊影片爆紅，每位對手都來抖內你 300。', fx: { each: 300 } },
    { text: '夜市套圈圈套中大獎！', fx: { item: 2 }, alt: { cash: 800 } },
    { text: '房子漏水要抓漏，每一級建築付 250。', fx: { repair: 250 } },
  ],
  fate: [
    { text: '過年收到長輩的大紅包。', fx: { cash: 2000 } },
    { text: '尾牙抽到頭獎。', fx: { cash: 1500 } },
    { text: '拜拜擲出三個聖筊，好運上門。', fx: { cash: 800 } },
    { text: '今天你生日，每位對手包 200 給你。', fx: { each: 200 } },
    { text: '輪到你請大家吃鹹酥雞，每人 200。', fx: { each: -200 } },
    { text: '颱風吹壞了招牌，每一級建築付 200。', fx: { repair: 200 } },
    { text: '手機掉進日月潭，買一支新的。', fx: { cash: -1200 } },
    { text: '牙齒痛，去看牙醫。', fx: { cash: -400 } },
    { text: '連假出遊，直接開進車陣。', fx: { jail: true } },
    { text: '朋友報你一條省道捷徑，下次不塞車。', fx: { jailcard: true } },
    { text: '順風！往前衝兩格。', fx: { step: 2 } },
    { text: '土地公送你一份神秘小禮。', fx: { item: 1 }, alt: { cash: 600 } },
    { text: '去墾丁看海，馬上出發。', fx: { go: 19 } },
  ],
};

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
};

export const COLORS = ['#e2493b', '#2b7de0', '#1f9d63', '#f0a51e', '#8a55d3', '#1fb0b5'];
export const MAX_PLAYERS = 6;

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
