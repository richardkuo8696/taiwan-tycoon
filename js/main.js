// 進入點：把連線（Session）、語音（Voice）、棋盤（BoardScene）和介面接在一起。

import { MAPS, DEFAULT_MAP, boardOf, ITEMS, MODES, TOKENS, MAX_PLAYERS, STATION_RENT, UTILITY_MULT, JAIL_FEE } from './data.js';
import {
  actor, phase, playerOf, worth, tilesOf, rentOf, houseCost, mortgageValue, unmortgageCost, canBuild, canSell, canMortgage,
  canUnmortgage, canTradeTile, isOwnable, itemTargets, ranking, inflation, BID_STEP,
} from './engine.js';
import { Session, lastSession, cleanCode, invitedCode } from './session.js';
import { Voice } from './voice.js';
import { BoardScene, tokenPictures } from './scene.js';
import { eventMs } from './timing.js';
import { describe } from './log.js';
import { h, fill, icon, money } from './dom.js';
import { sfx, isMuted, setMuted, setTalking } from './audio.js';

const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const QUICK = ['哈哈哈', '快點啦～', '不要踩我的地！', '謝謝老闆', '拜託賣我', '太扯了吧'];

let scene;
let pics = {};
let session = null;
let voice = null;
let shown = null; // 目前畫面上的遊戲狀態（動畫播完才會追上最新狀態）
let queue = [];
let playing = false;
let targeting = null; // 正在棋盤上選道具目標
let unread = 0;
let deadline = 0;
let busy = false;
// 首頁每次展示不同的地圖
const homeMap = Object.keys(MAPS)[Math.floor(Math.random() * 4)];

/* ---------- 共用 ---------- */

/** 這一局（或大廳選到）的地圖 */
const board = () => boardOf(shown ?? session?.game ?? session?.view);
const tileOf = (i) => board().tiles[i];
const groupColor = (t) => board().groups[t.group]?.color ?? 'var(--ink)';
const kindName = (t) => board().groups[t.group]?.name ?? (t.type === 'station' ? board().stationName : '公用事業');

const button = (label, onclick, cls = '', extra = {}) => h('button', { type: 'button', class: `btn ${cls}`, onclick, ...extra }, label);
const nameOf = (id) => playerOf(shown ?? session.game, id)?.name ?? '';
const memberOf = (cid) => session?.view?.members.find((m) => m.cid === cid);
const seatOf = (id) => session?.view?.seats.find((s) => s.id === id);
const isMine = (id) => seatOf(id)?.owner === session?.cid;
const isHost = () => session?.view?.host === session?.cid;
const screen = (name) => { document.body.dataset.screen = name; layout(); };
const pic = (token, cls = 'token') => h('img', { class: cls, src: pics[token] ?? '', alt: TOKENS[token]?.name ?? '' });

function toast(text, bad = false) {
  const el = h('div', { class: `toast ${bad ? 'bad' : ''}` }, text);
  $('toasts').append(el);
  setTimeout(() => el.remove(), 4200);
}

function dialog(content, { wide = false, onclose } = {}) {
  const d = $('dialog');
  d.className = wide ? 'wide' : '';
  d.onclose = () => { d.replaceChildren(); d.dataset.kind = ''; onclose?.(); };
  fill(d, h('button', { type: 'button', class: 'x', 'aria-label': '關閉', onclick: () => d.close() }, icon('close')), content);
  if (!d.open) d.showModal();
  return d;
}
const closeDialog = () => { if ($('dialog').open) $('dialog').close(); };
$('dialog').addEventListener('click', (e) => { if (e.target === $('dialog')) closeDialog(); });

// 三種排法，條件和 style.css 的同名段落一致：寬螢幕、平板直向、手機
const TABLET = matchMedia('(min-width: 700px) and (orientation: portrait)');
const PHONE = matchMedia('(max-width: 699px), (max-height: 499px), (max-width: 899px) and (orientation: landscape)');

/** 告訴棋盤哪些地方被面板蓋住，棋盤會擺在剩下的空間正中間 */
function layout() {
  if (!scene) return;
  const [w, h] = [innerWidth, innerHeight];
  const at = document.body.dataset.screen;
  if (at !== 'game') {
    const box = $(at)?.firstElementChild?.getBoundingClientRect();
    const tall = TABLET.matches || PHONE.matches;
    if (!box || PHONE.matches) scene.setInsets({ left: 0, right: 0, top: 0, bottom: h * 0.5 });
    else if (tall) scene.setInsets({ left: 0, right: 0, top: 30, bottom: Math.min(h * 0.72, h - box.top - $(at).scrollTop) });
    else scene.setInsets({ left: Math.min(w * 0.62, box.right), right: 0, top: 20, bottom: 0 });
  } else if (TABLET.matches) scene.setInsets({ left: 0, right: 0, top: shown?.players.length > 4 ? 205 : 150, bottom: 285 });
  else if (!PHONE.matches) {
    const side = (name) => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name));
    scene.setInsets({ left: side('--left'), right: side('--right'), top: 10, bottom: 130 });
  } else if (w > h) scene.setInsets({ left: 170, right: 300, top: 0, bottom: 0 });
  else scene.setInsets({ left: 0, right: 0, top: 120, bottom: 215 });
}
addEventListener('resize', layout);

/* ---------- 首頁 ---------- */

function savedName() { try { return localStorage.getItem('tycoon.name') ?? ''; } catch { return ''; } }

function renderHome() {
  screen('home');
  scene?.sync(null, homeMap);
  requestAnimationFrame(layout);
  const invited = invitedCode(location.hash);
  const last = lastSession();
  const name = h('input', { type: 'text', id: 'name', maxlength: 10, value: savedName(), placeholder: '例如：阿明', 'data-key': 'name' });
  const code = h('input', { type: 'text', id: 'code', inputmode: 'numeric', maxlength: 4, value: invited, placeholder: '4 位數房號', class: 'code', 'aria-label': '4 位數房號', autocomplete: 'off' });
  code.addEventListener('input', () => { code.value = cleanCode(code.value); if (code.value.length === 4) join(); });
  const go = (kind, opt = {}) => {
    const n = name.value.trim() || '旅客';
    try { localStorage.setItem('tycoon.name', name.value.trim()); } catch { /* 不存也沒關係 */ }
    begin(kind, { name: n, ...opt });
  };
  const join = () => {
    if (code.value.length !== 4) { toast('房號是 4 位數字', true); code.focus(); return; }
    go('guest', { code: code.value });
  };
  fill($('home'),
    h('div', { class: 'hero' },
      h('div', { class: 'title' }, h('h1', {}, '環島大亨'),
        h('p', { class: 'lead' }, '買地、蓋樓、收過路費，從台灣一路玩到外太空。開個房間把網址傳給朋友，就能邊玩邊講話。')),
      h('form', { class: 'ticket stack', onsubmit: (e) => { e.preventDefault(); if (invited) join(); else go('host'); } },
        h('label', { for: 'name' }, '你的名字'), name,
        invited
          ? [h('button', { class: 'btn red big', type: 'submit' }, `加入房間 ${invited}`), h('div', { hidden: true }, code)]
          : [h('button', { class: 'btn red big', type: 'submit' }, '開房間，找朋友玩'),
            h('div', { class: 'row' }, code, button('加入', join, 'grow'))],
        button('單機玩：同機輪流或打電腦', () => go('local'), 'ghost'),
        last && !invited && button(last.kind === 'local' ? '繼續上次的單機遊戲' : `回到房間 ${last.code}`, () => resume(last), 'ghost')),
      button('怎麼玩', showRules, 'link')));
}

async function begin(kind, opt) {
  if (busy) return;
  busy = true;
  document.body.classList.add('busy');
  const s = new Session();
  session = s;
  shown = null;
  queue = [];
  bind(s);
  try {
    await s.open(kind, opt);
    if (s.online) history.replaceState(null, '', `#${s.code}`);
  } catch (e) {
    voice?.close();
    voice = null;
    session = null;
    toast(e.message, true);
    if (document.body.dataset.screen !== 'home') renderHome();
    return false;
  } finally {
    busy = false;
    document.body.classList.remove('busy');
  }
  return true;
}

/** 重新整理後回到原本的房間 */
async function resume(last) {
  const opt = { code: last.code, name: last.name, secret: last.secret };
  if (last.kind !== 'host') return begin(last.kind, opt);
  // 剛關掉的房號要幾秒才會釋出；一直被佔用代表有人接手了，就用來賓身分回去
  for (let k = 0; k < 4; k++) {
    if (await begin('host', opt)) return true;
    if (k < 3) await wait(1500);
  }
  return begin('guest', opt);
}

function bind(s) {
  const only = (fn) => (d) => { if (session === s) fn(d); };
  voice = null;
  setTalking(false);
  s.on('peer', only(() => {
    if (!voice) {
      voice = new Voice(s);
      voice.addEventListener('change', () => { setTalking(!!voice?.micOn); renderPlayers(); renderBar(); if (document.body.dataset.screen === 'lobby') renderLobby(); });
    }
    renderBar();
  }));
  s.on('welcome', only(() => {
    clock();
    fill($('log'));
    s.chat.forEach(addChat);
    queue = [];
    shown = s.game;
    if (s.game) enterGame(); else renderLobby();
  }));
  s.on('room', only(() => {
    clock();
    if (s.game) { renderPlayers(); if (!playing) renderAction(); } else renderLobby();
  }));
  s.on('game', only((d) => {
    clock();
    queue.push(d);
    if (document.body.dataset.screen !== 'game') enterGame();
    pump();
  }));
  s.on('chat', only((e) => { addChat(e); if (e.cid !== s.cid) notifyChat(e); }));
  s.on('lobby', only(() => { queue = []; shown = null; closeDialog(); renderLobby(); }));
  s.on('error', only((t) => { toast(t, true); renderAction(); }));
  s.on('status', only(renderLost));
  s.on('kicked', only(() => { exit(); toast('房主請你離開了房間', true); }));
}

function exit() {
  const s = session;
  session = null;
  shown = null;
  queue = [];
  stopTargeting();
  voice?.close();
  voice = null;
  s?.leave();
  closeDialog();
  $('lost').hidden = true;
  history.replaceState(null, '', location.pathname + location.search);
  renderHome();
}

function clock() {
  const v = session.view;
  deadline = v.timed ? Date.now() + v.timeLeft : 0;
}

/* ---------- 大廳 ---------- */

function inviteLink() { return `${location.origin}${location.pathname}#${session.code}`; }

async function invite() {
  const url = inviteLink();
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ title: '環島大亨', text: `來玩環島大亨，房號 ${session.code}`, url }); } catch { /* 使用者取消 */ }
    return;
  }
  try {
    await navigator.clipboard.writeText(url);
    toast('邀請網址已複製，貼給朋友就能加入');
  } catch {
    dialog(h('div', { class: 'stack' }, h('h2', {}, '邀請網址'), h('input', { type: 'text', readonly: true, value: url, onfocus: (e) => e.target.select() })));
  }
}

function pickToken(seat) {
  dialog(h('div', { class: 'stack' }, h('h2', {}, '選棋子'),
    h('div', { class: 'tokens' }, Object.entries(TOKENS).map(([key, t]) => {
      const user = session.view.seats.find((s) => s.token === key && s.id !== seat.id);
      return h('button', { type: 'button', class: `pick ${seat.token === key ? 'on' : ''}`, disabled: !!user && !user.bot, onclick: () => { session.send({ t: 'seat', id: seat.id, token: key }); closeDialog(); } },
        pic(key), t.name);
    }))));
}

function renderLobby() {
  if (!session?.view) return;
  if (document.body.dataset.screen !== 'lobby') { screen('lobby'); renderBar(); }
  const v = session.view;
  if (!scene.idle || scene.map.id !== boardOf(v).id) scene.sync(null, boardOf(v).id);
  const host = isHost();
  const full = v.seats.length >= MAX_PLAYERS;
  const set = v.settings;
  const change = (patch) => session.send({ t: 'mode', mode: v.mode, settings: { ...set, ...patch } });
  const watchers = v.members.filter((m) => !v.seats.some((s) => s.owner === m.cid));

  const seatRow = (s) => {
    const m = memberOf(s.owner);
    const canEdit = s.owner === session.cid || (host && s.bot);
    return h('li', { class: 'seat', style: { '--c': s.color }, 'data-cid': s.owner ?? '' },
      h('button', { type: 'button', class: 'pickbtn', disabled: !canEdit, 'aria-label': `${s.name} 的棋子：${TOKENS[s.token].name}`, onclick: () => pickToken(s) }, pic(s.token)),
      canEdit
        ? h('input', { type: 'text', value: s.name, maxlength: 10, 'data-key': `n${s.id}`, 'aria-label': '玩家名字', onchange: (e) => session.send({ t: 'seat', id: s.id, name: e.target.value }) })
        : h('span', { class: 'who' }, s.name),
      h('span', { class: 'tag' }, s.bot ? '電腦' : s.owner === v.host ? (session.online ? '房主' : '') : m?.online ? (m.mic ? '開麥中' : '') : '離線'),
      set.teams && h('button', { type: 'button', class: `team t${s.team}`, disabled: !canEdit && !host, onclick: () => session.send({ t: 'seat', id: s.id, team: 1 - s.team }) }, s.team ? '藍隊' : '紅隊'),
      (host || s.owner === session.cid) && h('button', { type: 'button', class: 'x', 'aria-label': `移除 ${s.name}`, onclick: () => (s.owner && s.owner !== session.cid && v.seats.filter((o) => o.owner === s.owner).length === 1
        ? session.send({ t: 'kick', cid: s.owner }) : session.send({ t: 'unseat', id: s.id })) }, icon('close')));
  };

  const select = (label, value, options, on) => h('label', { class: 'field' }, label,
    h('select', { disabled: !host, 'data-key': label, onchange: (e) => on(e.target.value) }, options.map(([val, text]) => h('option', { value: String(val), selected: String(val) === String(value) }, text))));
  const toggle = (label, key) => h('label', { class: 'check' }, h('input', { type: 'checkbox', disabled: !host, checked: set[key], 'data-key': key, onchange: (e) => change({ [key]: e.target.checked }) }), label);
  const winKey = set.win.type === 'last' ? 'last' : `${set.win.type}:${set.win.value}`;
  const wins = [['last', '剩最後一人'], ['rounds:8', '8 圈後最有錢'], ['rounds:12', '12 圈後最有錢'], ['rounds:15', '15 圈後最有錢'], ['rounds:20', '20 圈後最有錢'],
    ['wealth:20000', '總資產先到 $20,000'], ['wealth:25000', '總資產先到 $25,000'], ['wealth:40000', '總資產先到 $40,000']];

  fill($('lobby'),
    h('div', { class: 'panel stack' },
      h('header', { class: 'row' },
        h('button', { type: 'button', class: 'iconbtn', 'aria-label': '離開', onclick: exit }, icon('back')),
        h('h2', {}, session.online ? '候車室' : '單機遊戲')),
      session.online && h('div', { class: 'ticket invite' },
        h('div', {}, h('small', {}, '房號'), h('strong', { class: 'roomcode' }, v.code)),
        button([icon('link'), '邀請朋友'], invite, 'red')),
      h('section', { class: 'stack crew' },
        h('ul', { class: 'seats' }, v.seats.map(seatRow)),
        h('div', { class: 'row wrap' },
          host && button([icon('plus'), '電腦'], () => session.send({ t: 'addbot' }), 'small', { disabled: full }),
          button([icon('plus'), '同機玩家'], () => session.send({ t: 'addlocal', name: `玩家${v.seats.length + 1}` }), 'small', { disabled: full }),
          !v.seats.some((s) => s.owner === session.cid) && button('我要入座', () => session.send({ t: 'sit' }), 'small red', { disabled: full })),
        watchers.length > 0 && h('p', { class: 'hint' }, `觀戰：${watchers.map((m) => m.name).join('、')}`)),
      h('section', { class: 'stack where' }, h('h3', {}, '地圖'), h('div', { class: 'maps' }, Object.values(MAPS).map((m) => h('button', {
        type: 'button', class: `map ${set.map === m.id || (!set.map && m.id === DEFAULT_MAP) ? 'on' : ''}`, disabled: !host, 'aria-pressed': String(set.map === m.id), title: m.desc,
        onclick: () => change({ map: m.id }),
      }, h('img', { src: `img/maps/${m.id}.jpg`, alt: '', width: 480, height: 270 }), h('strong', {}, m.name), h('span', {}, m.desc))))),
      h('section', { class: 'stack how' }, h('h3', {}, '玩法'), h('div', { class: 'modes' }, Object.entries(MODES).map(([key, m]) => h('button', {
        type: 'button', class: `mode ${v.mode === key ? 'on' : ''}`, disabled: !host, 'aria-pressed': String(v.mode === key),
        onclick: () => session.send({ t: 'mode', mode: key }),
      }, h('strong', {}, m.name), h('span', {}, m.desc))))),
      h('details', { class: 'rules', open: $('lobby').querySelector('details')?.open }, h('summary', {}, '細部規則'),
        h('div', { class: 'grid2' },
          select('怎樣算贏', winKey, wins.some(([k]) => k === winKey) ? wins : [...wins, [winKey, '自訂']], (val) => { const [type, n] = val.split(':'); change({ win: { type, value: Number(n) } }); }),
          select('起始資金', set.startCash, [8000, 12000, 15000, 20000, 30000].map((n) => [n, money(n)]), (val) => change({ startCash: Number(val) })),
          select('思考時間', set.timer, [[0, '不限時'], [30, '30 秒'], [60, '60 秒'], [90, '90 秒']], (val) => change({ timer: Number(val) }))),
        h('div', { class: 'checks' }, toggle('道具卡', 'items'), toggle('踩到自己的地就能加蓋', 'freeBuild'), toggle('不買就拍賣', 'auction'), toggle('分兩隊', 'teams'))),
      host
        ? h('div', { class: 'startrow' }, button('出發！', () => session.send({ t: 'start' }), 'red big', { disabled: v.seats.length < 2 }), v.seats.length < 2 && h('p', { class: 'hint' }, '至少要兩位玩家，加一位電腦也可以。'))
        : h('p', { class: 'hint center startrow' }, '等房主按下出發…')));
  layout();
}

/* ---------- 遊戲畫面 ---------- */

function enterGame() {
  screen('game');
  stopTargeting();
  closeDialog();
  const first = shown ?? queue[0]?.state;
  scene.sync(first);
  shown = first;
  layout();
  scene.setFollow(PHONE.matches && innerWidth < innerHeight);
  scene.setActive(actor(shown), shown);
  if (queue[0]?.events.some((e) => e.t === 'start')) scene.intro();
  renderBar();
  renderPlayers();
  renderAction();
  if (shown.over) showResult();
}

const SFX = { dice: 'dice', pay: 'pay', gain: 'coin', buy: 'buy', build: 'build', jail: 'jail', card: 'card', bankrupt: 'bust', over: 'win', deal: 'coin', sold: 'buy', item: 'card', blocked: 'jail' };

/** 依序播放收到的事件，播完才更新成最新狀態 */
async function pump() {
  if (playing) return;
  playing = true;
  const mine = session;
  if (targeting) stopTargeting(); // 局面變了，選到一半的道具要重選
  while (queue.length && session === mine) {
    const { state, events } = queue.shift();
    const rush = document.hidden || queue.length > 2;
    renderAction();
    const cash = Object.fromEntries((shown ?? state).players.map((p) => [p.id, p.cash]));
    for (const e of events) {
      if (session !== mine || !session.game) break;
      const line = describe(e, (id) => playerOf(state, id)?.name ?? '', boardOf(state));
      if (line) addLog(line, e);
      if (e.t === 'turn') scene.setActive(e.id, state);
      if (rush) continue;
      sfx(SFX[e.t]);
      bumpCash(e, cash, state);
      if (e.t === 'card') await showCard(e, state);
      else {
        const anim = scene.play(e, state);
        if (e.t === 'dice') wait(eventMs(e) - 300).then(() => { if (session === mine) announce(line); });
        else if (['jail', 'bankrupt', 'item', 'free', 'blocked', 'speeding', 'deal', 'sold', 'nodeal'].includes(e.t)) announce(line);
        await Promise.all([anim, wait(e.t === 'turn' || e.t === 'round' || e.t === 'over' ? 0 : Math.min(eventMs(e), 1300))]);
      }
    }
    if (session !== mine || !session.game) break;
    const before = shown && actor(shown);
    shown = state;
    scene.sync(state);
    scene.setActive(actor(state), state);
    renderPlayers();
    const now = actor(state);
    if (now && now !== before && isMine(now) && !seatOf(now).auto) sfx('turn');
    if (state.over) showResult();
  }
  playing = false;
  if (session !== mine) { if (queue.length) pump(); return; }
  if (session?.game) renderAction();
}

function bumpCash(e, cash, state) {
  const moves = [];
  const add = (id, n) => { if (id && n) moves.push([id, n]); };
  if (e.t === 'pay') { add(e.from, -e.amount); add(e.to, e.amount); }
  if (e.t === 'gain' || e.t === 'sell' || e.t === 'mortgage') add(e.id, e.amount);
  if (e.t === 'buy' || e.t === 'build' || e.t === 'unmortgage' || (e.t === 'sold' && e.id)) add(e.id, -e.amount);
  if (e.t === 'deal') { add(e.from, -e.cash); add(e.to, e.cash); }
  if (e.t === 'item' && e.item === 'share') { [e.id, e.target].forEach((id) => { add(id, playerOf(state, id).cash - cash[id]); }); }
  for (const [id, n] of moves) {
    cash[id] += n;
    const row = $('players').querySelector(`[data-id="${id}"]`);
    if (!row) continue;
    row.querySelector('.cash').textContent = money(cash[id]);
    row.append(h('span', { class: `delta ${n > 0 ? 'up' : 'down'}`, onanimationend: (ev) => ev.target.remove() }, `${n > 0 ? '+' : ''}${n.toLocaleString('en-US')}`));
  }
}

let announceTimer;
function announce(text) {
  if (!text) return;
  fill($('card'), h('div', { class: 'announce' }, text));
  clearTimeout(announceTimer);
  announceTimer = setTimeout(() => fill($('card')), 1500);
}

async function showCard(e, state) {
  clearTimeout(announceTimer);
  const p = playerOf(state, e.id);
  fill($('card'), h('div', { class: `drawn ${e.deck}` },
    h('small', {}, e.deck === 'chance' ? '機會' : '命運'),
    h('p', {}, boardOf(state).cards[e.deck][e.n].text),
    h('span', { class: 'by' }, pic(p.token), p.name)));
  await wait(eventMs(e) - 100);
  fill($('card'));
}

function renderPlayers() {
  if (!shown || !session?.view) return;
  const el = $('players');
  const v = session.view;
  const turn = shown.over ? null : shown.players[shown.turn].id;
  const watchers = v.members.filter((m) => m.online && !v.seats.some((s) => s.owner === m.cid));
  const { win } = shown.settings;
  const rate = inflation(shown);
  const { scrollLeft: left, scrollTop: top } = el;
  fill(el,
    h('div', { class: 'status' },
      h('strong', {}, win.type === 'rounds' ? `第 ${shown.round}／${win.value} 圈` : `第 ${shown.round} 圈`),
      h('span', {}, `公庫 ${money(shown.pot)}`),
      win.type === 'wealth' && h('span', {}, `目標 ${money(win.value)}`),
      rate > 1 && h('span', { class: 'hot' }, `過路費 ×${rate.toFixed(1)}`)),
    shown.players.map((p) => {
      const seat = seatOf(p.id);
      const m = memberOf(seat?.owner);
      const notes = [p.out && '破產', p.jail > 0 && board().words.stuck, p.slow > 0 && '烏龜', !seat?.bot && seat?.auto && '託管', !seat?.bot && m && !m.online && '離線', seat?.bot && '電腦'].filter(Boolean);
      return h('button', {
        type: 'button', class: `player ${p.id === turn ? 'turn' : ''} ${p.out ? 'out' : ''}`, style: { '--c': p.color }, 'data-id': p.id, 'data-cid': seat?.owner ?? '',
        onclick: () => showPlayer(p.id),
      },
      pic(p.token),
      h('span', { class: 'info' },
        h('span', { class: 'who' }, shown.settings.teams && h('i', { class: `dot t${p.team}` }), p.name, session.online && m?.mic && icon('mic')),
        h('span', { class: 'cash' }, money(p.cash)),
        notes.length > 0 && h('span', { class: 'notes' }, notes.join('・'))));
    }),
    watchers.length > 0 && h('p', { class: 'hint watch' }, `觀戰：${watchers.map((m) => m.name).join('、')}`));
  // 手機上玩家列可以滑動，換人時捲到輪到的那位
  el.scrollLeft = left;
  el.scrollTop = top;
  const now = el.querySelector('.turn');
  if (now && el.dataset.turn !== turn && el.scrollWidth > el.clientWidth) el.scrollLeft = now.offsetLeft - (el.clientWidth - now.offsetWidth) / 2;
  if (now && el.dataset.turn !== turn && el.scrollHeight > el.clientHeight) el.scrollTop = now.offsetTop - (el.clientHeight - now.offsetHeight) / 2;
  el.dataset.turn = turn ?? '';
}

/* ---------- 行動面板 ---------- */

const send = (id, action) => session.send({ t: 'act', seat: id, action });

function tileLine(i) {
  const t = tileOf(i);
  return h('span', { class: 'tileline', style: { '--g': groupColor(t) } }, t.name);
}

function renderAction() {
  const el = $('action');
  if (!session?.game || !shown) return;
  if (playing) { el.classList.add('wait'); el.querySelectorAll('button').forEach((b) => { b.disabled = true; }); return; }
  el.classList.remove('wait');
  const s = shown;
  const ph = phase(s);
  if (ph === 'over') {
    fill(el, h('div', { class: 'panel' }, h('p', {}, '這一局結束了'), h('div', { class: 'row' }, button('看結果', showResult, 'red'))));
    return;
  }
  const id = actor(s);
  const me = playerOf(s, id);
  const seat = seatOf(id);
  const head = (text) => h('div', { class: 'head', style: { '--c': me.color } }, pic(me.token), h('strong', {}, me.name), h('span', {}, text));
  const timer = h('i', { class: 'timer', id: 'timer' });

  if (!isMine(id) || seat.auto) {
    const doing = { roll: '準備擲骰子', buy: '考慮要不要買地', upgrade: '考慮要不要加蓋', end: '整理資產', auction: '考慮出價', debt: '正在籌錢', trade: '考慮交易' }[ph];
    const mineAuto = isMine(id) || session.view.seats.some((x) => x.owner === session.cid && x.auto);
    fill(el, h('div', { class: 'panel' }, timer, head(`${doing}…`),
      mineAuto && h('div', { class: 'row' }, h('span', { class: 'hint' }, '電腦正在幫你玩'),
        button('我回來了', () => session.view.seats.filter((x) => x.owner === session.cid && x.auto).forEach((x) => session.send({ t: 'auto', seat: x.id, on: false })), 'red'))));
    return;
  }

  const more = (ph === 'roll' || ph === 'end' || ph === 'buy' || ph === 'upgrade') && [
    button('地產', () => showEstate(id), 'ghost'),
    (ph === 'roll' || ph === 'end') && button('交易', () => showTrade(id), 'ghost', { disabled: s.trades >= 3 }),
  ];
  const go = (label, action, cls = 'red', extra) => button(label, () => send(id, action), cls, extra);
  let body;

  if (targeting) {
    const it = ITEMS[targeting.item];
    body = [head(it.target === 'tile' ? '在棋盤上點一格' : it.name),
      h('p', { class: 'hint' }, it.desc),
      h('div', { class: 'row wrap' },
        it.target !== 'tile' && targeting.targets.map((t) => button(it.target === 'player' ? nameOf(t) : `${t} 步`, () => useItem(t), 'red')),
        button('取消', () => { stopTargeting(); renderAction(); }, 'ghost'))];
  } else if (ph === 'roll') {
    const items = me.items.length > 0 && h('div', { class: 'items' }, me.items.map((key) => h('button', {
      type: 'button', class: 'item', title: ITEMS[key].desc, onclick: () => showItem(id, key),
    }, ITEMS[key].name)));
    body = me.jail
      ? [head(`${board().words.jailed}，還有 ${me.jail} 次機會`), h('div', { class: 'row wrap' },
        go('擲同點脫困', { type: 'roll' }), go(`付 ${money(JAIL_FEE)} 上路`, { type: 'bail' }, '', { disabled: me.cash < JAIL_FEE }),
        me.jailCards > 0 && go(`用${board().words.pass}`, { type: 'jailcard' }, ''), more)]
      : [head(s.doubles ? '同點，再擲一次' : '輪到你了'), items, h('div', { class: 'row wrap' }, go(me.slow ? '慢慢走 1 步' : '擲骰子', { type: 'roll' }, 'red big'), more)];
  } else if (ph === 'buy') {
    const t = tileOf(me.pos);
    const short = me.cash < t.price;
    body = [head(['來到', tileLine(me.pos)]),
      h('p', { class: 'hint' }, short ? `還差 ${money(t.price - me.cash)}，可以先到「地產」抵押籌錢。` : `${kindName(t)}・過路費 ${t.rent ? money(t.rent[0]) : t.type === 'station' ? `${money(STATION_RENT[1])} 起` : `骰子點數 × ${UTILITY_MULT[1]} 起`}`),
      h('div', { class: 'row wrap' }, go(`買下 ${money(t.price)}`, { type: 'buy' }, 'red big', { disabled: short }),
        go(s.settings.auction ? '不買，拿去拍賣' : '不買', { type: 'skip' }, ''), button('看細節', () => showTile(me.pos), 'ghost'), more)];
  } else if (ph === 'upgrade') {
    const own = s.tiles[me.pos];
    body = [head(['回到自己的', tileLine(me.pos)]),
      h('p', { class: 'hint' }, `過路費 ${money(rentOf(s, me.pos))} → ${money(Math.round(tileOf(me.pos).rent[own.level + 1] * inflation(s) / 10) * 10)}`),
      h('div', { class: 'row wrap' }, go(`加蓋成${board().levels[own.level + 1]} ${money(houseCost(s, me.pos))}`, { type: 'upgrade' }, 'red big'), go('先不要', { type: 'skip' }, ''), more)];
  } else if (ph === 'auction') {
    const a = s.auction;
    const bids = [BID_STEP, 500, 1000].filter((n) => me.cash >= a.bid + n);
    body = [head(['拍賣', tileLine(a.tile)]),
      h('p', { class: 'hint' }, a.by ? `目前最高 ${money(a.bid)}（${nameOf(a.by)}），原價 ${money(tileOf(a.tile).price)}` : `還沒有人出價，原價 ${money(tileOf(a.tile).price)}`),
      h('div', { class: 'row wrap' }, bids.map((n, k) => go(`出 ${money(a.bid + n)}`, { type: 'bid', amount: a.bid + n }, k ? '' : 'red')), go('放棄', { type: 'pass' }, 'ghost'), button('看細節', () => showTile(a.tile), 'ghost'))];
  } else if (ph === 'debt') {
    const d = s.debts[0];
    body = [head(`要付 ${money(d.amount)} 給${d.to ? ` ${nameOf(d.to)}` : '公庫'}`),
      h('p', { class: 'hint' }, `現金還差 ${money(d.amount - me.cash)}。抵押土地或拆掉建築都可以換現金。`),
      h('div', { class: 'row wrap' }, go('自動籌錢', { type: 'raise' }), button('自己選', () => showEstate(id), ''))];
  } else if (ph === 'trade') {
    const t = s.trade;
    const side = (list, cash) => [...list.map((i) => tileLine(i)), cash > 0 && h('b', {}, money(cash))].filter(Boolean);
    const got = side(t.give, t.cash);
    const lost = side(t.get, -t.cash);
    body = [head(`${nameOf(t.from)} 想和你交易`),
      h('div', { class: 'deal' }, h('div', {}, h('small', {}, '你得到'), got.length ? got : '沒有'), h('div', {}, h('small', {}, '你交出'), lost.length ? lost : '沒有')),
      h('div', { class: 'row' }, go('成交', { type: 'accept' }), go('拒絕', { type: 'reject' }, ''))];
  } else {
    body = [head('還要做什麼嗎？'), h('div', { class: 'row wrap' }, go('結束回合', { type: 'end' }, 'red big'), more)];
  }
  fill(el, h('div', { class: 'panel mine' }, timer, body));
  refreshDialog(id);
}

setInterval(() => {
  const t = $('timer');
  if (!t || !session?.view) return;
  const left = deadline - Date.now();
  const total = (session.view.settings.timer || 1) * 1000;
  t.style.width = deadline ? `${Math.max(0, Math.min(100, (left / total) * 100))}%` : '0';
  t.classList.toggle('hurry', left < 10000);
}, 250);

/* ---------- 道具 ---------- */

function showItem(id, key) {
  const it = ITEMS[key];
  const targets = itemTargets(shown, id, key);
  const why = it.target === 'auto' ? '這張不用手動使用。' : shown.usedItem ? '這回合已經用過道具了。' : !targets.length ? '現在沒有可以用的對象。' : '';
  dialog(h('div', { class: 'stack' }, h('h2', {}, it.name), h('p', {}, it.desc), why && h('p', { class: 'hint' }, why),
    h('div', { class: 'row end' }, button('使用', () => {
      closeDialog();
      targeting = { id, item: key, targets };
      if (it.target === 'tile') scene.mark(targets);
      renderAction();
    }, 'red', { disabled: !!why }))));
}

function useItem(target) {
  const t = targeting;
  stopTargeting();
  send(t.id, { type: 'item', item: t.item, target });
}

function stopTargeting() {
  targeting = null;
  scene?.mark([]);
}

/* ---------- 視窗：格子、地產、玩家、交易、結果 ---------- */

let dialogKind = null;
function live(kind, render, opt) {
  dialogKind = { kind, render };
  dialog(render(), { ...opt, onclose: () => { dialogKind = null; } });
}
/** 狀態改變時更新開著的視窗；不能再操作時就關掉 */
function refreshDialog(id) {
  if (!dialogKind || !$('dialog').open) return;
  if (dialogKind.kind === 'estate' && actor(shown) !== id) { closeDialog(); return; }
  const { kind, render } = dialogKind;
  if (kind === 'trade') return;
  live(kind, render);
}

function manageButtons(id, i) {
  const s = shown;
  if (playing || actor(s) !== id || !isMine(id) || s.tiles[i]?.owner !== id || !['roll', 'buy', 'upgrade', 'end', 'debt'].includes(phase(s))) return [];
  const act = (label, type, cls = '') => button(label, () => send(id, { type, tile: i }), `small ${cls}`);
  const debt = phase(s) === 'debt';
  return [
    !s.settings.freeBuild && !debt && canBuild(s, id, i) && act(`蓋${board().levels[s.tiles[i].level + 1]} ${money(houseCost(shown, i))}`, 'build', 'red'),
    canSell(s, id, i) && act(`拆一級 +${money(houseCost(shown, i) / 2)}`, 'sell'),
    canMortgage(s, id, i) && act(`抵押 +${money(mortgageValue(shown, i))}`, 'mortgage'),
    !debt && canUnmortgage(s, id, i) && act(`贖回 ${money(unmortgageCost(shown, i))}`, 'unmortgage'),
  ].filter(Boolean);
}

const TILE_INFO = {
  start: '每次經過或停在這裡都能領 $2,000。',
  chance: '抽一張機會卡。',
  fate: '抽一張命運卡。',
  jail: '只是路過就沒事。被送來的人要擲出同點、付 $500 或用脫困卡才能離開，最多待 3 回合。',
  rest: '停在這裡可以領走公庫裡所有的稅金和罰款。',
  gojail: '走錯路了，直接被送去受困，而且不能領薪水。',
  tax: '付 $1,500 給公庫。',
};

function showTile(i) {
  live('tile', () => {
    const t = tileOf(i);
    if (!isOwnable(shown, i)) return h('div', { class: 'stack' }, h('h2', {}, t.name), h('p', {}, TILE_INFO[t.type]));
    const s = shown;
    const own = s?.tiles[i];
    const owner = own && playerOf(s, own.owner);
    const row = (label, value, on) => h('tr', { class: on ? 'on' : '' }, h('th', {}, label), h('td', {}, value));
    const rows = t.rent ? t.rent.map((r, k) => row(board().levels[k], money(r), own && !own.mort && own.level === k))
      : t.type === 'station' ? STATION_RENT.slice(1).map((r, k) => row(`擁有 ${k + 1} 座${board().stationName}`, money(r)))
        : UTILITY_MULT.slice(1).map((r, k) => row(`擁有 ${k + 1} 家公司`, `骰子點數 × ${r}`));
    return h('div', { class: 'deed ticket', style: { '--g': groupColor(t) } },
      h('header', {}, h('small', {}, t.group ? `${kindName(t)}・${t.town}` : kindName(t)), h('h2', {}, t.name)),
      h('table', {}, h('tbody', {}, rows)),
      h('p', { class: 'hint' }, `地價 ${money(t.price)}${t.group ? `・每級建築 ${money(houseCost(shown, i))}` : ''}・抵押 ${money(mortgageValue(shown, i))}`),
      t.group && h('p', { class: 'hint' }, '同一區三塊地都是你的時，空地過路費加倍。'),
      owner && h('p', { class: 'owner', style: { '--c': owner.color } }, pic(owner.token), `${owner.name} 的地`, own.mort ? '（抵押中，不收過路費）' : `，現在過路費 ${t.type === 'utility' ? `點數 × ${UTILITY_MULT[tilesOf(s, owner.id).filter((j) => tileOf(j).type === 'utility').length]}` : money(rentOf(s, i))}`),
      owner && h('div', { class: 'row wrap' }, manageButtons(owner.id, i)));
  });
}

function estateList(id, withButtons) {
  const list = tilesOf(shown, id);
  if (!list.length) return h('p', { class: 'hint' }, '還沒有任何土地。');
  return h('ul', { class: 'estate' }, list.map((i) => {
    const own = shown.tiles[i];
    return h('li', { class: own.mort ? 'mort' : '', style: { '--g': groupColor(tileOf(i)) } },
      h('button', { type: 'button', class: 'link', onclick: () => showTile(i) }, tileOf(i).name),
      h('span', { class: 'hint' }, own.mort ? '抵押中' : own.level ? board().levels[own.level] : ''),
      withButtons && h('span', { class: 'row wrap end' }, manageButtons(id, i)));
  }));
}

function showEstate(id) {
  live('estate', () => h('div', { class: 'stack' }, h('h2', {}, '我的地產'),
    h('p', { class: 'hint' }, `現金 ${money(playerOf(shown, id).cash)}・總資產 ${money(worth(shown, id))}${phase(shown) === 'debt' ? `・還差 ${money(shown.debts[0].amount - playerOf(shown, id).cash)}` : ''}`),
    estateList(id, true),
    shown.settings.freeBuild && h('p', { class: 'hint' }, '這個玩法要踩到自己的地才能加蓋。')), { wide: true });
}

function showPlayer(id) {
  live('player', () => {
    const p = playerOf(shown, id);
    const cid = seatOf(id)?.owner;
    const remote = session.online && cid && cid !== session.cid;
    const pref = remote && voice?.pref(cid);
    return h('div', { class: 'stack' },
      h('div', { class: 'row' }, pic(p.token, 'token big'), h('div', {}, h('h2', {}, p.name), h('p', { class: 'hint' }, `現金 ${money(p.cash)}・總資產 ${money(worth(shown, id))}`))),
      p.items.length > 0 && h('p', {}, `道具：${p.items.map((k) => ITEMS[k].name).join('、')}`),
      p.jailCards > 0 && h('p', {}, `${board().words.pass} ${p.jailCards} 張`),
      pref && h('div', { class: 'voicepref' },
        h('label', { class: 'field' }, `對方的音量${voice.connected(cid) ? '' : '（語音連接中）'}`,
          h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: pref.volume, oninput: (e) => voice.setPref(cid, { volume: Number(e.target.value) }) })),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: pref.muted, onchange: (e) => voice.setPref(cid, { muted: e.target.checked }) }), '不聽這個人')),
      h('h3', {}, '土地'), estateList(id, false));
  });
}

function showTrade(id) {
  const me = playerOf(shown, id);
  const others = shown.players.filter((p) => p.id !== id && !p.out);
  let to = others[0].id;
  let give = new Set();
  let get = new Set();
  let cash = 0; // 正數是我付
  const body = h('div', { class: 'stack' });
  const list = (owner, chosen) => {
    const mine = tilesOf(shown, owner).filter((i) => canTradeTile(shown, owner, i));
    if (!mine.length) return h('p', { class: 'hint' }, '沒有可以交易的地');
    return h('div', { class: 'chips' }, mine.map((i) => h('button', {
      type: 'button', class: `chip ${chosen.has(i) ? 'on' : ''}`, 'aria-pressed': String(chosen.has(i)), style: { '--g': groupColor(tileOf(i)) },
      onclick: () => { if (chosen.has(i)) chosen.delete(i); else chosen.add(i); draw(); },
    }, tileOf(i).name, shown.tiles[i].mort && '（抵押）')));
  };
  const cashField = (label, max, sign) => h('label', { class: 'field' }, label, h('input', {
    type: 'number', min: 0, max, step: 100, inputmode: 'numeric', value: Math.max(0, cash * sign), 'data-key': label,
    onchange: (e) => { const n = Math.max(0, Math.min(max, Math.round(Number(e.target.value) || 0))); cash = n ? n * sign : 0; draw(); },
  }));
  const draw = () => {
    const other = playerOf(shown, to);
    const ready = give.size + get.size > 0;
    fill(body, h('h2', {}, '提出交易'),
      h('div', { class: 'chips' }, others.map((p) => h('button', { type: 'button', class: `chip ${p.id === to ? 'on' : ''}`, style: { '--g': p.color }, onclick: () => { to = p.id; get = new Set(); if (cash < 0) cash = 0; draw(); } }, p.name))),
      h('div', { class: 'grid2' },
        h('div', { class: 'stack' }, h('h3', {}, `我給 ${other.name}`), list(id, give), cashField('我付現金', me.cash, 1)),
        h('div', { class: 'stack' }, h('h3', {}, `${other.name} 給我`), list(to, get), cashField('對方付現金', other.cash, -1))),
      h('div', { class: 'row end' }, !ready && h('span', { class: 'hint' }, '至少選一塊地'), button('送出提議', () => {
        closeDialog();
        send(id, { type: 'trade', to, give: [...give], get: [...get], cash });
      }, 'red', { disabled: !ready })));
  };
  draw();
  dialogKind = { kind: 'trade' };
  dialog(body, { wide: true, onclose: () => { dialogKind = null; } });
}

function showResult() {
  const s = shown;
  if (!s?.over) return;
  const { winners, reason } = s.over;
  const why = { last: '撐到最後', rounds: '圈數跑完，資產最高', wealth: '率先達成資產目標' }[reason];
  dialog(h('div', { class: 'stack result' },
    h('h2', {}, `${winners.map(nameOf).join('、')} 獲勝！`),
    h('p', { class: 'hint center' }, `${why}・共 ${s.round} 圈`),
    h('ol', {}, ranking(s).map((r) => {
      const p = playerOf(s, r.id);
      return h('li', { class: winners.includes(p.id) ? 'on' : '', style: { '--c': p.color } }, pic(p.token), h('span', { class: 'who' }, p.name), h('b', {}, p.out ? '破產' : money(r.worth)));
    })),
    h('div', { class: 'row center' }, button('看看棋盤', closeDialog, 'ghost'),
      isHost() ? button('再來一局', () => session.send({ t: 'lobby' }), 'red') : h('span', { class: 'hint' }, '等房主開下一局'))));
}

function showRules() {
  dialog(h('div', { class: 'stack prose' },
    h('h2', {}, '怎麼玩'),
    h('p', {}, `輪到你時擲兩顆骰子前進。停在沒有主人的地可以買下來，停在別人的地要付過路費。擲出同點可以再擲一次，連續三次同點會被送去「${tileOf(9).name}」。`),
    h('h3', {}, '蓋房子'),
    h('p', {}, '「經典」要收集同一區的三塊地才能蓋，而且要平均往上蓋。其他玩法只要再次踩到自己的地就能加蓋一級，最高是地標。'),
    h('h3', {}, '沒錢的時候'),
    h('p', {}, '可以把土地抵押給銀行換半價現金，或拆掉建築拿回一半費用。全部賣光還是付不出來就破產，土地歸債主。'),
    h('h3', {}, '公庫和漲價'),
    h('p', {}, `稅金和罰款會累積在公庫，停在「${tileOf(18).name}」的人全部領走。沒有圈數限制的玩法從第 21 圈起，過路費每圈多漲兩成。`),
    h('h3', {}, '道具'),
    h('ul', {}, Object.values(ITEMS).map((i) => h('li', {}, h('b', {}, i.name), `：${i.desc}`))),
    h('p', {}, `擲骰子前可以用一個道具。經過「${tileOf(0).name}」會拿到一個，身上最多五個。`),
    h('h3', {}, '一起玩'),
    h('p', {}, '按右上角的麥克風就能講話，快捷鍵是 M。點玩家的名字可以調整對方的音量。斷線的人回到同一個網址就能接著玩，離線時由電腦代打；房主離線時，其他人可以接手主持。')), { wide: true });
}

/* ---------- 工具列與語音 ---------- */

async function toggleMic() {
  if (!voice) return;
  try {
    await voice.setMic(!voice.micOn);
    if (voice.micOn && !toggleMic.told) { toggleMic.told = true; toast('坐在一起玩的話，不用開麥克風'); }
  } catch (e) { toast(e.message, true); }
}

function renderBar() {
  const at = document.body.dataset.screen;
  const ib = (name, label, onclick, cls = '', extra = []) => h('button', { type: 'button', class: `iconbtn ${cls}`, 'aria-label': label, title: label, onclick }, icon(name), extra);
  fill($('bar'),
    voice && session?.online && at !== 'home' && h('button', { type: 'button', id: 'mic', class: `mic ${voice.micOn ? 'on' : ''}`, 'aria-pressed': String(voice.micOn), title: '快捷鍵 M', onclick: toggleMic }, icon(voice.micOn ? 'mic' : 'micoff'), h('span', {}, voice.micOn ? '說話中' : '開麥克風')),
    at === 'game' && ib('chat', '紀錄和聊天', toggleSide, 'sidebtn', unread ? h('b', { class: 'badge' }, String(Math.min(unread, 99))) : []),
    at === 'game' && ib('camera', scene.follow ? '看整個棋盤' : '跟著棋子', () => { scene.setFollow(!scene.follow); renderBar(); }, scene.follow ? 'on' : ''),
    ib(isMuted() ? 'mute' : 'sound', isMuted() ? '打開音效' : '關閉音效', () => { setMuted(!isMuted()); renderBar(); }),
    ib('sparkle', scene?.quality === 'high' ? '畫質：精緻，按一下改成省電' : '畫質：省電，按一下改成精緻', () => {
      scene.setQuality(scene.quality === 'high' ? 'low' : 'high');
      toast(scene.quality === 'high' ? '已改成精緻畫質' : '已改成省電畫質');
      renderBar();
    }, scene?.quality === 'high' ? 'on' : ''),
    ib('help', '怎麼玩', showRules),
    at === 'game' && ib('exit', '離開', leaveMenu));
}

function leaveMenu() {
  dialog(h('div', { class: 'stack' }, h('h2', {}, '要離開嗎？'),
    h('p', {}, session.online ? (isHost() ? '你是房主。離開後，其他人可以按「由我接手」繼續玩。' : '離開後由電腦接手你的角色。') : '離開後這局就不會保留。'),
    h('div', { class: 'row end wrap' }, button('繼續玩', closeDialog, 'ghost'),
      isHost() && button('結束這局，回候車室', () => { closeDialog(); session.send({ t: 'lobby' }); }),
      button('離開', exit, 'red'))));
}

function speakingLoop() {
  if (voice && session?.view) {
    for (const el of document.querySelectorAll('[data-cid]')) {
      const { cid } = el.dataset;
      const loud = cid ? voice.level(cid) : 0;
      el.classList.toggle('talking', loud > 0.08);
    }
    $('mic')?.style.setProperty('--level', voice.level(session.cid).toFixed(2));
  }
  setTimeout(speakingLoop, 120);
}

addEventListener('keydown', (e) => {
  if (e.target.closest?.('input,select,textarea') || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  if (e.key === 'm' || e.key === 'M') toggleMic();
  if (e.key === 'Escape' && targeting) { stopTargeting(); renderAction(); }
  if (e.key === ' ' && document.body.dataset.screen === 'game' && !$('dialog').open && !e.target.closest?.('button')) {
    e.preventDefault();
    $('action').querySelector('.btn.big:not(:disabled)')?.click();
  }
});

/* ---------- 紀錄和聊天 ---------- */

function pushLine(el) {
  const log = $('log');
  const stick = log.scrollHeight - log.scrollTop - log.clientHeight < 60;
  log.append(el);
  while (log.children.length > 200) log.firstChild.remove();
  if (stick) log.scrollTop = log.scrollHeight;
}

function addLog(text, e) {
  if (e.t === 'round') pushLine(h('div', { class: 'line round' }, text));
  else pushLine(h('div', { class: 'line' }, text));
}

function addChat(e) {
  pushLine(h('div', { class: 'line say', style: { '--c': e.color ?? '#6b8a90' } }, h('b', {}, e.name), e.text));
}

function notifyChat(e) {
  sfx('chat');
  if (document.body.dataset.screen === 'game' && getComputedStyle($('side')).visibility === 'visible') return;
  if (document.body.dataset.screen === 'game') { unread++; renderBar(); }
  toast(`${e.name}：${e.text}`);
}

function toggleSide() {
  document.body.classList.toggle('sideopen');
  unread = 0;
  renderBar();
  $('log').scrollTop = $('log').scrollHeight;
}

$('chat').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('chat-input').value.trim();
  if (!text || !session) return;
  session.send({ t: 'chat', text });
  $('chat-input').value = '';
});
fill($('quick'), QUICK.map((q) => h('button', { type: 'button', class: 'chip', onclick: () => session?.send({ t: 'chat', text: q }) }, q)));

/* ---------- 斷線 ---------- */

function renderLost() {
  const lost = session?.status === 'lost' && !!session.view;
  $('lost').hidden = !lost;
  if (!lost) return;
  const take = button('由我接手當房主', async () => {
    take.disabled = true;
    try {
      await session.takeover();
      toast('你現在是房主，其他人會自動連回來');
    } catch (e) {
      toast(e.message, true);
      renderLost();
    }
  }, 'red');
  fill($('lost'), h('div', { class: 'panel stack' }, h('h2', {}, '和房主失去連線'),
    h('p', {}, '正在自動重新連線。如果房主不會回來了，可以由你接手，遊戲會從現在的進度繼續。'),
    h('div', { class: 'row wrap' }, take, button('離開', exit, 'ghost'))));
}

/* ---------- 啟動 ---------- */

function boot() {
  try {
    pics = tokenPictures();
    scene = new BoardScene($('board'));
  } catch (e) {
    console.error(e);
    screen('home');
    fill($('home'), h('div', { class: 'hero' }, h('h1', {}, '環島大亨'), h('p', { class: 'lead' }, '這個瀏覽器沒有開啟 3D 繪圖（WebGL），所以不能顯示棋盤。請更新瀏覽器，或在設定裡打開硬體加速後再試一次。')));
    return;
  }
  scene.onPick = (i) => {
    if (!shown || document.body.dataset.screen !== 'game') return;
    if (targeting && ITEMS[targeting.item].target === 'tile') {
      if (targeting.targets.includes(i)) useItem(i); else toast('請點發亮的格子');
      return;
    }
    showTile(i);
  };
  scene.onStep = () => sfx('step');
  scene.onQuality = renderBar;
  scene.fx.onBoom = () => sfx('boom');
  renderHome();
  renderBar();
  speakingLoop();
  const last = lastSession();
  const invited = invitedCode(location.hash);
  if (last?.sameTab && (!invited || invited === last.code)) resume(last);
}
addEventListener('hashchange', () => { if (!session) renderHome(); });
if (['localhost', '127.0.0.1'].includes(location.hostname)) Object.defineProperty(window, '__scene', { get: () => scene }); // 開發時方便檢查畫面
boot();
